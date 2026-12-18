import {Dispatch, MutableRefObject, SetStateAction, useCallback, useRef, useState} from 'react';
import {
  LibraryIndex,
  Playlist,
  RuntimeAudioSource,
  ScanResult,
  TrackMeta,
} from '../types/music';
import {extractAudioTags, inferMetaFromPath} from '../utils/audioMetadata';
import {createDemoBundle, DemoBundle} from '../utils/demoLibrary';
import {
  pickAndScanDirectory,
  scanDirectoryHandle,
  scanFromFileList,
  scanFromNativeEntries,
  supportsDirectoryPicker,
} from '../utils/directoryScanner';
import {
  detectDirectoryDuplicates,
  DuplicateDetectionReport,
} from '../utils/duplicateDetector';
import {
  collectAllFolderPathsFromLibrary,
  registerScannedHandlesIntoMaps,
  requestDirectoryReadPermission,
  resolveAudioSourceFromMaps,
} from '../utils/libraryHelpers';
import {
  downloadTextFile,
  parseLibraryContent,
  serializeLibraryToJson,
  serializeLibraryToXml,
} from '../utils/librarySerializer';
import {clearSavedLibrary, saveDirectoryHandlesMap} from '../utils/localStore';
import {isTauriRuntime, scanIosDocumentsLibrary} from '../utils/tauriBridge';
import {ToastMessage} from './useToast';

const MAX_COVER_CACHE_SIZE = 240;

interface UseLibraryImportParams {
  library: LibraryIndex | null;
  setLibrary: Dispatch<SetStateAction<LibraryIndex | null>>;
  commitLibrary: (next: LibraryIndex) => void;
  pendingPersistRef: MutableRefObject<boolean>;
  savedDirHandles: Record<string, FileSystemDirectoryHandle>;
  setSavedDirHandles: Dispatch<SetStateAction<Record<string, FileSystemDirectoryHandle>>>;
  runtimeAudioRef: MutableRefObject<Map<string, RuntimeAudioSource>>;
  runtimeByFingerprintRef: MutableRefObject<Map<string, RuntimeAudioSource>>;
  runtimeLyricRef: MutableRefObject<Map<string, File | FileSystemFileHandle | string>>;
  coverUrlMapRef: MutableRefObject<Map<string, string>>;
  bumpAudioSourceVersion: () => void;
  bumpCoverVersion: () => void;
  currentTrackId: string | null;
  currentTrackIdRef: MutableRefObject<string | null>;
  setCurrentTrackId: Dispatch<SetStateAction<string | null>>;
  clearPlaybackError: () => void;
  stopCurrentPlayback: (clearLyrics?: boolean) => void;
  pruneQueueTrackIds: (removeSet: Set<string>) => void;
  retainQueueTrackIds: (validSet: Set<string>) => void;
  remapQueueTrackIds: (idRemap: Map<string, string>) => void;
  resetQueueState: () => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function useLibraryImport({
  library,
  setLibrary,
  commitLibrary,
  pendingPersistRef,
  savedDirHandles,
  setSavedDirHandles,
  runtimeAudioRef,
  runtimeByFingerprintRef,
  runtimeLyricRef,
  coverUrlMapRef,
  bumpAudioSourceVersion,
  bumpCoverVersion,
  currentTrackId,
  currentTrackIdRef,
  setCurrentTrackId,
  clearPlaybackError,
  stopCurrentPlayback,
  pruneQueueTrackIds,
  retainQueueTrackIds,
  remapQueueTrackIds,
  resetQueueState,
  showToast,
}: UseLibraryImportParams) {
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [pendingScan, setPendingScan] = useState<ScanResult | null>(null);
  const [pendingDuplicateReport, setPendingDuplicateReport] =
    useState<DuplicateDetectionReport | null>(null);
  const [pendingDemoBundle, setPendingDemoBundle] = useState<DemoBundle | null>(null);
  const [isEnrichingTags, setIsEnrichingTags] = useState(false);

  const libraryResetVersionRef = useRef(0);
  const activeEnrichmentsRef = useRef(0);
  const deletedTrackIdsRef = useRef<Set<string>>(new Set());

  // Bounded LRU cover ObjectURL cache to prevent iOS/WebKit memory spikes on huge FLAC libraries
  const setCoverCacheEntry = useCallback(
    (trackId: string, url: string) => {
      const map = coverUrlMapRef.current;
      const prev = map.get(trackId);
      if (prev && prev !== url) {
        URL.revokeObjectURL(prev);
        map.delete(trackId);
      }
      while (map.size >= MAX_COVER_CACHE_SIZE) {
        let evictKey: string | null = null;
        for (const key of map.keys()) {
          if (key !== currentTrackIdRef.current) {
            evictKey = key;
            break;
          }
        }
        if (!evictKey) break;
        const evictUrl = map.get(evictKey);
        if (evictUrl) URL.revokeObjectURL(evictUrl);
        map.delete(evictKey);
      }
      map.set(trackId, url);
    },
    [coverUrlMapRef, currentTrackIdRef]
  );

  // Background metadata enrichment (embedded tags & covers) with reset/delete cancellation & batched updates
  const enrichTracksInBackground = useCallback(
    async (tracks: TrackMeta[], audioMap: Map<string, RuntimeAudioSource>) => {
      const resetVer = libraryResetVersionRef.current;
      activeEnrichmentsRef.current += 1;
      setIsEnrichingTags(true);

      const updatedTracks = [...tracks];
      let changed = false;
      let coverBatchDirty = false;

      try {
        for (let i = 0; i < updatedTracks.length; i++) {
          if (libraryResetVersionRef.current !== resetVer) return;

          const track = updatedTracks[i];
          if (deletedTrackIdsRef.current.has(track.id)) continue;

          const source = audioMap.get(track.relativePath);
          if (!source || source.kind === 'demo-blob' || source.kind === 'native-path') continue;

          try {
            const file = source.kind === 'file' ? source.file : await source.handle.getFile();
            if (libraryResetVersionRef.current !== resetVer) return;
            if (deletedTrackIdsRef.current.has(track.id)) continue;

            const tags = await extractAudioTags(file, track.format);
            if (libraryResetVersionRef.current !== resetVer) return;
            if (deletedTrackIdsRef.current.has(track.id)) continue;

            let trackChanged = false;
            const nextTrack = {...track};

            if (tags.title && tags.title !== track.title) {
              nextTrack.title = tags.title;
              trackChanged = true;
            }
            if (tags.artist && tags.artist !== track.artist) {
              nextTrack.artist = tags.artist;
              trackChanged = true;
            }
            if (tags.album && tags.album !== track.album) {
              nextTrack.album = tags.album;
              trackChanged = true;
            }
            if (tags.duration && tags.duration > 0 && !track.duration) {
              nextTrack.duration = tags.duration;
              trackChanged = true;
            }
            if (tags.lyrics && !track.inlineLyrics) {
              nextTrack.inlineLyrics = tags.lyrics;
              trackChanged = true;
            }
            if (tags.coverBlob && !coverUrlMapRef.current.has(track.id)) {
              const url = URL.createObjectURL(tags.coverBlob);
              setCoverCacheEntry(track.id, url);
              coverBatchDirty = true;
            }

            if (trackChanged) {
              updatedTracks[i] = nextTrack;
              changed = true;
            }
          } catch {
            // Skip unreadable tags gracefully
          }

          // Batch update UI every 12 files (merge by track.id so concurrent multi-folder imports never overwrite)
          if ((i + 1) % 12 === 0) {
            if (coverBatchDirty) {
              coverBatchDirty = false;
              bumpCoverVersion();
            }
            if (changed) {
              const patchMap = new Map(updatedTracks.map((t) => [t.id, t]));
              const nowIso = new Date().toISOString();
              setLibrary((prev) =>
                prev
                  ? {
                      ...prev,
                      updatedAt: nowIso,
                      tracks: prev.tracks.map((t) => patchMap.get(t.id) ?? t),
                    }
                  : prev
              );
            }
          }
        }

        if (libraryResetVersionRef.current !== resetVer) return;

        if (coverBatchDirty) {
          bumpCoverVersion();
        }

        if (changed) {
          const patchMap = new Map(updatedTracks.map((t) => [t.id, t]));
          const nowIso = new Date().toISOString();
          pendingPersistRef.current = true;
          setLibrary((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              updatedAt: nowIso,
              tracks: prev.tracks.map((t) => patchMap.get(t.id) ?? t),
            };
          });
        }
      } finally {
        activeEnrichmentsRef.current = Math.max(0, activeEnrichmentsRef.current - 1);
        if (activeEnrichmentsRef.current === 0) {
          setIsEnrichingTags(false);
        }
      }
    },
    [setCoverCacheEntry, coverUrlMapRef, bumpCoverVersion, setLibrary, pendingPersistRef]
  );

