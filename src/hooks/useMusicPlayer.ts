import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CustomEqSettings,
  FolderNode,
  LibraryIndex,
  ParsedLyrics,
  Playlist,
  PlayMode,
  RuntimeAudioSource,
  ScanResult,
  SleepTimerMode,
  SoundEffectId,
  TrackMeta,
} from '../types/music';
import {AudioEffectsEngine, DEFAULT_CUSTOM_EQ, getSoundEffectPreset} from '../utils/audioEffects';
import {extractAudioTags, inferMetaFromPath} from '../utils/audioMetadata';
import {
  applyColorThemeToDocument,
  ColorThemeId,
  readStoredColorTheme,
} from '../utils/colorThemes';
import {createDemoBundle, DemoBundle} from '../utils/demoLibrary';
import {
  convertNativeFileSrc,
  isTauriDesktop,
  isTauriIOS,
  isTauriRuntime,
  publishDesktopLyricsState,
  readLocalLyricBytes,
  scanIosDocumentsLibrary,
} from '../utils/tauriBridge';
import {
  buildFolderTreeFromTracks,
  collectFolderTrackIds,
  findFolderNode,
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
  downloadTextFile,
  parseLibraryContent,
  serializeLibraryToJson,
  serializeLibraryToXml,
} from '../utils/librarySerializer';
import {
  clearSavedLibrary,
  loadDirectoryHandlesMap,
  loadPreferences,
  loadSavedLibrary,
  saveDirectoryHandlesMap,
  saveLibraryToLocal,
  savePreferences,
} from '../utils/localStore';
import {decodeLyricBuffer, parseLrc} from '../utils/lrcParser';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'neutral' | 'success' | 'warning';
}

