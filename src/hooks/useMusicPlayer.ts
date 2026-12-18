import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  CustomEqSettings,
  FolderNode,
  LibraryIndex,
  PlayMode,
  RuntimeAudioSource,
  SleepTimerMode,
  SoundEffectId,
  TrackMeta,
} from '../types/music';
import {AudioEffectsEngine, DEFAULT_CUSTOM_EQ, getSoundEffectPreset} from '../utils/audioEffects';
import {
  applyColorThemeToDocument,
  ColorThemeId,
  readStoredColorTheme,
} from '../utils/colorThemes';
import {buildFolderTreeFromTracks, scanDirectoryHandle} from '../utils/directoryScanner';
import {
  fisherYatesShuffle,
  queryDirectoryReadPermission,
  registerScannedHandlesIntoMaps,
  resolveAudioSourceFromMaps,
} from '../utils/libraryHelpers';
import {
  loadDirectoryHandlesMap,
  loadPreferences,
  loadSavedLibrary,
  saveLibraryToLocal,
  savePreferences,
} from '../utils/localStore';
import {
  convertNativeFileSrc,
  isTauriDesktop,
  isTauriIOS,
  isTauriRuntime,
  publishDesktopLyricsClock,
  publishDesktopLyricsState,
} from '../utils/tauriBridge';
import {useLibraryImport} from './useLibraryImport';
import {useLyricsEngine} from './useLyricsEngine';
import {usePlaybackQueue} from './usePlaybackQueue';
import {playbackTimeStore} from './usePlaybackTime';
import {usePlaylistActions} from './usePlaylistActions';
import {useToast} from './useToast';

export type {ToastMessage} from './useToast';