  // Open scan confirmation modal along with path-level duplicate analysis
  const openPendingScanWithDuplicateCheck = useCallback(
    async (result: ScanResult, demoBundle: DemoBundle | null = null) => {
      const report = await detectDirectoryDuplicates(result, library, savedDirHandles);
      setPendingDemoBundle(demoBundle);
      setPendingDuplicateReport(report);
      setPendingScan(result);
    },
    [library, savedDirHandles]
  );

  // Trigger directory scan via File System Access API
  const startDirectoryPickerImport = useCallback(
    async (onFallbackToInput?: () => void) => {
      if (!supportsDirectoryPicker()) {
        onFallbackToInput?.();
        return false;
      }
      try {
        setIsScanning(true);
        setScanProgress(0);
        const result = await pickAndScanDirectory((n) => setScanProgress(n));
        setIsScanning(false);
        if (!result) return false;
        if (result.audioFiles.length === 0) {
          showToast('所选目录中未发现支持的音频文件（mp3 / flac / wav / m4a 等）', 'warning');
          return false;
        }
        await openPendingScanWithDuplicateCheck(result, null);
        return true;
      } catch (err) {
        setIsScanning(false);
        const errName = (err as DOMException)?.name;
        if (errName === 'AbortError') {
          return false;
        }
        if (errName === 'SecurityError' || errName === 'NotAllowedError') {
          if (onFallbackToInput) {
            onFallbackToInput();
          } else {
            showToast(
              '浏览器限制了该系统目录的直接授权，请改用「选择音乐文件夹」导入',
              'warning'
            );
          }
          return false;
        }
        showToast('无法读取该目录，请检查访问权限或改选子目录', 'warning');
        return false;
      }
    },
    [showToast, openPendingScanWithDuplicateCheck]
  );