function fisherYatesShuffle(ids: string[], anchorId?: string): string[] {
  const pool = anchorId ? ids.filter((id) => id !== anchorId) : [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return anchorId ? [anchorId, ...pool] : pool;
}

function collectAllFolderPathsFromLibrary(
  tracks: TrackMeta[],
  existingFolderPaths: string[] = []
): string[] {
  const set = new Set<string>();
  const addWithAncestors = (fp: string) => {
    const segs = fp.split('/').filter(Boolean);
    let acc = '';
    for (const seg of segs) {
      acc = acc ? `${acc}/${seg}` : seg;
      set.add(acc);
    }
  };
  for (const fp of existingFolderPaths) addWithAncestors(fp);
  for (const t of tracks) {
    if (t.folderPath) addWithAncestors(t.folderPath);
  }
  return Array.from(set);
}

export function useMusicPlayer() {
  const [library, setLibrary] = useState<LibraryIndex | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [colorTheme, setColorTheme] = useState<ColorThemeId>(() => readStoredColorTheme());

  // Scanning & Import confirmation state
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [pendingScan, setPendingScan] = useState<ScanResult | null>(null);
  const [pendingDuplicateReport, setPendingDuplicateReport] =
    useState<DuplicateDetectionReport | null>(null);
  const [pendingDemoBundle, setPendingDemoBundle] = useState<DemoBundle | null>(null);
  const [isEnrichingTags, setIsEnrichingTags] = useState(false);

  // Runtime handles (never serialized into XML/JSON; keeps original audio untouched)
  const [savedDirHandles, setSavedDirHandles] = useState<
    Record<string, FileSystemDirectoryHandle>
  >({});
  const [audioSourceVersion, setAudioSourceVersion] = useState(0);
  const runtimeAudioRef = useRef<Map<string, RuntimeAudioSource>>(new Map());
  const runtimeByFingerprintRef = useRef<Map<string, RuntimeAudioSource>>(new Map());
  const runtimeLyricRef = useRef<Map<string, File | FileSystemFileHandle | string>>(new Map());
  const coverUrlMapRef = useRef<Map<string, string>>(new Map());
  const [coverVersion, setCoverVersion] = useState(0);

  const savedDirHandle = useMemo(() => {
    const values = Object.values(savedDirHandles);
    return values.length > 0 ? values[0] : null;
  }, [savedDirHandles]);

  // Playback state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const effectsEngineRef = useRef<AudioEffectsEngine | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const [queueTrackIds, setQueueTrackIds] = useState<string[]>([]);
  const [shuffledIds, setShuffledIds] = useState<string[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const [queueSourceLabel, setQueueSourceLabel] = useState<string>('');
  const [playMode, setPlayMode] = useState<PlayMode>('repeat-all');
  const [soundEffect, setSoundEffect] = useState<SoundEffectId>('flat');
  const soundEffectRef = useRef<SoundEffectId>('flat');
  const [customEq, setCustomEq] = useState<CustomEqSettings>(() => ({
    gains: [...DEFAULT_CUSTOM_EQ.gains],
    reverbWet: DEFAULT_CUSTOM_EQ.reverbWet,
  }));
  const customEqRef = useRef<CustomEqSettings>({
    gains: [...DEFAULT_CUSTOM_EQ.gains],
    reverbWet: DEFAULT_CUSTOM_EQ.reverbWet,
  });
  const [showSpectrum, setShowSpectrum] = useState<boolean>(true);
  const showSpectrumRef = useRef<boolean>(true);
  const [showBilingualLyrics, setShowBilingualLyrics] = useState<boolean>(true);
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const sleepTimerModeRef = useRef<SleepTimerMode>('off');
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const pendingResumeRef = useRef<{trackId: string; position: number} | null>(null);
  const lastSavedPosRef = useRef<number>(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const volumeRef = useRef(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Sync volume & mute to both HTMLAudioElement and Web Audio GainNode (fixes macOS WKWebView/Safari)
  const syncAudioVolume = useCallback((nextVol: number, nextMuted: boolean) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    volumeRef.current = clamped;
    isMutedRef.current = nextMuted;
    effectsEngineRef.current?.setVolume(clamped, nextMuted);
    const el = audioElRef.current;
    if (el) {
      if (effectsEngineRef.current?.isConnected()) {
        el.volume = 1;
        el.muted = false;
      } else {
        el.volume = nextMuted ? 0 : clamped;
        el.muted = nextMuted;
      }
    }
  }, []);

  // Lyrics state
  const [parsedLyrics, setParsedLyrics] = useState<ParsedLyrics | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'neutral') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({id: Date.now(), text, tone});
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Theme & accent color sync with <html> element
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    applyColorThemeToDocument(colorTheme);
  }, [colorTheme]);

  // Hydrate library, preferences, and saved directory handles from IndexedDB
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedLib, prefs, dirHandlesMap] = await Promise.all([
        loadSavedLibrary(),
        loadPreferences(),
        loadDirectoryHandlesMap(),
      ]);
      if (cancelled) return;

      setTheme(prefs.theme);
      setColorTheme(prefs.colorTheme);
      setPlayMode(prefs.playMode);
      setVolume(prefs.volume);
      setIsMuted(prefs.volume === 0);
      syncAudioVolume(prefs.volume, prefs.volume === 0);
      setSoundEffect(prefs.soundEffect);
      soundEffectRef.current = prefs.soundEffect;
      setCustomEq(prefs.customEq);
      customEqRef.current = prefs.customEq;
      effectsEngineRef.current?.setCustomEq(prefs.customEq, null);
      const initialShowSpectrum =
        isTauriIOS() && prefs.soundEffect === 'flat' ? false : prefs.showSpectrum;
      setShowSpectrum(initialShowSpectrum);
      showSpectrumRef.current = initialShowSpectrum;
      setShowBilingualLyrics(prefs.showBilingualLyrics);
      if (savedLib) {
        setLibrary(savedLib);

        // On native Tauri (iOS / macOS), automatically restore persisted nativePath tracks immediately
        if (isTauriRuntime()) {
          const nativeAudioMap = new Map<string, RuntimeAudioSource>();
          const nativeFpMap = new Map<string, RuntimeAudioSource>();
          const nativeLyricMap = new Map<string, File | FileSystemFileHandle | string>();
          let restoredNative = 0;
          for (const t of savedLib.tracks) {
            if (t.nativePath) {
              const src: RuntimeAudioSource = {kind: 'native-path', path: t.nativePath};
              nativeAudioMap.set(t.relativePath, src);
              nativeAudioMap.set(t.id, src);
              if (t.size > 0) {
                nativeFpMap.set(`${t.fileName.toLowerCase()}::${t.size}`, src);
              }
              restoredNative++;
            }
            if (t.lyricPath && t.nativeLyricPath) {
              nativeLyricMap.set(t.lyricPath, t.nativeLyricPath);
            }
          }
          if (restoredNative > 0) {
            runtimeAudioRef.current = nativeAudioMap;
            runtimeByFingerprintRef.current = nativeFpMap;
            runtimeLyricRef.current = nativeLyricMap;
            setAudioSourceVersion((v) => v + 1);
          }
        }

        if (prefs.lastTrackId && savedLib.tracks.some((t) => t.id === prefs.lastTrackId)) {
          setCurrentTrackId(prefs.lastTrackId);
          setQueueTrackIds(savedLib.tracks.map((t) => t.id));
          if (prefs.lastTrackPosition > 1) {
            pendingResumeRef.current = {
              trackId: prefs.lastTrackId,
              position: prefs.lastTrackPosition,
            };
            lastSavedPosRef.current = prefs.lastTrackPosition;
            setCurrentTime(prefs.lastTrackPosition);
          }
        }
      }
      if (Object.keys(dirHandlesMap).length > 0) {
        setSavedDirHandles(dirHandlesMap);
        if (savedLib) {
          const audioMap = new Map<string, RuntimeAudioSource>(runtimeAudioRef.current);
          const fpMap = new Map<string, RuntimeAudioSource>(runtimeByFingerprintRef.current);
          const lyricMap = new Map<string, File | FileSystemFileHandle | string>(
            runtimeLyricRef.current
          );
          let restoredAny = false;

          for (const [rootKey, dirHandle] of Object.entries(dirHandlesMap)) {
            try {
              const permFn = (
                dirHandle as unknown as {
                  queryPermission?: (desc: {mode: 'read'}) => Promise<'granted' | 'denied' | 'prompt'>;
                }
              ).queryPermission;
              if (permFn) {
                const state = await permFn.call(dirHandle, {mode: 'read'});
                if (state === 'granted') {
                  const scanned = await scanDirectoryHandle(dirHandle);
                  const prefix = `${rootKey}/`;
                  for (const entry of scanned.audioFiles) {
                    if (entry.fileHandle) {
                      const src: RuntimeAudioSource = {kind: 'handle', handle: entry.fileHandle};
                      audioMap.set(entry.relativePath, src);
                      audioMap.set(`${prefix}${entry.relativePath}`, src);
                      fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
                    }
                  }
                  scanned.lyricMap.forEach((f, path) => {
                    lyricMap.set(path, f);
                    lyricMap.set(`${prefix}${path}`, f);
                  });
                  restoredAny = true;
                }
              }
            } catch {
              // Will wait for user click on reconnect banner
            }
          }

          if (!cancelled && restoredAny) {
            runtimeAudioRef.current = audioMap;
            runtimeByFingerprintRef.current = fpMap;
            runtimeLyricRef.current = lyricMap;
            setAudioSourceVersion((v) => v + 1);
          }
        }
      }
      setIsHydrating(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist user preferences (including resume playback position, custom EQ & visual toggles)
  useEffect(() => {
    if (isHydrating) return;
    void savePreferences({
      theme,
      colorTheme,
      playMode,
      volume,
      lastTrackId: currentTrackId,
      lastTrackPosition: lastSavedPosRef.current,
      soundEffect,
      customEq,
      showSpectrum,
      showBilingualLyrics,
    });
  }, [
    theme,
    colorTheme,
    playMode,
    volume,
    currentTrackId,
    soundEffect,
    customEq,
    showSpectrum,
    showBilingualLyrics,
    isHydrating,
  ]);

  // Periodically save playback position for seamless resume across reloads
  useEffect(() => {
    if (isHydrating || !currentTrackId) return;
    if (Math.abs(currentTime - lastSavedPosRef.current) < 3 && isPlaying) return;
    lastSavedPosRef.current = currentTime;
    void savePreferences({
      theme,
      colorTheme,
      playMode,
      volume,
      lastTrackId: currentTrackId,
      lastTrackPosition: currentTime,
      soundEffect,
      customEq,
      showSpectrum,
      showBilingualLyrics,
    });
  }, [
    currentTime,
    isPlaying,
    isHydrating,
    currentTrackId,
    theme,
    colorTheme,
    playMode,
    volume,
    soundEffect,
    customEq,
    showSpectrum,
    showBilingualLyrics,
  ]);

  // Sleep timer countdown
  useEffect(() => {
    sleepTimerModeRef.current = sleepTimerMode;
    if (sleepTimerMode === 'off' || sleepTimerMode === 'end-of-track') {
      setSleepTimerRemainingSec(null);
      return;
    }
    const totalSec = parseInt(sleepTimerMode, 10) * 60;
    setSleepTimerRemainingSec(totalSec);

    const timer = window.setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timer);
          if (audioElRef.current && !audioElRef.current.paused) {
            audioElRef.current.pause();
          }
          setIsPlaying(false);
          setSleepTimerMode('off');
          sleepTimerModeRef.current = 'off';
          showToast('睡眠定时已到，已自动暂停播放');
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [sleepTimerMode, showToast]);

  // Derived maps & folder tree
  const trackMap = useMemo(() => {
    const map = new Map<string, TrackMeta>();
    if (library) {
      for (const t of library.tracks) map.set(t.id, t);
    }
    return map;
  }, [library]);

  const folderTree: FolderNode | null = useMemo(() => {
    if (!library) return null;
    return buildFolderTreeFromTracks(library.rootName, library.tracks, library.folderPaths);
  }, [library]);

  const currentTrack = useMemo(() => {
    return currentTrackId ? trackMap.get(currentTrackId) ?? null : null;
  }, [currentTrackId, trackMap]);

  // Smart resolver checking exact path, unprefixed path, and fileName::size fingerprint
  const resolveAudioSource = useCallback((track: TrackMeta): RuntimeAudioSource | undefined => {
    const exact =
      runtimeAudioRef.current.get(track.relativePath) ?? runtimeAudioRef.current.get(track.id);
    if (exact) return exact;
    const slashIdx = track.relativePath.indexOf('/');
    if (slashIdx > 0) {
      const stripped = track.relativePath.slice(slashIdx + 1);
      const byStripped = runtimeAudioRef.current.get(stripped);
      if (byStripped) return byStripped;
    }
    if (track.size > 0) {
      const byFp = runtimeByFingerprintRef.current.get(
        `${track.fileName.toLowerCase()}::${track.size}`
      );
      if (byFp) return byFp;
    }
    return undefined;
  }, []);

  const playableCount = useMemo(() => {
    void audioSourceVersion;
    if (!library) return 0;
    let count = 0;
    for (const t of library.tracks) {
      if (resolveAudioSource(t)) count++;
    }
    return count;
  }, [library, audioSourceVersion, resolveAudioSource]);

  const isTrackPlayable = useCallback(
    (relativePath: string) => {
      void audioSourceVersion;
      const track = trackMap.get(relativePath);
      if (track) return Boolean(resolveAudioSource(track));
      return runtimeAudioRef.current.has(relativePath);
    },
    [audioSourceVersion, trackMap, resolveAudioSource]
  );

  const getTrackCoverUrl = useCallback(
    (track: TrackMeta | null): string | null => {
      void coverVersion;
      if (!track) return null;
      return coverUrlMapRef.current.get(track.id) ?? track.staticCoverUrl ?? null;
    },
    [coverVersion]
  );

  // Persist library updates helper
  const commitLibrary = useCallback((next: LibraryIndex) => {
    setLibrary(next);
    void saveLibraryToLocal(next);
  }, []);

  // Background metadata enrichment (embedded tags & covers)
  const enrichTracksInBackground = useCallback(
    async (
      tracks: TrackMeta[],
      audioMap: Map<string, RuntimeAudioSource>,
      baseLibrary: LibraryIndex
    ) => {
      setIsEnrichingTags(true);
      const updatedTracks = [...tracks];
      let changed = false;

      for (let i = 0; i < updatedTracks.length; i++) {
        const track = updatedTracks[i];
        const source = audioMap.get(track.relativePath);
        if (!source || source.kind === 'demo-blob' || source.kind === 'native-path') continue;

        try {
          const file = source.kind === 'file' ? source.file : await source.handle.getFile();
          const tags = await extractAudioTags(file, track.format);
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
            coverUrlMapRef.current.set(track.id, url);
            setCoverVersion((v) => v + 1);
          }

          if (trackChanged) {
            updatedTracks[i] = nextTrack;
            changed = true;
          }
        } catch {
          // Skip unreadable tags gracefully
        }

        // Batch update UI every 12 files (merge by track.id so concurrent multi-folder imports never overwrite)
        if (changed && (i + 1) % 12 === 0) {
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

      if (changed) {
        const patchMap = new Map(updatedTracks.map((t) => [t.id, t]));
        setLibrary((prev) => {
          if (!prev) return prev;
          const finalLib: LibraryIndex = {
            ...prev,
            updatedAt: new Date().toISOString(),
            tracks: prev.tracks.map((t) => patchMap.get(t.id) ?? t),
          };
          void saveLibraryToLocal(finalLib);
          return finalLib;
        });
      }
      setIsEnrichingTags(false);
    },
    []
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
      setAudioSourceVersion((v) => v + 1);
      setPlaybackError(null);

      if (result.rootHandle) {
        const nextHandles = {...savedDirHandles, [result.rootName]: result.rootHandle};
        setSavedDirHandles(nextHandles);
        void saveDirectoryHandlesMap(nextHandles);
      }

      if (matched > 0 || !silentIfZero) {
        showToast(`已成功关联 ${matched} / ${library.tracks.length} 首本地音频`, 'success');
      }
      if (matched > 0) {
        void enrichTracksInBackground(library.tracks, audioMap, library);
      }
      return matched;
    },
    [library, savedDirHandles, showToast, enrichTracksInBackground]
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
            // Persist matched nativePath onto library tracks so next cold start needs zero relink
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
          const reqPerm = (
            dirHandle as unknown as {
              requestPermission?: (desc: {mode: 'read'}) => Promise<'granted' | 'denied' | 'prompt'>;
            }
          ).requestPermission;
          if (reqPerm) {
            const perm = await reqPerm.call(dirHandle, {mode: 'read'});
            if (perm !== 'granted') continue;
          }
          const scanned = await scanDirectoryHandle(dirHandle, (n) => setScanProgress(n));
          const prefix = `${rootKey}/`;
          for (const entry of scanned.audioFiles) {
            if (entry.fileHandle) {
              const src: RuntimeAudioSource = {kind: 'handle', handle: entry.fileHandle};
              audioMap.set(entry.relativePath, src);
              audioMap.set(`${prefix}${entry.relativePath}`, src);
              if (entry.size > 0) {
                fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
              }
            }
          }
          scanned.lyricMap.forEach((f, path) => {
            lyricMap.set(path, f);
            lyricMap.set(`${prefix}${path}`, f);
          });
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
      setAudioSourceVersion((v) => v + 1);
      setPlaybackError(null);

      const matched = library.tracks.filter((t) => Boolean(resolveAudioSource(t))).length;
      showToast(`已恢复 ${grantedCount} 个目录授权（${matched}/${library.tracks.length} 首就绪）`, 'success');
      void enrichTracksInBackground(library.tracks, audioMap, library);
      return true;
    } catch {
      setIsScanning(false);
      showToast('目录授权已失效，请重新选择本地目录', 'warning');
      return false;
    }
  }, [savedDirHandles, library, showToast, resolveAudioSource, enrichTracksInBackground]);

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
          const reqPerm = (
            dirHandle as unknown as {
              requestPermission?: (desc: {mode: 'read'}) => Promise<'granted' | 'denied' | 'prompt'>;
            }
          ).requestPermission;
          if (reqPerm) {
            const perm = await reqPerm.call(dirHandle, {mode: 'read'});
            if (perm !== 'granted') continue;
          }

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

      // Keep untouched roots & still-existing tracks in refreshed roots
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
      // Append newly discovered tracks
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
        setQueueTrackIds((prev) => prev.filter((id) => !removedIds.has(id)));
        setShuffledIds((prev) => prev.filter((id) => !removedIds.has(id)));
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
      setAudioSourceVersion((v) => v + 1);
      setPlaybackError(null);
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
        void enrichTracksInBackground(newlyAddedTracks, audioMap, nextLibrary);
      }
      return true;
    } catch {
      setIsScanning(false);
      showToast('目录增量刷新失败，请检查目录权限后重试', 'warning');
      return false;
    }
  }, [savedDirHandles, library, commitLibrary, showToast, enrichTracksInBackground]);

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
      // where entries already carry their own top-level album folder names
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
          setQueueTrackIds((prev) => prev.map((id) => idRemap.get(id) ?? id));
          setShuffledIds((prev) => prev.map((id) => idRemap.get(id) ?? id));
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
      setAudioSourceVersion((v) => v + 1);
      setPlaybackError(null);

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
        void enrichTracksInBackground(incomingTracks, audioMap, nextLibrary);
      }
    },
    [
      pendingScan,
      pendingDuplicateReport,
      pendingDemoBundle,
      library,
      savedDirHandles,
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

  // Load lyrics whenever current track changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!currentTrack) {
        setParsedLyrics(null);
        return;
      }

      // 1. Check same-folder matched .lrc file first
      if (currentTrack.lyricPath || currentTrack.nativeLyricPath) {
        const lrcHandleOrFile =
          (currentTrack.lyricPath
            ? runtimeLyricRef.current.get(currentTrack.lyricPath) ??
              runtimeLyricRef.current.get(
                `__name__:${currentTrack.lyricPath.split('/').pop()?.toLowerCase() ?? ''}`
              )
            : undefined) ?? currentTrack.nativeLyricPath;
        if (lrcHandleOrFile) {
          try {
            let buf: ArrayBuffer;
            let lrcName = currentTrack.lyricPath?.split('/').pop() || '歌词.lrc';
            if (typeof lrcHandleOrFile === 'string') {
              const bytes = await readLocalLyricBytes(lrcHandleOrFile);
              if (!bytes) throw new Error('Unable to read native lyric');
              buf = bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength
              ) as ArrayBuffer;
              lrcName = lrcHandleOrFile.split('/').pop() || lrcName;
            } else {
              const file =
                lrcHandleOrFile instanceof File
                  ? lrcHandleOrFile
                  : await lrcHandleOrFile.getFile();
              buf = await file.arrayBuffer();
              lrcName = file.name;
            }
            const text = decodeLyricBuffer(buf);
            if (!cancelled) {
              setParsedLyrics(parseLrc(text, `同名歌词 · ${lrcName}`));
              return;
            }
          } catch {
            // Fall through to inline lyrics
          }
        }
      }

      // 2. Fallback to embedded or manually attached lyrics stored in metadata
      if (currentTrack.inlineLyrics) {
        if (!cancelled) {
          setParsedLyrics(parseLrc(currentTrack.inlineLyrics, '内嵌 / 已关联歌词'));
          return;
        }
      }

      if (!cancelled) {
        setParsedLyrics(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack, audioSourceVersion]);

  // Manually attach an .lrc file to any track
  const attachLyricFile = useCallback(
    async (trackId: string, file: File) => {
      if (!library) return;
      try {
        const buf = await file.arrayBuffer();
        const text = decodeLyricBuffer(buf);
        const nextTracks = library.tracks.map((t) =>
          t.id === trackId ? {...t, inlineLyrics: text} : t
        );
        commitLibrary({
          ...library,
          updatedAt: new Date().toISOString(),
          tracks: nextTracks,
        });
        if (currentTrackId === trackId) {
          setParsedLyrics(parseLrc(text, `手动关联 · ${file.name}`));
        }
        showToast(`已为当前曲目关联歌词：${file.name}`, 'success');
      } catch {
        showToast('读取歌词文件失败', 'warning');
      }
    },
    [library, commitLibrary, currentTrackId, showToast]
  );

  // Per-track lyric timing offset adjustment (±0.2s or reset)
  const adjustTrackLyricOffset = useCallback(
    (trackId: string, deltaOrReset: number | 'reset') => {
      if (!library) return;
      const target = library.tracks.find((t) => t.id === trackId);
      if (!target) return;
      const current = target.lyricOffsetSec ?? 0;
      const nextOffset =
        deltaOrReset === 'reset'
          ? 0
          : Math.max(-15, Math.min(15, Math.round((current + deltaOrReset) * 10) / 10));

      commitLibrary({
        ...library,
        updatedAt: new Date().toISOString(),
        tracks: library.tracks.map((t) =>
          t.id === trackId
            ? {...t, lyricOffsetSec: nextOffset === 0 ? undefined : nextOffset}
            : t
        ),
      });
    },
    [library, commitLibrary]
  );

  // Audio playback core
  const loadAndPlayTrack = useCallback(
    async (trackId: string, autoPlay = true) => {
      const track = trackMap.get(trackId);
      if (!track) return;

      setCurrentTrackId(trackId);
      setPlaybackError(null);

      const source = resolveAudioSource(track);
      if (!source) {
        setIsPlaying(false);
        setPlaybackError(
          '浏览器刷新后会重置本地文件临时访问权限，请点击「关联本地音频」重新选择对应目录即可恢复播放（歌单与索引均已保留）。'
        );
        showToast('请先关联本地音频目录以激活播放', 'warning');
        return;
      }

      const audioEl = audioElRef.current;
      if (!audioEl) return;

      try {
        if (activeObjectUrlRef.current) {
          URL.revokeObjectURL(activeObjectUrlRef.current);
          activeObjectUrlRef.current = null;
        }

        let url: string;
        if (source.kind === 'native-path') {
          // Stream directly from local disk via Tauri asset:// protocol (supports iOS background & range seek)
          url = convertNativeFileSrc(source.path);
        } else {
          let blob: Blob;
          if (source.kind === 'demo-blob') {
            blob = source.blob;
          } else if (source.kind === 'file') {
            blob = source.file;
          } else {
            blob = await source.handle.getFile();
          }
          url = URL.createObjectURL(blob);
          activeObjectUrlRef.current = url;
        }

        audioEl.src = url;
        syncAudioVolume(volumeRef.current, isMutedRef.current);
        audioEl.load();

        // Resume saved playback position if this is the hydrated last track
        const resume = pendingResumeRef.current;
        if (resume && resume.trackId === trackId && resume.position > 1) {
          pendingResumeRef.current = null;
          const applyResume = () => {
            if (Number.isFinite(audioEl.duration) && resume.position < audioEl.duration - 1.5) {
              audioEl.currentTime = resume.position;
              setCurrentTime(resume.position);
            }
          };
          if (audioEl.readyState >= 1) {
            applyResume();
          } else {
            audioEl.addEventListener('loadedmetadata', applyResume, {once: true});
          }
        } else {
          pendingResumeRef.current = null;
          lastSavedPosRef.current = 0;
        }

        if (autoPlay) {
          if (soundEffectRef.current !== 'flat' || showSpectrumRef.current) {
            effectsEngineRef.current?.ensureConnected(audioEl);
            effectsEngineRef.current?.setCustomEq(customEqRef.current, audioEl);
            effectsEngineRef.current?.setPreset(soundEffectRef.current, audioEl);
          } else {
            effectsEngineRef.current?.resumeIfNeeded();
          }
          syncAudioVolume(volumeRef.current, isMutedRef.current);
          await audioEl.play();
          setIsPlaying(true);
        } else {
          setIsPlaying(false);
        }
      } catch {
        setIsPlaying(false);
        setPlaybackError(`无法解码或播放 ${track.fileName}（格式：${track.format}）`);
        showToast(`播放失败：${track.title}`, 'warning');
      }
    },
    [trackMap, resolveAudioSource, showToast, syncAudioVolume]
  );

  // Append a directory or playlist to the existing queue (never clears existing queue!) and start playing
  const playContextTracks = useCallback(
    (trackIds: string[], startTrackId?: string, sourceLabel = '当前列表') => {
      if (trackIds.length === 0) {
        showToast('当前列表没有可播放的曲目', 'warning');
        return;
      }
      const targetId = startTrackId && trackIds.includes(startTrackId) ? startTrackId : trackIds[0];
      const existing = new Set(queueTrackIds);
      const additions = trackIds.filter((id) => !existing.has(id));

      if (additions.length > 0) {
        const nextQueue = [...queueTrackIds, ...additions];
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          prevShuf.length === 0
            ? fisherYatesShuffle(nextQueue, targetId)
            : [...prevShuf, ...fisherYatesShuffle(additions)]
        );
        showToast(`已追加 ${additions.length} 首曲目到播放队列并开始播放`, 'success');
      }
      setQueueSourceLabel(sourceLabel);
      void loadAndPlayTrack(targetId, true);
    },
    [queueTrackIds, loadAndPlayTrack, showToast]
  );

  // Double-clicking a single track appends ONLY that track to queue (without clearing) and plays it
  const playSingleTrackAppend = useCallback(
    (trackId: string) => {
      const alreadyInQueue = queueTrackIds.includes(trackId);
      if (!alreadyInQueue) {
        setQueueTrackIds((prev) => (prev.includes(trackId) ? prev : [...prev, trackId]));
        setShuffledIds((prevShuf) =>
          prevShuf.includes(trackId)
            ? prevShuf
            : prevShuf.length === 0
            ? [trackId]
            : [...prevShuf, trackId]
        );
        const title = trackMap.get(trackId)?.title;
        if (title) showToast(`已追加并播放：${title}`);
      }
      void loadAndPlayTrack(trackId, true);
    },
    [queueTrackIds, loadAndPlayTrack, trackMap, showToast]
  );

  const enqueueTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const existing = new Set(queueTrackIds);
      const additions = trackIds.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        setQueueTrackIds((prev) => [...prev, ...additions]);
        setShuffledIds((prevShuf) => [...prevShuf, ...additions]);
        showToast(`已追加 ${additions.length} 首曲目到播放队列`, 'success');
      } else {
        showToast('所选曲目已在播放队列中');
      }
    },
    [queueTrackIds, showToast]
  );

  // Insert one or more tracks right after the currently playing track (Play Next / 插队)
  const playNextTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const deduped = Array.from(new Set(trackIds)).filter((id) => id !== currentTrackId);
      if (deduped.length === 0) {
        showToast('该曲目正在播放中');
        return;
      }
      const insertSet = new Set(deduped);

      const insertAfterCurrent = (list: string[]): string[] => {
        const cleaned = list.filter((id) => !insertSet.has(id));
        if (!currentTrackId) return [...deduped, ...cleaned];
        const idx = cleaned.indexOf(currentTrackId);
        if (idx < 0) return [...deduped, ...cleaned];
        return [...cleaned.slice(0, idx + 1), ...deduped, ...cleaned.slice(idx + 1)];
      };

      setQueueTrackIds((prev) => insertAfterCurrent(prev));
      setShuffledIds((prev) => (prev.length > 0 ? insertAfterCurrent(prev) : prev));

      if (deduped.length === 1) {
        const title = trackMap.get(deduped[0])?.title || '所选曲目';
        showToast(`已设为下一首播放：${title}`, 'success');
      } else {
        showToast(`已将 ${deduped.length} 首曲目设为下一首播放`, 'success');
      }
    },
    [currentTrackId, trackMap, showToast]
  );

  // Drag-and-drop reorder within the active visible queue
  const reorderQueue = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      const move = (list: string[]): string[] => {
        if (fromIndex >= list.length || toIndex >= list.length) return list;
        const copy = [...list];
        const [item] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, item);
        return copy;
      };
      if (playMode === 'shuffle') {
        setShuffledIds((prev) => move(prev.length > 0 ? prev : queueTrackIds));
      } else {
        setQueueTrackIds((prev) => move(prev));
      }
    },
    [playMode, queueTrackIds]
  );

  const collectTrackIdsForFolders = useCallback(
    (folderPaths: string[]): string[] => {
      if (!folderTree || folderPaths.length === 0) return [];
      const seen = new Set<string>();
      const ordered: string[] = [];
      for (const fp of folderPaths) {
        const node = findFolderNode(folderTree, fp);
        if (!node) continue;
        const ids = collectFolderTrackIds(node, true);
        for (const id of ids) {
          if (!seen.has(id)) {
            seen.add(id);
            ordered.push(id);
          }
        }
      }
      return ordered;
    },
    [folderTree]
  );

  const enqueueFolders = useCallback(
    (folderPaths: string[]) => {
      if (folderPaths.length === 0) return;
      const ids = collectTrackIdsForFolders(folderPaths);
      if (ids.length === 0) {
        showToast('所选目录下没有可加入的曲目', 'warning');
        return;
      }
      const existing = new Set(queueTrackIds);
      const additions = ids.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        setQueueTrackIds((prev) => [...prev, ...additions]);
        setShuffledIds((prevShuf) => [...prevShuf, ...additions]);
        showToast(
          `已将 ${folderPaths.length} 个目录下的 ${additions.length} 首曲目加入播放队列`,
          'success'
        );
      } else {
        showToast('所选目录下的曲目已在播放队列中');
      }
    },
    [collectTrackIdsForFolders, queueTrackIds, showToast]
  );

  const removeFromQueue = useCallback((trackId: string) => {
    setQueueTrackIds((prev) => prev.filter((id) => id !== trackId));
    setShuffledIds((prev) => prev.filter((id) => id !== trackId));
  }, []);

  const removeManyFromQueue = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const toRemove = new Set(trackIds);
      setQueueTrackIds((prev) => prev.filter((id) => !toRemove.has(id)));
      setShuffledIds((prev) => prev.filter((id) => !toRemove.has(id)));
      if (currentTrackId && toRemove.has(currentTrackId)) {
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
        }
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
      }
      showToast(`已从播放队列移除 ${trackIds.length} 首曲目`);
    },
    [currentTrackId, showToast]
  );

  const removeFoldersFromQueue = useCallback(
    (folderPaths: string[]) => {
      if (folderPaths.length === 0) return;
      const ids = collectTrackIdsForFolders(folderPaths);
      const idSet = new Set(ids);
      const present = queueTrackIds.filter((id) => idSet.has(id));
      if (present.length === 0) {
        showToast('所选目录下暂无歌曲在播放队列中');
        return;
      }
      removeManyFromQueue(present);
    },
    [collectTrackIdsForFolders, queueTrackIds, removeManyFromQueue, showToast]
  );

  const changeSoundEffect = useCallback(
    (nextId: SoundEffectId) => {
      setSoundEffect(nextId);
      soundEffectRef.current = nextId;
      effectsEngineRef.current?.setCustomEq(customEqRef.current, audioElRef.current);
      effectsEngineRef.current?.setPreset(nextId, audioElRef.current);
      const preset = getSoundEffectPreset(nextId, customEqRef.current);
      showToast(
        nextId === 'flat' ? '音效已切换：原声直出' : `音效已切换：${preset.name}`,
        'success'
      );
    },
    [showToast]
  );

  const updateCustomEq = useCallback((next: CustomEqSettings) => {
    setCustomEq(next);
    customEqRef.current = next;
    effectsEngineRef.current?.setCustomEq(next, audioElRef.current);
  }, []);

  const toggleSpectrum = useCallback(() => {
    setShowSpectrum((prev) => {
      const next = !prev;
      showSpectrumRef.current = next;
      if (next && audioElRef.current && !audioElRef.current.paused) {
        effectsEngineRef.current?.ensureConnected(audioElRef.current);
      }
      return next;
    });
  }, []);

  const toggleBilingualLyrics = useCallback(() => {
    setShowBilingualLyrics((prev) => !prev);
  }, []);

  const getFrequencyData = useCallback((target: Uint8Array<ArrayBuffer>) => {
    return effectsEngineRef.current?.getFrequencyData(target) ?? false;
  }, []);

  const selectSleepTimer = useCallback(
    (mode: SleepTimerMode) => {
      setSleepTimerMode(mode);
      sleepTimerModeRef.current = mode;
      if (mode === 'off') {
        showToast('已关闭睡眠定时');
      } else if (mode === 'end-of-track') {
        showToast('睡眠定时：播完当前曲后自动暂停', 'success');
      } else {
        showToast(`睡眠定时：${mode} 分钟后自动暂停`, 'success');
      }
    },
    [showToast]
  );

  const clearQueue = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.removeAttribute('src');
    }
    setQueueTrackIds([]);
    setShuffledIds([]);
    setQueueSourceLabel('');
    setCurrentTrackId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setParsedLyrics(null);
    showToast('已清空播放队列');
  }, [showToast]);

  const togglePlayPause = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;

    if (!currentTrackId) {
      if (library && library.tracks.length > 0) {
        playContextTracks(
          library.tracks.map((t) => t.id),
          library.tracks[0].id,
          library.rootName
        );
      }
      return;
    }

    if (!audioEl.src) {
      await loadAndPlayTrack(currentTrackId, true);
      return;
    }

    if (audioEl.paused) {
      try {
        if (soundEffectRef.current !== 'flat' || showSpectrumRef.current) {
          effectsEngineRef.current?.ensureConnected(audioEl);
          effectsEngineRef.current?.setCustomEq(customEqRef.current, audioEl);
          effectsEngineRef.current?.setPreset(soundEffectRef.current, audioEl);
        } else {
          effectsEngineRef.current?.resumeIfNeeded();
        }
        await audioEl.play();
        setIsPlaying(true);
      } catch {
        await loadAndPlayTrack(currentTrackId, true);
      }
    } else {
      audioEl.pause();
      setIsPlaying(false);
    }
  }, [currentTrackId, library, playContextTracks, loadAndPlayTrack]);

  const activeOrderedQueue = useMemo(() => {
    if (playMode === 'shuffle') {
      return shuffledIds.length > 0 ? shuffledIds : queueTrackIds;
    }
    return queueTrackIds;
  }, [playMode, shuffledIds, queueTrackIds]);

  const playNext = useCallback(
    (fromAutoEnd = false) => {
      const audioEl = audioElRef.current;
      if (fromAutoEnd && sleepTimerModeRef.current === 'end-of-track') {
        if (audioEl) audioEl.pause();
        setIsPlaying(false);
        setSleepTimerMode('off');
        sleepTimerModeRef.current = 'off';
        showToast('本曲已播完，睡眠定时已自动暂停播放');
        return;
      }

      if (fromAutoEnd && playMode === 'repeat-one' && audioEl && currentTrackId) {
        audioEl.currentTime = 0;
        void audioEl.play();
        return;
      }

      if (activeOrderedQueue.length === 0) return;
      const idx = currentTrackId ? activeOrderedQueue.indexOf(currentTrackId) : -1;
      const nextIdx = (idx + 1) % activeOrderedQueue.length;
      const nextId = activeOrderedQueue[nextIdx];
      if (nextId) {
        void loadAndPlayTrack(nextId, true);
      }
    },
    [playMode, activeOrderedQueue, currentTrackId, loadAndPlayTrack, showToast]
  );

  const playPrev = useCallback(() => {
    const audioEl = audioElRef.current;
    if (audioEl && audioEl.currentTime > 3) {
      audioEl.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (activeOrderedQueue.length === 0) return;
    const idx = currentTrackId ? activeOrderedQueue.indexOf(currentTrackId) : 0;
    const prevIdx = (idx - 1 + activeOrderedQueue.length) % activeOrderedQueue.length;
    const prevId = activeOrderedQueue[prevIdx];
    if (prevId) {
      void loadAndPlayTrack(prevId, true);
    }
  }, [activeOrderedQueue, currentTrackId, loadAndPlayTrack]);

  const seekTo = useCallback((seconds: number) => {
    const audioEl = audioElRef.current;
    if (!audioEl || !Number.isFinite(seconds)) return;
    const clamped = Math.max(0, Math.min(seconds, audioEl.duration || duration || 0));
    audioEl.currentTime = clamped;
    setCurrentTime(clamped);
  }, [duration]);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => {
      const next: PlayMode =
        prev === 'repeat-all' ? 'shuffle' : prev === 'shuffle' ? 'repeat-one' : 'repeat-all';
      if (next === 'shuffle' && queueTrackIds.length > 0) {
        setShuffledIds(fisherYatesShuffle(queueTrackIds, currentTrackId ?? undefined));
      }
      const label =
        next === 'repeat-all' ? '列表循环' : next === 'shuffle' ? '随机播放' : '单曲循环';
      showToast(`播放模式：${label}`);
      return next;
    });
  }, [queueTrackIds, currentTrackId, showToast]);

  const updateVolume = useCallback(
    (val: number) => {
      const clamped = Math.max(0, Math.min(1, val));
      const muted = clamped === 0;
      setVolume(clamped);
      setIsMuted(muted);
      syncAudioVolume(clamped, muted);
    },
    [syncAudioVolume]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      const effectiveVol = !next && volumeRef.current === 0 ? 0.5 : volumeRef.current;
      if (!next && volumeRef.current === 0) {
        setVolume(effectiveVol);
      }
      syncAudioVolume(effectiveVol, next);
      return next;
    });
  }, [syncAudioVolume]);

  // Bind audio element events & Web Audio effects engine lifecycle
  useEffect(() => {
    const el = new Audio();
    el.preload = 'metadata';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    audioElRef.current = el;
    const engine = new AudioEffectsEngine();
    effectsEngineRef.current = engine;

    return () => {
      el.pause();
      engine.dispose();
      effectsEngineRef.current = null;
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;

    const onTimeUpdate = () => setCurrentTime(el.currentTime || 0);
    const onLoadedMeta = () => {
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      setDuration(d);
      if (d > 0 && currentTrackId) {
        setLibrary((prev) => {
          if (!prev) return prev;
          const target = prev.tracks.find((t) => t.id === currentTrackId);
          if (!target || Math.abs(target.duration - d) < 0.5) return prev;
          const updated: LibraryIndex = {
            ...prev,
            tracks: prev.tracks.map((t) => (t.id === currentTrackId ? {...t, duration: d} : t)),
          };
          void saveLibraryToLocal(updated);
          return updated;
        });
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => playNext(true);

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('loadedmetadata', onLoadedMeta);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnded);

    return () => {
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('loadedmetadata', onLoadedMeta);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnded);
    };
  }, [currentTrackId, playNext]);

  // System Media Session API (macOS media keys & iPhone Lock Screen / Control Center)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) {
      return;
    }
    const cover = getTrackCoverUrl(currentTrack);
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        artwork: cover ? [{src: cover, sizes: '512x512', type: 'image/jpeg'}] : [],
      });
      navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekTo(details.seekTime);
      });
    } catch {
      // Some browsers restrict partial handlers
    }
  }, [currentTrack, getTrackCoverUrl, togglePlayPause, playPrev, playNext, seekTo]);

  // Publish live lyrics state for the separate native Tauri desktop-lyrics window (desktop only)
  useEffect(() => {
    if (!isTauriDesktop()) return;
    publishDesktopLyricsState({
      trackTitle: currentTrack?.title ?? '',
      artist: currentTrack?.artist ?? '',
      lines: parsedLyrics?.lines ?? [],
      isSynced: Boolean(parsedLyrics?.isSynced),
      currentTime,
      duration: duration > 0 ? duration : currentTrack?.duration || 0,
      isPlaying,
      lyricOffsetSec: currentTrack?.lyricOffsetSec ?? 0,
      showBilingual: showBilingualLyrics,
      updatedAt: Date.now(),
    });
  }, [currentTrack, parsedLyrics, currentTime, duration, isPlaying, showBilingualLyrics]);

  // Playlist operations
  const createPlaylist = useCallback(
    (name: string, initialTrackIds: string[] = []): Playlist | null => {
      if (!library) return null;
      const trimmed = name.trim();
      if (!trimmed) return null;
      const now = new Date().toISOString();
      const uniqueIds = Array.from(new Set(initialTrackIds));
      const newPl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed,
        createdAt: now,
        updatedAt: now,
        trackIds: uniqueIds,
      };
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: [...library.playlists, newPl],
      });
      showToast(
        uniqueIds.length > 0
          ? `已创建歌单「${trimmed}」并加入 ${uniqueIds.length} 首曲目`
          : `已创建歌单「${trimmed}」`,
        'success'
      );
      return newPl;
    },
    [library, commitLibrary, showToast]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, nextName: string) => {
      if (!library) return;
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId ? {...pl, name: trimmed, updatedAt: now} : pl
        ),
      });
      showToast(`歌单已重命名为「${trimmed}」`, 'success');
    },
    [library, commitLibrary, showToast]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      if (!library) return;
      const target = library.playlists.find((p) => p.id === playlistId);
      commitLibrary({
        ...library,
        updatedAt: new Date().toISOString(),
        playlists: library.playlists.filter((p) => p.id !== playlistId),
      });
      if (target) showToast(`已删除歌单「${target.name}」`);
    },
    [library, commitLibrary, showToast]
  );

  const addTracksToPlaylist = useCallback(
    (playlistId: string, trackIds: string[]) => {
      if (!library || trackIds.length === 0) return;
      const target = library.playlists.find((p) => p.id === playlistId);
      if (!target) return;

      const existing = new Set(target.trackIds);
      const additions = trackIds.filter((id) => !existing.has(id));
      if (additions.length === 0) {
        showToast(`所选曲目均已在「${target.name}」中`);
        return;
      }

      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: [...pl.trackIds, ...additions], updatedAt: now}
            : pl
        ),
      });
      showToast(`已将 ${additions.length} 首曲目加入「${target.name}」`, 'success');
    },
    [library, commitLibrary, showToast]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      if (!library) return;
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: pl.trackIds.filter((id) => id !== trackId), updatedAt: now}
            : pl
        ),
      });
      showToast('已从歌单移除曲目');
    },
    [library, commitLibrary, showToast]
  );

  const removeManyFromPlaylist = useCallback(
    (playlistId: string, trackIds: string[]) => {
      if (!library || trackIds.length === 0) return;
      const removeSet = new Set(trackIds);
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: pl.trackIds.filter((id) => !removeSet.has(id)), updatedAt: now}
            : pl
        ),
      });
      showToast(`已从歌单移除 ${trackIds.length} 首曲目`);
    },
    [library, commitLibrary, showToast]
  );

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
    [commitLibrary, showToast]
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
        runtimeAudioRef.current.delete(t.relativePath);
        runtimeAudioRef.current.delete(t.id);
        const coverUrl = coverUrlMapRef.current.get(t.id);
        if (coverUrl) {
          URL.revokeObjectURL(coverUrl);
          coverUrlMapRef.current.delete(t.id);
        }
      }
      setAudioSourceVersion((v) => v + 1);
      setCoverVersion((v) => v + 1);

      const remainingTracks = library.tracks.filter((t) => !removeSet.has(t.id));
      const now = new Date().toISOString();
      const updatedPlaylists = library.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
        updatedAt: now,
      }));

      setQueueTrackIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setShuffledIds((prev) => prev.filter((id) => !removeSet.has(id)));

      if (currentTrackId && removeSet.has(currentTrackId)) {
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
        }
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
        setParsedLyrics(null);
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
    [library, currentTrackId, commitLibrary, showToast]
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
        runtimeAudioRef.current.delete(t.relativePath);
        runtimeAudioRef.current.delete(t.id);
        const coverUrl = coverUrlMapRef.current.get(t.id);
        if (coverUrl) {
          URL.revokeObjectURL(coverUrl);
          coverUrlMapRef.current.delete(t.id);
        }
      }
      setAudioSourceVersion((v) => v + 1);
      setCoverVersion((v) => v + 1);

      const remainingTracks = library.tracks.filter((t) => !removeSet.has(t.id));
      const now = new Date().toISOString();
      const updatedPlaylists = library.playlists.map((pl) => ({
        ...pl,
        trackIds: pl.trackIds.filter((id) => !removeSet.has(id)),
        updatedAt: now,
      }));

      setQueueTrackIds((prev) => prev.filter((id) => !removeSet.has(id)));
      setShuffledIds((prev) => prev.filter((id) => !removeSet.has(id)));

      if (currentTrackId && removeSet.has(currentTrackId)) {
        if (audioElRef.current) {
          audioElRef.current.pause();
          audioElRef.current.removeAttribute('src');
        }
        setIsPlaying(false);
        setCurrentTrackId(null);
        setCurrentTime(0);
        setDuration(0);
        setParsedLyrics(null);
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
    [library, savedDirHandles, currentTrackId, commitLibrary, showToast]
  );

  const resetLibrary = useCallback(async () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.removeAttribute('src');
    }
    runtimeAudioRef.current.clear();
    runtimeByFingerprintRef.current.clear();
    runtimeLyricRef.current.clear();
    coverUrlMapRef.current.forEach((url) => URL.revokeObjectURL(url));
    coverUrlMapRef.current.clear();
    setAudioSourceVersion((v) => v + 1);
    setCoverVersion((v) => v + 1);
    setLibrary(null);
    setSavedDirHandles({});
    setQueueTrackIds([]);
    setShuffledIds([]);
    setCurrentTrackId(null);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setParsedLyrics(null);
    setPlaybackError(null);
    await clearSavedLibrary();
    showToast('已清空本地媒体库索引');
  }, [showToast]);

  return {
    library,
    folderTree,
    trackMap,
    isHydrating,
    theme,
    setTheme,
    colorTheme,
    setColorTheme,
    // Scanning & import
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
    // Reconnect & incremental refresh
    savedDirHandle,
    savedDirHandles,
    playableCount,
    isTrackPlayable,
    restoreSavedDirectoryAccess,
    relinkWithDirectoryPicker,
    refreshMountedFolders,
    // Playback
    queueTrackIds,
    activeOrderedQueue,
    queueSourceLabel,
    currentTrackId,
    currentTrack,
    playMode,
    soundEffect,
    changeSoundEffect,
    customEq,
    updateCustomEq,
    showSpectrum,
    toggleSpectrum,
    getFrequencyData,
    sleepTimerMode,
    sleepTimerRemainingSec,
    selectSleepTimer,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    playbackError,
    getTrackCoverUrl,
    playContextTracks,
    playSingleTrackAppend,
    playNextTracks,
    enqueueTracks,
    enqueueFolders,
    reorderQueue,
    removeFromQueue,
    removeManyFromQueue,
    removeFoldersFromQueue,
    clearQueue,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    cyclePlayMode,
    updateVolume,
    toggleMute,
    loadAndPlayTrack,
    showToast,
    // Lyrics
    parsedLyrics,
    attachLyricFile,
    adjustTrackLyricOffset,
    showBilingualLyrics,
    toggleBilingualLyrics,
    // Playlists
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    removeManyFromPlaylist,
    // Library management (folder & track deletion)
    deleteFolders,
    deleteTracksFromLibrary,
    // Sync & reset
    exportLibraryFile,
    importLibraryIndexFile,
    resetLibrary,
    // Toast
    toast,
  };
}