export function useMusicPlayer() {
  const [library, setLibrary] = useState<LibraryIndex | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const isHydratingRef = useRef(true);
  isHydratingRef.current = isHydrating;

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [colorTheme, setColorTheme] = useState<ColorThemeId>(() => readStoredColorTheme());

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
  const pendingPersistRef = useRef(false);

  const bumpAudioSourceVersion = useCallback(() => {
    setAudioSourceVersion((v) => v + 1);
  }, []);
  const bumpCoverVersion = useCallback(() => {
    setCoverVersion((v) => v + 1);
  }, []);

  const savedDirHandle = useMemo(() => {
    const values = Object.values(savedDirHandles);
    return values.length > 0 ? values[0] : null;
  }, [savedDirHandles]);

  // Playback core state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const effectsEngineRef = useRef<AudioEffectsEngine | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const playRequestIdRef = useRef(0);
  const pendingResumeCleanupRef = useRef<(() => void) | null>(null);

  const [currentTrackId, setCurrentTrackId] = useState<string | null>(null);
  const currentTrackIdRef = useRef<string | null>(null);
  currentTrackIdRef.current = currentTrackId;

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
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  const [duration, setDuration] = useState(0);
  const durationRef = useRef(0);
  durationRef.current = duration;

  const [volume, setVolume] = useState(0.85);
  const volumeRef = useRef(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);

  // Toast feedback
  const {toast, showToast} = useToast();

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
  const currentTrackRef = useRef<TrackMeta | null>(null);
  currentTrackRef.current = currentTrack;

  const resolveAudioSource = useCallback((track: TrackMeta): RuntimeAudioSource | undefined => {
    return resolveAudioSourceFromMaps(
      track,
      runtimeAudioRef.current,
      runtimeByFingerprintRef.current
    );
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

  // Persist library updates helper (direct commits write immediately; functional updates flush via pendingPersistRef)
  const commitLibrary = useCallback((next: LibraryIndex) => {
    pendingPersistRef.current = false;
    setLibrary(next);
    void saveLibraryToLocal(next);
  }, []);

  useEffect(() => {
    if (isHydrating || !library || !pendingPersistRef.current) return;
    pendingPersistRef.current = false;
    void saveLibraryToLocal(library);
  }, [library, isHydrating]);

  // Domain sub-hook: Lyrics loading, manual .lrc attach & per-track timing offset
  const {parsedLyrics, setParsedLyrics, attachLyricFile, adjustTrackLyricOffset} =
    useLyricsEngine({
      library,
      currentTrack,
      currentTrackId,
      audioSourceVersion,
      runtimeLyricRef,
      commitLibrary,
      showToast,
    });

  // Lightweight native Tauri clock sync (avoids re-serializing full lyric arrays on every timeupdate)
  const syncDesktopClock = useCallback((time: number, playing: boolean) => {
    if (!isTauriDesktop()) return;
    const dur =
      durationRef.current > 0 ? durationRef.current : currentTrackRef.current?.duration || 0;
    publishDesktopLyricsClock({
      trackId: currentTrackRef.current?.id ?? '',
      currentTime: time,
      duration: dur,
      isPlaying: playing,
      updatedAt: Date.now(),
    });
  }, []);

  // Unified playback stop helper (revokes active blob URL and invalidates in-flight loads)
  const stopCurrentPlayback = useCallback(
    (clearLyrics = true) => {
      playRequestIdRef.current += 1;
      if (pendingResumeCleanupRef.current) {
        pendingResumeCleanupRef.current();
        pendingResumeCleanupRef.current = null;
      }
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.removeAttribute('src');
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      isPlayingRef.current = false;
      setIsPlaying(false);
      setCurrentTrackId(null);
      playbackTimeStore.setTime(0);
      durationRef.current = 0;
      setDuration(0);
      if (clearLyrics) {
        setParsedLyrics(null);
      }
      syncDesktopClock(0, false);
    },
    [setParsedLyrics, syncDesktopClock]
  );

  // Audio playback core (serialized by playRequestIdRef to prevent fast-skip async race conditions)
  const loadAndPlayTrack = useCallback(
    async (trackId: string, autoPlay = true) => {
      const track = trackMap.get(trackId);
      if (!track) return;

      const requestId = ++playRequestIdRef.current;
      if (pendingResumeCleanupRef.current) {
        pendingResumeCleanupRef.current();
        pendingResumeCleanupRef.current = null;
      }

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
        let url: string;
        let isBlobUrl = false;
        if (source.kind === 'native-path') {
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
          if (requestId !== playRequestIdRef.current) return;
          url = URL.createObjectURL(blob);
          isBlobUrl = true;
        }

        if (requestId !== playRequestIdRef.current) {
          if (isBlobUrl) URL.revokeObjectURL(url);
          return;
        }

        if (activeObjectUrlRef.current) {
          URL.revokeObjectURL(activeObjectUrlRef.current);
          activeObjectUrlRef.current = null;
        }
        if (isBlobUrl) {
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
            if (requestId !== playRequestIdRef.current) return;
            if (Number.isFinite(audioEl.duration) && resume.position < audioEl.duration - 1.5) {
              audioEl.currentTime = resume.position;
              playbackTimeStore.setTime(resume.position);
            }
          };
          if (audioEl.readyState >= 1) {
            applyResume();
          } else {
            audioEl.addEventListener('loadedmetadata', applyResume, {once: true});
            pendingResumeCleanupRef.current = () => {
              audioEl.removeEventListener('loadedmetadata', applyResume);
            };
          }
        } else {
          pendingResumeRef.current = null;
          lastSavedPosRef.current = 0;
          playbackTimeStore.setTime(0);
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
          if (requestId !== playRequestIdRef.current) return;
          isPlayingRef.current = true;
          setIsPlaying(true);
        } else {
          isPlayingRef.current = false;
          setIsPlaying(false);
        }
      } catch (err) {
        if (requestId !== playRequestIdRef.current) return;
        if ((err as DOMException)?.name === 'AbortError') return;
        isPlayingRef.current = false;
        setIsPlaying(false);
        setPlaybackError(`无法解码或播放 ${track.fileName}（格式：${track.format}）`);
        showToast(`播放失败：${track.title}`, 'warning');
      }
    },
    [trackMap, resolveAudioSource, showToast, syncAudioVolume]
  );

  // Domain sub-hook: Playback queue management
  const queue = usePlaybackQueue({
    folderTree,
    trackMap,
    playMode,
    setPlayMode,
    currentTrackId,
    loadAndPlayTrack,
    stopCurrentPlayback,
    showToast,
  });

  // Domain sub-hook: Playlist CRUD
  const playlistActions = usePlaylistActions({
    library,
    commitLibrary,
    showToast,
  });

  // Domain sub-hook: Directory scanning, multi-folder merge, relink, refresh, export/import & deletion
  const libraryImport = useLibraryImport({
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
    pruneQueueTrackIds: queue.pruneQueueTrackIds,
    retainQueueTrackIds: queue.retainQueueTrackIds,
    remapQueueTrackIds: queue.remapQueueTrackIds,
    resetQueueState: queue.resetQueueState,
    showToast,
  });

  const {setQueueTrackIds, setShuffledIds} = queue;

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
          const allTrackIds = savedLib.tracks.map((t) => t.id);
          setCurrentTrackId(prefs.lastTrackId);
          setQueueTrackIds(allTrackIds);
          if (prefs.playMode === 'shuffle') {
            setShuffledIds(fisherYatesShuffle(allTrackIds, prefs.lastTrackId));
          }
          if (prefs.lastTrackPosition > 1) {
            pendingResumeRef.current = {
              trackId: prefs.lastTrackId,
              position: prefs.lastTrackPosition,
            };
            lastSavedPosRef.current = prefs.lastTrackPosition;
            playbackTimeStore.setTime(prefs.lastTrackPosition);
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
              const state = await queryDirectoryReadPermission(dirHandle);
              if (state === 'granted') {
                const scanned = await scanDirectoryHandle(dirHandle);
                registerScannedHandlesIntoMaps(scanned, rootKey, audioMap, fpMap, lyricMap);
                restoredAny = true;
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
  }, [setQueueTrackIds, setShuffledIds, syncAudioVolume]);

  // Snapshot latest preferences so audio timeupdate/pause can persist position without duplicate effects
  const latestPrefsRef = useRef({
    theme,
    colorTheme,
    playMode,
    volume,
    lastTrackId: currentTrackId,
    soundEffect,
    customEq,
    showSpectrum,
    showBilingualLyrics,
  });
  latestPrefsRef.current = {
    theme,
    colorTheme,
    playMode,
    volume,
    lastTrackId: currentTrackId,
    soundEffect,
    customEq,
    showSpectrum,
    showBilingualLyrics,
  };

  // Single consolidated preference persistence effect
  useEffect(() => {
    if (isHydrating) return;
    void savePreferences({
      ...latestPrefsRef.current,
      lastTrackPosition: lastSavedPosRef.current,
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
          isPlayingRef.current = false;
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

  // Sound effects, EQ, spectrum & sleep timer actions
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

  // Playback transport controls
  const togglePlayPause = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;

    if (!currentTrackId) {
      if (library && library.tracks.length > 0) {
        queue.playContextTracks(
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
        isPlayingRef.current = true;
        setIsPlaying(true);
      } catch {
        await loadAndPlayTrack(currentTrackId, true);
      }
    } else {
      audioEl.pause();
      isPlayingRef.current = false;
      setIsPlaying(false);
    }
  }, [currentTrackId, library, queue.playContextTracks, loadAndPlayTrack]);

  const {activeOrderedQueue} = queue;

  const playNext = useCallback(
    (fromAutoEnd = false) => {
      const audioEl = audioElRef.current;
      if (fromAutoEnd && sleepTimerModeRef.current === 'end-of-track') {
        if (audioEl) audioEl.pause();
        isPlayingRef.current = false;
        setIsPlaying(false);
        setSleepTimerMode('off');
        sleepTimerModeRef.current = 'off';
        showToast('本曲已播完，睡眠定时已自动暂停播放');
        return;
      }

      if (fromAutoEnd && playMode === 'repeat-one' && audioEl && currentTrackId) {
        audioEl.currentTime = 0;
        playbackTimeStore.setTime(0);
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
      playbackTimeStore.setTime(0);
      syncDesktopClock(0, !audioEl.paused);
      return;
    }
    if (activeOrderedQueue.length === 0) return;
    const idx = currentTrackId ? activeOrderedQueue.indexOf(currentTrackId) : 0;
    const prevIdx = (idx - 1 + activeOrderedQueue.length) % activeOrderedQueue.length;
    const prevId = activeOrderedQueue[prevIdx];
    if (prevId) {
      void loadAndPlayTrack(prevId, true);
    }
  }, [activeOrderedQueue, currentTrackId, loadAndPlayTrack, syncDesktopClock]);

  const seekTo = useCallback(
    (seconds: number) => {
      const audioEl = audioElRef.current;
      if (!audioEl || !Number.isFinite(seconds)) return;
      const clamped = Math.max(0, Math.min(seconds, audioEl.duration || duration || 0));
      audioEl.currentTime = clamped;
      playbackTimeStore.setTime(clamped);
      syncDesktopClock(clamped, !audioEl.paused);
    },
    [duration, syncDesktopClock]
  );

  const getCurrentTime = useCallback(() => playbackTimeStore.getTime(), []);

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

  // Create & dispose HTMLAudioElement and Web Audio effects engine once
  useEffect(() => {
    const el = new Audio();
    el.preload = 'metadata';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    audioElRef.current = el;
    const engine = new AudioEffectsEngine();
    effectsEngineRef.current = engine;

    return () => {
      playRequestIdRef.current += 1;
      if (pendingResumeCleanupRef.current) {
        pendingResumeCleanupRef.current();
        pendingResumeCleanupRef.current = null;
      }
      el.pause();
      engine.dispose();
      effectsEngineRef.current = null;
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
    };
  }, []);

  // Stable action refs so <audio> and MediaSession listeners never tear down on queue/track edits
  const playNextRef = useRef(playNext);
  playNextRef.current = playNext;
  const playPrevRef = useRef(playPrev);
  playPrevRef.current = playPrev;
  const togglePlayPauseRef = useRef(togglePlayPause);
  togglePlayPauseRef.current = togglePlayPause;
  const seekToRef = useRef(seekTo);
  seekToRef.current = seekTo;

  // Bind audio element playback events ONCE (high-frequency timeupdate goes directly to playbackTimeStore)
  useEffect(() => {
    const el = audioElRef.current;
    if (!el) return;

    const onTimeUpdate = () => {
      const t = el.currentTime || 0;
      playbackTimeStore.setTime(t);
      syncDesktopClock(t, !el.paused);
      if (
        !isHydratingRef.current &&
        currentTrackIdRef.current &&
        Math.abs(t - lastSavedPosRef.current) >= 3
      ) {
        lastSavedPosRef.current = t;
        void savePreferences({
          ...latestPrefsRef.current,
          lastTrackPosition: t,
        });
      }
    };

    const onLoadedMeta = () => {
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      durationRef.current = d;
      setDuration(d);
      const activeId = currentTrackIdRef.current;
      if (d > 0 && activeId) {
        setLibrary((prev) => {
          if (!prev) return prev;
          const target = prev.tracks.find((t) => t.id === activeId);
          if (!target || Math.abs(target.duration - d) < 0.5) return prev;
          pendingPersistRef.current = true;
          return {
            ...prev,
            tracks: prev.tracks.map((t) => (t.id === activeId ? {...t, duration: d} : t)),
          };
        });
      }
    };

    const onPlay = () => {
      isPlayingRef.current = true;
      setIsPlaying(true);
      syncDesktopClock(el.currentTime || 0, true);
    };

    const onPause = () => {
      isPlayingRef.current = false;
      setIsPlaying(false);
      const t = el.currentTime || 0;
      syncDesktopClock(t, false);
      if (!isHydratingRef.current && currentTrackIdRef.current) {
        lastSavedPosRef.current = t;
        void savePreferences({
          ...latestPrefsRef.current,
          lastTrackPosition: t,
        });
      }
    };

    const onEnded = () => playNextRef.current(true);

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
  }, [syncDesktopClock]);

  // Register Media Session action handlers ONCE (delegating to live refs)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler('play', () => void togglePlayPauseRef.current());
      navigator.mediaSession.setActionHandler('pause', () => void togglePlayPauseRef.current());
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrevRef.current());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNextRef.current(false));
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seekToRef.current(details.seekTime);
      });
    } catch {
      // Some browsers restrict partial handlers
    }
  }, []);

  // Update Media Session metadata only when currentTrack or its cover changes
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
    } catch {
      // Some browsers restrict MediaMetadata construction
    }
  }, [currentTrack, getTrackCoverUrl]);

  // Publish full lyrics metadata/lines to the separate native Tauri desktop-lyrics window ONLY when track/lyrics/display change
  useEffect(() => {
    if (!isTauriDesktop()) return;
    publishDesktopLyricsState({
      trackId: currentTrack?.id ?? '',
      trackTitle: currentTrack?.title ?? '',
      artist: currentTrack?.artist ?? '',
      lines: parsedLyrics?.lines ?? [],
      isSynced: Boolean(parsedLyrics?.isSynced),
      currentTime: playbackTimeStore.getTime(),
      duration: duration > 0 ? duration : currentTrack?.duration || 0,
      isPlaying: isPlayingRef.current,
      lyricOffsetSec: currentTrack?.lyricOffsetSec ?? 0,
      showBilingual: showBilingualLyrics,
      updatedAt: Date.now(),
    });
  }, [currentTrack, parsedLyrics, duration, showBilingualLyrics]);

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
    isScanning: libraryImport.isScanning,
    scanProgress: libraryImport.scanProgress,
    pendingScan: libraryImport.pendingScan,
    pendingDuplicateReport: libraryImport.pendingDuplicateReport,
    isEnrichingTags: libraryImport.isEnrichingTags,
    startDirectoryPickerImport: libraryImport.startDirectoryPickerImport,
    startFileListImport: libraryImport.startFileListImport,
    startIosNativeLibraryScan: libraryImport.startIosNativeLibraryScan,
    startDemoImport: libraryImport.startDemoImport,
    confirmPendingImport: libraryImport.confirmPendingImport,
    relinkFromPendingScan: libraryImport.relinkFromPendingScan,
    cancelPendingImport: libraryImport.cancelPendingImport,
    // Reconnect & incremental refresh
    savedDirHandle,
    savedDirHandles,
    playableCount,
    isTrackPlayable,
    restoreSavedDirectoryAccess: libraryImport.restoreSavedDirectoryAccess,
    relinkWithDirectoryPicker: libraryImport.relinkWithDirectoryPicker,
    refreshMountedFolders: libraryImport.refreshMountedFolders,
    // Playback
    queueTrackIds: queue.queueTrackIds,
    activeOrderedQueue: queue.activeOrderedQueue,
    queueSourceLabel: queue.queueSourceLabel,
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
    getCurrentTime,
    duration,
    volume,
    isMuted,
    playbackError,
    getTrackCoverUrl,
    playContextTracks: queue.playContextTracks,
    playSingleTrackAppend: queue.playSingleTrackAppend,
    playNextTracks: queue.playNextTracks,
    enqueueTracks: queue.enqueueTracks,
    enqueueFolders: queue.enqueueFolders,
    reorderQueue: queue.reorderQueue,
    removeFromQueue: queue.removeFromQueue,
    removeManyFromQueue: queue.removeManyFromQueue,
    removeFoldersFromQueue: queue.removeFoldersFromQueue,
    clearQueue: queue.clearQueue,
    togglePlayPause,
    playNext,
    playPrev,
    seekTo,
    cyclePlayMode: queue.cyclePlayMode,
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
    createPlaylist: playlistActions.createPlaylist,
    renamePlaylist: playlistActions.renamePlaylist,
    deletePlaylist: playlistActions.deletePlaylist,
    addTracksToPlaylist: playlistActions.addTracksToPlaylist,
    removeTrackFromPlaylist: playlistActions.removeTrackFromPlaylist,
    removeManyFromPlaylist: playlistActions.removeManyFromPlaylist,
    // Library management (folder & track deletion)
    deleteFolders: libraryImport.deleteFolders,
    deleteTracksFromLibrary: libraryImport.deleteTracksFromLibrary,
    // Sync & reset
    exportLibraryFile: libraryImport.exportLibraryFile,
    importLibraryIndexFile: libraryImport.importLibraryIndexFile,
    resetLibrary: libraryImport.resetLibrary,
    // Toast
    toast,
  };
}