  // Bind files from a ScanResult directly to existing library tracks (relink without duplicating!)
  const bindScanToExistingTracks = useCallback(
    (result: ScanResult, silentIfZero = false): number => {
      if (!library) return 0;
      const audioMap = new Map(runtimeAudioRef.current);
      const fpMap = new Map(runtimeByFingerprintRef.current);
      const lyricMap = new Map(runtimeLyricRef.current);

      const byRelPath = new Map<string, RuntimeAudioSource>();
      const byFp = new Map<string, RuntimeAudioSource>();
      const byFileName = new Map<string, RuntimeAudioSource>();
      const prefix =
        result.rootName && result.rootName !== '本地音乐目录' ? `${result.rootName}/` : '';

      for (const entry of result.audioFiles) {
        const src: RuntimeAudioSource | null = entry.file
          ? {kind: 'file', file: entry.file}
          : entry.fileHandle
          ? {kind: 'handle', handle: entry.fileHandle}
          : entry.nativePath
          ? {kind: 'native-path', path: entry.nativePath}
          : null;
        if (!src) continue;
        byRelPath.set(entry.relativePath.toLowerCase(), src);
        if (prefix) byRelPath.set(`${prefix}${entry.relativePath}`.toLowerCase(), src);
        if (entry.size > 0) {
          const fpKey = `${entry.fileName.toLowerCase()}::${entry.size}`;
          byFp.set(fpKey, src);
          fpMap.set(fpKey, src);
        }
        byFileName.set(entry.fileName.toLowerCase(), src);
      }

      result.lyricMap.forEach((f, path) => {
        lyricMap.set(path, f);
        if (prefix) lyricMap.set(`${prefix}${path}`, f);
        const name = path.split('/').pop()?.toLowerCase();
        if (name) lyricMap.set(`__name__:${name}`, f);
      });

      let matched = 0;
      for (const track of library.tracks) {
        const relLower = track.relativePath.toLowerCase();
        const slashIdx = relLower.indexOf('/');
        const strippedLower = slashIdx > 0 ? relLower.slice(slashIdx + 1) : relLower;
        const fpKey = `${track.fileName.toLowerCase()}::${track.size}`;

        const found =
          byRelPath.get(relLower) ??
          byRelPath.get(strippedLower) ??
          (track.size > 0 ? byFp.get(fpKey) : undefined) ??
          byFileName.get(track.fileName.toLowerCase());

        if (found) {
          audioMap.set(track.relativePath, found);
          audioMap.set(track.id, found);
          matched++;
        }
      }

      runtimeAudioRef.current = audioMap;
      runtimeByFingerprintRef.current = fpMap;
      runtimeLyricRef.current = lyricMap;
      bumpAudioSourceVersion();
      clearPlaybackError();

      if (result.rootHandle) {
        const nextHandles = {...savedDirHandles, [result.rootName]: result.rootHandle};
        setSavedDirHandles(nextHandles);
        void saveDirectoryHandlesMap(nextHandles);
      }

      if (matched > 0 || !silentIfZero) {
        showToast(`已成功关联 ${matched} / ${library.tracks.length} 首本地音频`, 'success');
      }
      if (matched > 0) {
        void enrichTracksInBackground(library.tracks, audioMap);
      }
      return matched;
    },
    [
      library,
      runtimeAudioRef,
      runtimeByFingerprintRef,
      runtimeLyricRef,
      bumpAudioSourceVersion,
      clearPlaybackError,
      savedDirHandles,
      setSavedDirHandles,
      showToast,
      enrichTracksInBackground,
    ]
  );

  // Trigger scan from <input type="file"> (works on macOS Safari, iframe preview & iPhone)
  const startFileListImport = useCallback(
    (files: FileList | null, relinkOnly = false) => {
      if (!files || files.length === 0) return;
      const result = scanFromFileList(files);
      if (result.audioFiles.length === 0) {
        showToast('未发现支持的音频文件（mp3 / flac / wav / m4a 等）', 'warning');
        return;
      }

      if (relinkOnly && library) {
        bindScanToExistingTracks(result);
        return;
      }

      void openPendingScanWithDuplicateCheck(result, null);
    },
    [library, showToast, bindScanToExistingTracks, openPendingScanWithDuplicateCheck]
  );

  // Trigger native iOS Documents directory scan (Files App -> On My iPhone -> HexRiff)
  const startIosNativeLibraryScan = useCallback(
    async (relinkOnly = false) => {
      if (!isTauriRuntime()) return false;
      try {
        setIsScanning(true);
        setScanProgress(0);
        const nativeRes = await scanIosDocumentsLibrary();
        setIsScanning(false);
        if (!nativeRes) {
          showToast('无法读取本机 HexRiff 音乐目录，请重试', 'warning');
          return false;
        }
        const result = scanFromNativeEntries(nativeRes.rootName, nativeRes.entries);
        if (result.audioFiles.length === 0) {
          showToast(
            '请先在 iPhone「文件」App → 我的 iPhone → HexRiff 中放入音乐文件夹后再扫描',
            'warning'
          );
          return false;
        }
        if (relinkOnly && library) {
          const matched = bindScanToExistingTracks(result);
          if (matched > 0) {
            const byRel = new Map(
              result.audioFiles.map((e) => [e.relativePath.toLowerCase(), e])
            );
            const byName = new Map(
              result.audioFiles.map((e) => [`${e.fileName.toLowerCase()}::${e.size}`, e])
            );
            const updatedTracks = library.tracks.map((t) => {
              const slash = t.relativePath.indexOf('/');
              const stripped = slash > 0 ? t.relativePath.slice(slash + 1) : t.relativePath;
              const hit =
                byRel.get(t.relativePath.toLowerCase()) ??
                byRel.get(stripped.toLowerCase()) ??
                byName.get(`${t.fileName.toLowerCase()}::${t.size}`);
              if (!hit?.nativePath) return t;
              return {
                ...t,
                nativePath: hit.nativePath,
                nativeLyricPath: hit.nativeLyricPath ?? t.nativeLyricPath,
              };
            });
            commitLibrary({...library, tracks: updatedTracks, updatedAt: new Date().toISOString()});
          }
          return matched > 0;
        }
        await openPendingScanWithDuplicateCheck(result, null);
        return true;
      } catch {
        setIsScanning(false);
        showToast('扫描本机 HexRiff 目录失败，请重试', 'warning');
        return false;
      }
    },
    [library, commitLibrary, showToast, bindScanToExistingTracks, openPendingScanWithDuplicateCheck]
  );

  // Relink all saved FileSystemDirectoryHandles on macOS desktop
  const restoreSavedDirectoryAccess = useCallback(async () => {
    const entries = Object.entries(savedDirHandles);
    if (entries.length === 0 || !library) return false;
    try {
      setIsScanning(true);
      const audioMap = new Map(runtimeAudioRef.current);
      const fpMap = new Map(runtimeByFingerprintRef.current);
      const lyricMap = new Map(runtimeLyricRef.current);
      let grantedCount = 0;

      for (const [rootKey, dirHandle] of entries) {
        try {
          const perm = await requestDirectoryReadPermission(dirHandle);
          if (perm !== null && perm !== 'granted') continue;
          const scanned = await scanDirectoryHandle(dirHandle, (n) => setScanProgress(n));
          registerScannedHandlesIntoMaps(scanned, rootKey, audioMap, fpMap, lyricMap);
          grantedCount++;
        } catch {
          // Continue restoring remaining folders
        }
      }

      setIsScanning(false);
      if (grantedCount === 0) {
        showToast('未获得目录读取权限，请重新选择本地目录', 'warning');
        return false;
      }

      runtimeAudioRef.current = audioMap;
      runtimeByFingerprintRef.current = fpMap;
      runtimeLyricRef.current = lyricMap;
      bumpAudioSourceVersion();
      clearPlaybackError();

      const matched = library.tracks.filter((t) =>
        Boolean(resolveAudioSourceFromMaps(t, audioMap, fpMap))
      ).length;
      showToast(
        `已恢复 ${grantedCount} 个目录授权（${matched}/${library.tracks.length} 首就绪）`,
        'success'
      );
      void enrichTracksInBackground(library.tracks, audioMap);
      return true;
    } catch {
      setIsScanning(false);
      showToast('目录授权已失效，请重新选择本地目录', 'warning');
      return false;
    }
  }, [
    savedDirHandles,
    library,
    runtimeAudioRef,
    runtimeByFingerprintRef,
    runtimeLyricRef,
    bumpAudioSourceVersion,
    clearPlaybackError,
    showToast,
    enrichTracksInBackground,
  ]);

  // One-click incremental refresh for all mounted FileSystemDirectoryHandles
  const refreshMountedFolders = useCallback(async () => {
    const entries = Object.entries(savedDirHandles);
    if (entries.length === 0 || !library) {
      showToast('暂无已挂载的本地目录，请先导入或关联目录', 'warning');
      return false;
    }

    try {
      setIsScanning(true);
      setScanProgress(0);
      const audioMap = new Map(runtimeAudioRef.current);
      const fpMap = new Map(runtimeByFingerprintRef.current);
      const lyricMap = new Map(runtimeLyricRef.current);

      const excludedSet = new Set(library.excludedPaths);
      const isExcluded = (fullPath: string) =>
        excludedSet.has(fullPath) ||
        library.excludedPaths.some((ex) => fullPath.startsWith(`${ex}/`));

      const existingById = new Map<string, TrackMeta>();
      for (const t of library.tracks) existingById.set(t.id, t);

      const refreshedRootKeys = new Set<string>();
      const scannedTrackIds = new Set<string>();
      const newlyAddedTracks: TrackMeta[] = [];
      const updatedTrackMap = new Map<string, TrackMeta>();

      for (const [rootKey, dirHandle] of entries) {
        try {
          const perm = await requestDirectoryReadPermission(dirHandle);
          if (perm !== null && perm !== 'granted') continue;

          const scanned = await scanDirectoryHandle(dirHandle, (n) => setScanProgress(n));
          refreshedRootKeys.add(rootKey);

          const prefixPath = (rel: string) =>
            rel.startsWith(`${rootKey}/`) ? rel : `${rootKey}/${rel}`;

          scanned.lyricMap.forEach((f, relPath) => {
            const full = prefixPath(relPath);
            lyricMap.set(full, f);
            lyricMap.set(relPath, f);
          });

          for (const entry of scanned.audioFiles) {
            const fullRelPath = prefixPath(entry.relativePath);
            if (isExcluded(fullRelPath)) continue;

            const fullFolderPath = entry.folderPath ? prefixPath(entry.folderPath) : rootKey;
            const fullLyricPath = entry.lyricPath ? prefixPath(entry.lyricPath) : undefined;
            scannedTrackIds.add(fullRelPath);

            if (entry.fileHandle) {
              const src: RuntimeAudioSource = {kind: 'handle', handle: entry.fileHandle};
              audioMap.set(fullRelPath, src);
              audioMap.set(entry.relativePath, src);
              if (entry.size > 0) {
                fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
              }
            }

            const existing = existingById.get(fullRelPath);
            if (existing) {
              updatedTrackMap.set(fullRelPath, {
                ...existing,
                size: entry.size,
                lastModified: entry.lastModified,
                lyricPath: fullLyricPath ?? existing.lyricPath,
              });
            } else {
              const inferred = inferMetaFromPath(entry.fileName, fullFolderPath);
              const fresh: TrackMeta = {
                id: fullRelPath,
                relativePath: fullRelPath,
                folderPath: fullFolderPath,
                fileName: entry.fileName,
                title: inferred.title,
                artist: inferred.artist,
                album: inferred.album,
                format: entry.format,
                size: entry.size,
                duration: 0,
                lyricPath: fullLyricPath,
                lastModified: entry.lastModified,
              };
              updatedTrackMap.set(fullRelPath, fresh);
              newlyAddedTracks.push(fresh);
            }
          }
        } catch {
          // Skip directory if unavailable
        }
      }

      setIsScanning(false);
      if (refreshedRootKeys.size === 0) {
        showToast('未能获取目录读取权限，增量刷新已取消', 'warning');
        return false;
      }

      const belongsToRefreshedRoot = (track: TrackMeta) =>
        Array.from(refreshedRootKeys).some(
          (rk) => track.relativePath === rk || track.relativePath.startsWith(`${rk}/`)
        );

      const removedIds = new Set<string>();
      const finalTracks: TrackMeta[] = [];

      for (const t of library.tracks) {
        if (!belongsToRefreshedRoot(t)) {
          finalTracks.push(t);
        } else if (scannedTrackIds.has(t.id)) {
          finalTracks.push(updatedTrackMap.get(t.id) ?? t);
        } else {
          removedIds.add(t.id);
          audioMap.delete(t.relativePath);
          audioMap.delete(t.id);
        }
      }
      for (const fresh of newlyAddedTracks) {
        finalTracks.push(fresh);
      }

      const now = new Date().toISOString();
      const updatedPlaylists =
        removedIds.size > 0
          ? library.playlists.map((pl) => ({
              ...pl,
              trackIds: pl.trackIds.filter((id) => !removedIds.has(id)),
              updatedAt: now,
            }))
          : library.playlists;

      if (removedIds.size > 0) {
        for (const id of removedIds) {
          deletedTrackIdsRef.current.add(id);
          const coverUrl = coverUrlMapRef.current.get(id);
          if (coverUrl) {
            URL.revokeObjectURL(coverUrl);
            coverUrlMapRef.current.delete(id);
          }
        }
        bumpCoverVersion();
        pruneQueueTrackIds(removedIds);
        if (currentTrackIdRef.current && removedIds.has(currentTrackIdRef.current)) {
          stopCurrentPlayback(true);
        }
      }

      const preservedFolders = collectAllFolderPathsFromLibrary(
        finalTracks,
        library.folderPaths ?? []
      );

      const nextLibrary: LibraryIndex = {
        ...library,
        updatedAt: now,
        folderPaths: preservedFolders,
        tracks: finalTracks,
        playlists: updatedPlaylists,
      };

      runtimeAudioRef.current = audioMap;
      runtimeByFingerprintRef.current = fpMap;
      runtimeLyricRef.current = lyricMap;
      bumpAudioSourceVersion();
      clearPlaybackError();
      commitLibrary(nextLibrary);

      if (newlyAddedTracks.length > 0 || removedIds.size > 0) {
        showToast(
          `目录增量刷新完成：新增 ${newlyAddedTracks.length} 首，移除 ${removedIds.size} 首`,
          'success'
        );
      } else {
        showToast(`目录已是最新状态（${finalTracks.length} 首已就绪）`, 'success');
      }

      if (newlyAddedTracks.length > 0) {
        for (const t of newlyAddedTracks) deletedTrackIdsRef.current.delete(t.id);
        void enrichTracksInBackground(newlyAddedTracks, audioMap);
      }
      return true;
    } catch {
      setIsScanning(false);
      showToast('目录增量刷新失败，请检查目录权限后重试', 'warning');
      return false;
    }
  }, [
    savedDirHandles,
    library,
    runtimeAudioRef,
    runtimeByFingerprintRef,
    runtimeLyricRef,
    bumpAudioSourceVersion,
    bumpCoverVersion,
    coverUrlMapRef,
    clearPlaybackError,
    currentTrackIdRef,
    stopCurrentPlayback,
    pruneQueueTrackIds,
    commitLibrary,
    showToast,
    enrichTracksInBackground,
  ]);

  // Relink via directory picker (after importing XML/JSON on macOS)
  const relinkWithDirectoryPicker = useCallback(
    async (onFallbackToInput?: () => void) => {
      if (!supportsDirectoryPicker() || !library) {
        onFallbackToInput?.();
        return false;
      }
      try {
        setIsScanning(true);
        const scanned = await pickAndScanDirectory((n) => setScanProgress(n));
        setIsScanning(false);
        if (!scanned) return false;
        bindScanToExistingTracks(scanned);
        return true;
      } catch (err) {
        setIsScanning(false);
        const errName = (err as DOMException)?.name;
        if (errName === 'AbortError') return false;
        if (errName === 'SecurityError' || errName === 'NotAllowedError') {
          onFallbackToInput?.();
          return false;
        }
        showToast('关联目录失败，请重试', 'warning');
        return false;
      }
    },
    [library, bindScanToExistingTracks, showToast]
  );

  // Start optional built-in demo library import (goes through exact same confirmation tree!)
  const startDemoImport = useCallback(() => {
    const bundle = createDemoBundle();
    void openPendingScanWithDuplicateCheck(bundle.scanResult, bundle);
  }, [openPendingScanWithDuplicateCheck]);

  // One-click relink when user re-selected an already-imported duplicate directory
  const relinkFromPendingScan = useCallback(() => {
    if (!pendingScan) return;
    bindScanToExistingTracks(pendingScan);
    setPendingScan(null);
    setPendingDuplicateReport(null);
    setPendingDemoBundle(null);
  }, [pendingScan, bindScanToExistingTracks]);

  // Confirm tree selection after excluding unwanted folders/files (additive multi-directory merge!)
  const confirmPendingImport = useCallback(
    (includedRelativePaths: Set<string>, excludedPaths: string[]) => {
      if (!pendingScan) return;

      const now = new Date().toISOString();
      const audioMap = new Map<string, RuntimeAudioSource>(runtimeAudioRef.current);
      const fpMap = new Map<string, RuntimeAudioSource>(runtimeByFingerprintRef.current);
      const lyricMap = new Map<string, File | FileSystemFileHandle | string>(
        runtimeLyricRef.current
      );

      // Detect multi-folder selection via <input webkitdirectory multiple /> OR native iOS Documents
      const isMultiFolderImport =
        !pendingScan.rootHandle &&
        (pendingScan.rootName === '本地音乐目录' || pendingScan.sourceKind === 'tauri-native') &&
        pendingScan.audioFiles.some((e) => Boolean(e.folderPath));

      // Use disambiguated root name when same-named folder has DIFFERENT contents/path
      const newRootName =
        pendingDuplicateReport?.effectiveRootName || pendingScan.rootName || '本地目录';
      const prefixPath = (root: string, rel: string) =>
        rel.startsWith(`${root}/`) ? rel : `${root}/${rel}`;
      const resolveRelPath = (rel: string) =>
        isMultiFolderImport ? rel : prefixPath(newRootName, rel);

      // Migrate legacy single-root library (if any) so every imported folder lives under "本地曲库"
      let existingTracks: TrackMeta[] = library?.tracks ?? [];
      let existingPlaylists: Playlist[] = library?.playlists ?? [];
      let existingExcluded: string[] = library?.excludedPaths ?? [];

      if (library && library.rootName && library.rootName !== '本地曲库') {
        const legacyRoot = library.rootName;
        const idRemap = new Map<string, string>();
        let didMigrate = false;

        existingTracks = library.tracks.map((t) => {
          if (t.relativePath.startsWith(`${legacyRoot}/`)) return t;
          didMigrate = true;
          const nextRel = `${legacyRoot}/${t.relativePath}`;
          const nextFolder = t.folderPath ? `${legacyRoot}/${t.folderPath}` : legacyRoot;
          const nextLyric = t.lyricPath ? `${legacyRoot}/${t.lyricPath}` : undefined;
          idRemap.set(t.id, nextRel);

          const oldAudio = audioMap.get(t.relativePath);
          if (oldAudio) {
            audioMap.set(nextRel, oldAudio);
          }
          if (t.lyricPath && nextLyric) {
            const oldLrc = lyricMap.get(t.lyricPath);
            if (oldLrc) lyricMap.set(nextLyric, oldLrc);
          }
          const oldCover = coverUrlMapRef.current.get(t.id);
          if (oldCover) {
            if (t.id !== nextRel) coverUrlMapRef.current.delete(t.id);
            coverUrlMapRef.current.set(nextRel, oldCover);
          }

          return {
            ...t,
            id: nextRel,
            relativePath: nextRel,
            folderPath: nextFolder,
            lyricPath: nextLyric,
          };
        });

        if (didMigrate) {
          existingPlaylists = library.playlists.map((pl) => ({
            ...pl,
            trackIds: pl.trackIds.map((id) => idRemap.get(id) ?? id),
          }));
          existingExcluded = library.excludedPaths.map((p) =>
            p.startsWith(`${legacyRoot}/`) ? p : `${legacyRoot}/${p}`
          );
          remapQueueTrackIds(idRemap);
          setCurrentTrackId((prev) => (prev ? idRemap.get(prev) ?? prev : prev));
        }
      }

      // Register new lyric files under both resolved and original keys
      pendingScan.lyricMap.forEach((fileOrHandle, relPath) => {
        const resolved = resolveRelPath(relPath);
        lyricMap.set(resolved, fileOrHandle);
        lyricMap.set(relPath, fileOrHandle);
      });

      const incomingTracks: TrackMeta[] = [];
      for (const entry of pendingScan.audioFiles) {
        if (!includedRelativePaths.has(entry.relativePath)) continue;

        const fullRelPath = resolveRelPath(entry.relativePath);
        const fullFolderPath = isMultiFolderImport
          ? entry.folderPath || '已选音频'
          : entry.folderPath
          ? prefixPath(newRootName, entry.folderPath)
          : newRootName;
        const fullLyricPath = entry.lyricPath ? resolveRelPath(entry.lyricPath) : undefined;

        const demoOverride = pendingDemoBundle?.metaOverrides.get(entry.relativePath);
        const inferred = inferMetaFromPath(entry.fileName, fullFolderPath);

        incomingTracks.push({
          id: fullRelPath,
          relativePath: fullRelPath,
          folderPath: fullFolderPath,
          fileName: entry.fileName,
          title: demoOverride?.title ?? inferred.title,
          artist: demoOverride?.artist ?? inferred.artist,
          album: demoOverride?.album ?? inferred.album,
          format: entry.format,
          size: entry.size,
          duration: demoOverride?.duration ?? 0,
          lyricPath: fullLyricPath,
          nativePath: entry.nativePath,
          nativeLyricPath: entry.nativeLyricPath,
          inlineLyrics: demoOverride?.lrc,
          staticCoverUrl: demoOverride?.coverUrl,
          lastModified: entry.lastModified,
        });

        let src: RuntimeAudioSource | null = null;
        if (pendingDemoBundle) {
          const blob = pendingDemoBundle.blobs.get(entry.relativePath);
          if (blob) src = {kind: 'demo-blob', blob};
        } else if (entry.fileHandle) {
          src = {kind: 'handle', handle: entry.fileHandle};
        } else if (entry.file) {
          src = {kind: 'file', file: entry.file};
        } else if (entry.nativePath) {
          src = {kind: 'native-path', path: entry.nativePath};
        }

        if (src) {
          audioMap.set(fullRelPath, src);
          audioMap.set(entry.relativePath, src);
          if (entry.size > 0) {
            fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
          }
        }
      }

      // Also refresh runtime handles for any unchecked duplicate files so existing tracks become playable too!
      if (pendingDuplicateReport && pendingDuplicateReport.duplicateEntryPaths.size > 0) {
        for (const entry of pendingScan.audioFiles) {
          if (!pendingDuplicateReport.duplicateEntryPaths.has(entry.relativePath)) continue;
          const src: RuntimeAudioSource | null = entry.file
            ? {kind: 'file', file: entry.file}
            : entry.fileHandle
            ? {kind: 'handle', handle: entry.fileHandle}
            : null;
          if (src && entry.size > 0) {
            fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
          }
        }
      }

      // Merge incoming tracks into existing tracks (update duplicates in place, append new ones)
      const mergedTrackMap = new Map<string, TrackMeta>();
      for (const t of existingTracks) {
        mergedTrackMap.set(t.id, t);
      }
      for (const t of incomingTracks) {
        const prev = mergedTrackMap.get(t.id);
        mergedTrackMap.set(
          t.id,
          prev ? {...prev, ...t, inlineLyrics: t.inlineLyrics ?? prev.inlineLyrics} : t
        );
      }
      const mergedTracks = Array.from(mergedTrackMap.values());

      const prefixedExcluded = excludedPaths.map((p) => resolveRelPath(p));
      const mergedExcluded = Array.from(new Set([...existingExcluded, ...prefixedExcluded]));
      const preservedFolders = collectAllFolderPathsFromLibrary(
        mergedTracks,
        library?.folderPaths ?? []
      );
      if (!isMultiFolderImport && newRootName && !preservedFolders.includes(newRootName)) {
        preservedFolders.push(newRootName);
      }

      const nextLibrary: LibraryIndex = {
        schemaVersion: 1,
        appName: 'HexRiff',
        rootName: '本地曲库',
        importedAt: library?.importedAt ?? now,
        updatedAt: now,
        excludedPaths: mergedExcluded,
        folderPaths: preservedFolders,
        tracks: mergedTracks,
        playlists: existingPlaylists,
      };

      runtimeAudioRef.current = audioMap;
      runtimeByFingerprintRef.current = fpMap;
      runtimeLyricRef.current = lyricMap;
      bumpAudioSourceVersion();
      clearPlaybackError();

      if (pendingScan.rootHandle) {
        const nextHandles = {...savedDirHandles, [newRootName]: pendingScan.rootHandle};
        setSavedDirHandles(nextHandles);
        void saveDirectoryHandlesMap(nextHandles);
      }

      commitLibrary(nextLibrary);
      setPendingScan(null);
      setPendingDuplicateReport(null);
      setPendingDemoBundle(null);

      const excludedCount = pendingScan.audioFiles.length - incomingTracks.length;
      const verb = existingTracks.length > 0 ? '已追加' : '已导入';
      if (isMultiFolderImport) {
        const topFolderCount = new Set(
          incomingTracks.map((t) => t.folderPath.split('/')[0]).filter(Boolean)
        ).size;
        showToast(
          excludedCount > 0
            ? `${verb} ${topFolderCount} 个目录，共 ${incomingTracks.length} 首曲目（已排除 ${excludedCount} 项）`
            : `${verb} ${topFolderCount} 个目录，共 ${incomingTracks.length} 首曲目`,
          'success'
        );
      } else {
        showToast(
          excludedCount > 0
            ? `${verb}目录「${newRootName}」${incomingTracks.length} 首曲目（已排除 ${excludedCount} 项）`
            : `${verb}目录「${newRootName}」${incomingTracks.length} 首曲目`,
          'success'
        );
      }

      if (!pendingDemoBundle && incomingTracks.length > 0) {
        for (const t of incomingTracks) deletedTrackIdsRef.current.delete(t.id);
        void enrichTracksInBackground(incomingTracks, audioMap);
      }
    },
    [
      pendingScan,
      pendingDuplicateReport,
      pendingDemoBundle,
      library,
      runtimeAudioRef,
      runtimeByFingerprintRef,
      runtimeLyricRef,
      coverUrlMapRef,
      bumpAudioSourceVersion,
      clearPlaybackError,
      savedDirHandles,
      setSavedDirHandles,
      remapQueueTrackIds,
      setCurrentTrackId,
      commitLibrary,
      showToast,
      enrichTracksInBackground,
    ]
  );

  const cancelPendingImport = useCallback(() => {
    setPendingScan(null);
    setPendingDuplicateReport(null);
    setPendingDemoBundle(null);
  }, []);

  // Export & Import lightweight XML / JSON index file for macOS <-> iPhone sync
  const exportLibraryFile = useCallback(
    (format: 'xml' | 'json') => {
      if (!library) {
        showToast('当前尚无曲库数据可导出', 'warning');
        return;
      }
      const dateSlug = new Date().toISOString().slice(0, 10);
      if (format === 'xml') {
        const xml = serializeLibraryToXml(library);
        downloadTextFile(xml, `hexriff-library-${dateSlug}.xml`, 'application/xml');
        showToast('已导出 XML 曲库索引文件（含目录路径、排除项与歌单）', 'success');
      } else {
        const json = serializeLibraryToJson(library);
        downloadTextFile(json, `hexriff-library-${dateSlug}.json`, 'application/json');
        showToast('已导出 JSON 曲库索引文件（含目录路径、排除项与歌单）', 'success');
      }
    },
    [library, showToast]
  );

  const importLibraryIndexFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = parseLibraryContent(text);
        libraryResetVersionRef.current += 1;
        deletedTrackIdsRef.current.clear();

        const validIds = new Set(parsed.tracks.map((t) => t.id));
        if (currentTrackIdRef.current && !validIds.has(currentTrackIdRef.current)) {
          stopCurrentPlayback(true);
        }
        retainQueueTrackIds(validIds);

        let revokedAnyCover = false;
        coverUrlMapRef.current.forEach((url, id) => {
          if (!validIds.has(id)) {
            URL.revokeObjectURL(url);
            coverUrlMapRef.current.delete(id);
            revokedAnyCover = true;
          }
        });
        if (revokedAnyCover) bumpCoverVersion();
        clearPlaybackError();

        commitLibrary(parsed);
        const alreadyLinked = parsed.tracks.filter((t) =>
          runtimeAudioRef.current.has(t.relativePath)
        ).length;
        showToast(
          alreadyLinked === parsed.tracks.length && parsed.tracks.length > 0
            ? `已导入索引（${parsed.tracks.length} 首曲目、${parsed.playlists.length} 个歌单）`
            : `已导入索引（${parsed.tracks.length} 首曲目、${parsed.playlists.length} 个歌单），请关联本地音频目录以播放`,
          'success'
        );
      } catch (err) {
        showToast((err as Error).message || '索引文件解析失败', 'warning');
      }
    },
    [
      commitLibrary,
      runtimeAudioRef,
      currentTrackIdRef,
      stopCurrentPlayback,
      retainQueueTrackIds,
      coverUrlMapRef,
      bumpCoverVersion,
      clearPlaybackError,
      showToast,
    ]
  );

  // Delete selected tracks from library index (never touches real local audio files or parent folders)
  const deleteTracksFromLibrary = useCallback(
    (trackIds: string[]) => {
      if (!library || trackIds.length === 0) return;
      const validIds = trackIds.filter((id) => typeof id === 'string' && id.length > 0);
      if (validIds.length === 0) return;
      const removeSet = new Set(validIds);
      const removedTracks = library.tracks.filter((t) => removeSet.has(t.id));
      if (removedTracks.length === 0) return;

      // Snapshot existing folders BEFORE removing tracks so deleting the last song keeps the directory intact
      const preservedFolderPaths = collectAllFolderPathsFromLibrary(
        library.tracks,
        library.folderPaths ?? []
      );

      for (const t of removedTracks) {
        deletedTrackIdsRef.current.add(t.id);
        runtimeAudioRef.current.delete(t.relativePath);
        runtimeAudioRef.current.delete(t.id);
        const coverUrl = coverUrlMapRef.current.get(t.id);
        if (coverUrl) {
          URL.revokeObjectURL(coverUrl);
          coverUrlMapRef.current.delete(t.id);
        }
      }
      bumpAudioSourceVersion();
      bumpCoverVersion();

      const remainingTracks = library.tracks.filter((t) => !removeSet.has(t.id));
      const now = new Date().toISOString();
      const updatedPlaylists = library.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
        updatedAt: now,
      }));

      pruneQueueTrackIds(removeSet);

      if (currentTrackId && removeSet.has(currentTrackId)) {
        stopCurrentPlayback(true);
      }

      if (remainingTracks.length === 0 && preservedFolderPaths.length === 0) {
        setLibrary(null);
        void clearSavedLibrary();
      } else {
        commitLibrary({
          ...library,
          updatedAt: now,
          folderPaths: preservedFolderPaths,
          tracks: remainingTracks,
          playlists: updatedPlaylists,
        });
      }
      showToast(`已从曲库移除 ${removedTracks.length} 首曲目（目录与本地原文件均已保留）`);
    },
    [
      library,
      runtimeAudioRef,
      coverUrlMapRef,
      bumpAudioSourceVersion,
      bumpCoverVersion,
      pruneQueueTrackIds,
      currentTrackId,
      stopCurrentPlayback,
      setLibrary,
      commitLibrary,
      showToast,
    ]
  );

  // Delete one or more folders (top-level or subfolders) and all tracks inside them from library
  const deleteFolders = useCallback(
    (folderPaths: string[]) => {
      if (!library || folderPaths.length === 0) return;
      const normalized = folderPaths.filter(Boolean);
      if (normalized.length === 0) return;

      const matchesFolder = (targetPath: string) =>
        normalized.some((fp) => targetPath === fp || targetPath.startsWith(`${fp}/`));

      const tracksToRemove = library.tracks.filter((t) => matchesFolder(t.folderPath));
      const allCurrentFolders = collectAllFolderPathsFromLibrary(
        library.tracks,
        library.folderPaths ?? []
      );
      const remainingFolders = allCurrentFolders.filter((fp) => !matchesFolder(fp));

      if (tracksToRemove.length === 0 && remainingFolders.length === allCurrentFolders.length) {
        return;
      }

      // Also prune savedDirHandles for deleted top-level folders
      const nextHandles = {...savedDirHandles};
      let handlesChanged = false;
      for (const fp of normalized) {
        if (!fp.includes('/') && nextHandles[fp]) {
          delete nextHandles[fp];
          handlesChanged = true;
        }
      }
      if (handlesChanged) {
        setSavedDirHandles(nextHandles);
        void saveDirectoryHandlesMap(nextHandles);
      }

      const removeSet = new Set(tracksToRemove.map((t) => t.id));
      for (const t of tracksToRemove) {
        deletedTrackIdsRef.current.add(t.id);
        runtimeAudioRef.current.delete(t.relativePath);
        runtimeAudioRef.current.delete(t.id);
        const coverUrl = coverUrlMapRef.current.get(t.id);
        if (coverUrl) {
          URL.revokeObjectURL(coverUrl);
          coverUrlMapRef.current.delete(t.id);
        }
      }
      bumpAudioSourceVersion();
      bumpCoverVersion();

      const remainingTracks = library.tracks.filter((t) => !removeSet.has(t.id));
      const now = new Date().toISOString();
      const updatedPlaylists = library.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
        updatedAt: now,
      }));

      pruneQueueTrackIds(removeSet);

      if (currentTrackId && removeSet.has(currentTrackId)) {
        stopCurrentPlayback(true);
      }

      if (remainingTracks.length === 0 && remainingFolders.length === 0) {
        setLibrary(null);
        void clearSavedLibrary();
      } else {
        commitLibrary({
          ...library,
          updatedAt: now,
          folderPaths: remainingFolders,
          tracks: remainingTracks,
          playlists: updatedPlaylists,
        });
      }
      showToast(
        `已从曲库移除 ${normalized.length} 个目录及 ${tracksToRemove.length} 首曲目（本地原文件未受影响）`
      );
    },
    [
      library,
      savedDirHandles,
      setSavedDirHandles,
      runtimeAudioRef,
      coverUrlMapRef,
      bumpAudioSourceVersion,
      bumpCoverVersion,
      pruneQueueTrackIds,
      currentTrackId,
      stopCurrentPlayback,
      setLibrary,
      commitLibrary,
      showToast,
    ]
  );

  const resetLibrary = useCallback(async () => {
    libraryResetVersionRef.current += 1;
    deletedTrackIdsRef.current.clear();
    pendingPersistRef.current = false;
    stopCurrentPlayback(true);
    resetQueueState();
    runtimeAudioRef.current.clear();
    runtimeByFingerprintRef.current.clear();
    runtimeLyricRef.current.clear();
    coverUrlMapRef.current.forEach((url) => URL.revokeObjectURL(url));
    coverUrlMapRef.current.clear();
    bumpAudioSourceVersion();
    bumpCoverVersion();
    setLibrary(null);
    setSavedDirHandles({});
    clearPlaybackError();
    setIsEnrichingTags(false);
    await clearSavedLibrary();
    showToast('已清空本地媒体库索引');
  }, [
    pendingPersistRef,
    stopCurrentPlayback,
    resetQueueState,
    runtimeAudioRef,
    runtimeByFingerprintRef,
    runtimeLyricRef,
    coverUrlMapRef,
    bumpAudioSourceVersion,
    bumpCoverVersion,
    setLibrary,
    setSavedDirHandles,
    clearPlaybackError,
    showToast,
  ]);

  return {
    isScanning,
    scanProgress,
    pendingScan,
    pendingDuplicateReport,
    isEnrichingTags,
    startDirectoryPickerImport,
    startFileListImport,
    startIosNativeLibraryScan,
    startDemoImport,
    confirmPendingImport,
    relinkFromPendingScan,
    cancelPendingImport,
    restoreSavedDirectoryAccess,
    relinkWithDirectoryPicker,
    refreshMountedFolders,
    exportLibraryFile,
    importLibraryIndexFile,
    deleteTracksFromLibrary,
    deleteFolders,
    resetLibrary,
  };
}
