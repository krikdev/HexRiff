import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AudioLines,
  Captions,
  ChevronDown,
  FileText,
  ListMusic,
  Lock,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Subtitles,
  Unlock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useDesktopLyrics} from '../hooks/useDesktopLyrics';
import {
  CustomEqSettings,
  ParsedLyrics,
  PlayMode,
  SleepTimerMode,
  SoundEffectId,
  TrackMeta,
} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {findActiveLyricIndex} from '../utils/lrcParser';
import {
  closeNativeDesktopLyrics,
  isTauriDesktop,
  isTauriIOS,
  publishNativeLyricsLocked,
  setNativeLyricsClickThrough,
  subscribeNativeLyricsClosed,
  subscribeNativeLyricsLocked,
  toggleNativeDesktopLyrics,
} from '../utils/tauriBridge';
import {AudioSpectrum} from './AudioSpectrum';
import {BottomLyricMarquee} from './BottomLyricMarquee';
import {CoverArt} from './CoverArt';
import {FloatingLyricsOverlay} from './FloatingLyricsOverlay';
import {LyricsPanel} from './LyricsPanel';
import {QueuePanel} from './QueuePanel';
import {SleepTimerControl} from './SleepTimerControl';
import {SoundEffectSelector} from './SoundEffectSelector';

interface PlayerBarProps {
  currentTrack: TrackMeta | null;
  coverUrl: string | null;
  ambientRgb: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  playMode: PlayMode;
  soundEffect: SoundEffectId;
  onChangeSoundEffect: (id: SoundEffectId) => void;
  customEq: CustomEqSettings;
  onChangeCustomEq: (next: CustomEqSettings) => void;
  showSpectrum: boolean;
  onToggleSpectrum: () => void;
  getFrequencyData: (target: Uint8Array<ArrayBuffer>) => boolean;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  onSelectSleepTimer: (mode: SleepTimerMode) => void;
  showBilingualLyrics: boolean;
  onToggleBilingualLyrics: () => void;
  onAdjustLyricOffset: (trackId: string, deltaOrReset: number | 'reset') => void;
  volume: number;
  isMuted: boolean;
  parsedLyrics: ParsedLyrics | null;
  activeOrderedQueue: string[];
  trackMap: Map<string, TrackMeta>;
  queueSourceLabel: string;
  desktopSideTab: 'lyrics' | 'queue' | null;
  onToggleDesktopSideTab: (tab: 'lyrics' | 'queue') => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onCyclePlayMode: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onAttachLrc: (trackId: string, file: File) => void;
  onSelectQueueTrack: (trackId: string) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onRemoveQueueTrack: (trackId: string) => void;
  onRemoveManyQueueTracks: (trackIds: string[]) => void;
  onClearQueue: () => void;
  onAddCurrentToPlaylist: (trackId: string) => void;
  onAddTracksToPlaylist: (trackIds: string[]) => void;
  onNotify: (msg: string, tone?: 'neutral' | 'success' | 'warning') => void;
}

function PlayModeIcon({mode, className = 'w-4 h-4'}: {mode: PlayMode; className?: string}) {
  if (mode === 'shuffle') return <Shuffle className={className} />;
  if (mode === 'repeat-one') return <Repeat1 className={className} />;
  return <Repeat className={className} />;
}

function playModeLabel(mode: PlayMode): string {
  if (mode === 'shuffle') return '随机播放';
  if (mode === 'repeat-one') return '单曲循环';
  return '列表循环';
}

export const PlayerBar: React.FC<PlayerBarProps> = ({
  currentTrack,
  coverUrl,
  ambientRgb,
  isPlaying,
  currentTime,
  duration,
  playMode,
  soundEffect,
  onChangeSoundEffect,
  customEq,
  onChangeCustomEq,
  showSpectrum,
  onToggleSpectrum,
  getFrequencyData,
  sleepTimerMode,
  sleepTimerRemainingSec,
  onSelectSleepTimer,
  showBilingualLyrics,
  onToggleBilingualLyrics,
  onAdjustLyricOffset,
  volume,
  isMuted,
  parsedLyrics,
  activeOrderedQueue,
  trackMap,
  queueSourceLabel,
  desktopSideTab,
  onToggleDesktopSideTab,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onCyclePlayMode,
  onVolumeChange,
  onToggleMute,
  onAttachLrc,
  onSelectQueueTrack,
  onReorderQueue,
  onRemoveQueueTrack,
  onRemoveManyQueueTracks,
  onClearQueue,
  onAddCurrentToPlaylist,
  onAddTracksToPlaylist,
  onNotify,
}) => {
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<'cover' | 'lyrics' | 'queue'>('cover');
  const [showBottomBarLyric, setShowBottomBarLyric] = useState(true);
  const [showFloatingLyrics, setShowFloatingLyrics] = useState(false);
  const [nativeLyricsOpen, setNativeLyricsOpen] = useState(false);
  const [nativeLyricsLocked, setNativeLyricsLocked] = useState(false);

  const safeDuration = duration > 0 ? duration : currentTrack?.duration || 0;
  const progressPercent = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const lyricOffsetSec = currentTrack?.lyricOffsetSec ?? 0;

  // Compute current active lyric index & primary line for mobile mini bar
  const activeLyricIndex = useMemo(() => {
    if (!parsedLyrics || parsedLyrics.lines.length === 0) return -1;
    if (!parsedLyrics.isSynced) return 0;
    const idx = findActiveLyricIndex(parsedLyrics.lines, currentTime + lyricOffsetSec + 0.25);
    return idx < 0 ? 0 : idx;
  }, [parsedLyrics, currentTime, lyricOffsetSec]);

  const livePrimaryLine = useMemo(() => {
    if (!parsedLyrics || parsedLyrics.lines.length === 0 || activeLyricIndex < 0) return '';
    return parsedLyrics.lines[activeLyricIndex]?.texts[0] || '';
  }, [parsedLyrics, activeLyricIndex]);

  // Optional Cross-App Always-on-Top PiP Lyrics (web fallback when not in Tauri)
  const {isPipLyricsOpen, togglePipLyrics, closePipLyrics} = useDesktopLyrics({
    trackTitle: currentTrack?.title || '',
    lines: parsedLyrics?.lines ?? [],
    isSynced: Boolean(parsedLyrics?.isSynced),
    currentTime: Math.max(0, currentTime + lyricOffsetSec),
    duration: safeDuration,
    isPlaying,
    onNotify,
  });

  // Sync when user closes or locks the macOS native floating lyrics window
  useEffect(() => {
    if (!isTauriDesktop()) return;
    const unsubClosed = subscribeNativeLyricsClosed(() => {
      setNativeLyricsOpen(false);
      setNativeLyricsLocked(false);
    });
    const unsubLocked = subscribeNativeLyricsLocked((locked) => {
      setNativeLyricsLocked(locked);
      if (locked) {
        onNotify('悬浮歌词已锁定穿透，可在底栏点击「解锁」恢复拖动');
      }
    });
    return () => {
      unsubClosed();
      unsubLocked();
    };
  }, [onNotify]);

  const isCrossAppOpen = isTauriDesktop() ? nativeLyricsOpen : isPipLyricsOpen;

  const closeCrossAppLyrics = useCallback(async () => {
    if (isTauriDesktop()) {
      setNativeLyricsOpen(false);
      setNativeLyricsLocked(false);
      publishNativeLyricsLocked(false);
      await closeNativeDesktopLyrics();
    } else if (isPipLyricsOpen) {
      await closePipLyrics();
    }
  }, [isPipLyricsOpen, closePipLyrics]);

  const handleToggleNativeLyricsLock = async () => {
    if (!isTauriDesktop() || !nativeLyricsOpen) return;
    const nextLocked = !nativeLyricsLocked;
    setNativeLyricsLocked(nextLocked);
    publishNativeLyricsLocked(nextLocked);
    await setNativeLyricsClickThrough(nextLocked);
    onNotify(
      nextLocked
        ? '悬浮歌词已锁定并开启鼠标穿透，点击底栏「解锁」可恢复拖动'
        : '悬浮歌词已解锁，现在可自由拖动位置',
      nextLocked ? 'neutral' : 'success'
    );
  };

  // Strict 3-way mutual exclusion across: 底栏词, 桌面词, 跨应用置顶歌词窗
  const handleToggleBottomBarLyric = () => {
    const currentlyActive = showBottomBarLyric && !showFloatingLyrics && !isCrossAppOpen;
    if (currentlyActive) {
      setShowBottomBarLyric(false);
      return;
    }
    setShowFloatingLyrics(false);
    void closeCrossAppLyrics();
    setShowBottomBarLyric(true);
  };

  const handleToggleFloatingLyrics = () => {
    const currentlyActive = showFloatingLyrics && !isCrossAppOpen;
    if (currentlyActive) {
      setShowFloatingLyrics(false);
      return;
    }
    setShowBottomBarLyric(false);
    void closeCrossAppLyrics();
    setShowFloatingLyrics(true);
  };

  const handleCrossAppLyrics = async () => {
    if (isCrossAppOpen) {
      await closeCrossAppLyrics();
      if (isTauriDesktop()) {
        onNotify('已关闭原生桌面歌词');
      }
      return;
    }
    // Turn off the other two lyric displays before opening cross-app lyrics
    setShowBottomBarLyric(false);
    setShowFloatingLyrics(false);
    if (isTauriDesktop()) {
      setNativeLyricsLocked(false);
      publishNativeLyricsLocked(false);
      const opened = await toggleNativeDesktopLyrics();
      if (opened !== null) {
        setNativeLyricsOpen(opened);
        onNotify(opened ? '已开启 macOS 原生透明桌面歌词' : '已关闭原生桌面歌词');
        return;
      }
    }
    togglePipLyrics();
  };

  const showDesktopDockedLyrics = showFloatingLyrics && !isCrossAppOpen && Boolean(currentTrack);
  const showBottomMarquee =
    showBottomBarLyric && !showDesktopDockedLyrics && !isCrossAppOpen && Boolean(currentTrack);

  return (
    <>
      {/* DESKTOP BOTTOM PLAYER AREA (>= lg) */}
      <footer className="hidden lg:flex flex-col border-t border-black/[0.08] dark:border-white/[0.08] bg-white/95 dark:bg-[#101218]/95 backdrop-blur-md shrink-0 z-30">
        {/* Docked Transparent Borderless 3-Row Upward-Scrolling Lyrics */}
        {showDesktopDockedLyrics && (
          <FloatingLyricsOverlay
            visible
            trackTitle={currentTrack!.title}
            parsedLyrics={parsedLyrics}
            currentTime={currentTime}
            duration={safeDuration}
            isPlaying={isPlaying}
            lyricOffsetSec={lyricOffsetSec}
            showBilingualLyrics={showBilingualLyrics}
            onSeek={onSeek}
          />
        )}

        {/* Uniform-Speed Right-to-Left Sliding Bottom Lyric Strip */}
        {showBottomMarquee && (
          <BottomLyricMarquee
            trackTitle={currentTrack!.title}
            parsedLyrics={parsedLyrics}
            currentTime={currentTime}
            duration={safeDuration}
            isPlaying={isPlaying}
            lyricOffsetSec={lyricOffsetSec}
            showBilingualLyrics={showBilingualLyrics}
            onSeek={onSeek}
            onOpenFullLyrics={() => onToggleDesktopSideTab('lyrics')}
          />
        )}

        {/* Main 82px Transport Bar */}
        <div className="flex items-center justify-between gap-4 xl:gap-6 h-[82px] px-5 xl:px-6">
          {/* Left: Track info + Minimalist Real-time Audio Spectrum */}
          <div className="flex items-center gap-3 w-[250px] xl:w-[310px] min-w-0">
            <CoverArt
              src={coverUrl}
              alt={currentTrack?.title || '未播放'}
              sizeClass="w-12 h-12"
              roundedClass="rounded-lg"
              spinning={isPlaying && !coverUrl}
            />
            {currentTrack ? (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-[#111318] dark:text-white truncate">
                    {currentTrack.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => onAddCurrentToPlaylist(currentTrack.id)}
                    title="将当前歌曲加入歌单"
                    aria-label="将当前歌曲加入歌单"
                    className="p-1 rounded text-neutral-400 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate flex-1 min-w-0">
                    {currentTrack.artist}
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-mono-num">{currentTrack.format}</span>
                  </p>
                  {showSpectrum && (
                    <AudioSpectrum
                      isPlaying={isPlaying}
                      enabled={showSpectrum}
                      getFrequencyData={getFrequencyData}
                      variant="bar"
                      className="w-14 h-3.5 shrink-0"
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <p className="text-sm font-medium text-neutral-500 dark:text-neutral-400">
                  等待播放
                </p>
                <p className="text-xs text-neutral-400 dark:text-neutral-500">
                  双击单曲或点击播放目录
                </p>
              </div>
            )}
          </div>

          {/* Center: Controls + Progress Scrubber */}
          <div className="flex-1 max-w-xl flex flex-col items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={onCyclePlayMode}
                title={`播放模式：${playModeLabel(playMode)}（点击切换）`}
                aria-label={`播放模式：${playModeLabel(playMode)}`}
                className={`h-8 px-2 rounded-md inline-flex items-center gap-1.5 text-xs transition-colors ${
                  playMode !== 'repeat-all'
                    ? 'text-[#D94A2B] dark:text-[#E85D3F] bg-[#D94A2B]/8 dark:bg-[#E85D3F]/12'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <PlayModeIcon mode={playMode} className="w-3.5 h-3.5" />
                <span className="whitespace-nowrap hidden xl:inline">{playModeLabel(playMode)}</span>
              </button>

              <button
                type="button"
                onClick={onPrev}
                title="上一曲 (⌘/Ctrl + ←)"
                aria-label="上一曲"
                className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors"
              >
                <SkipBack className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? '暂停 (Space)' : '播放 (Space)'}
                aria-label={isPlaying ? '暂停' : '播放'}
                className="w-10 h-10 rounded-full bg-[#D94A2B] dark:bg-[#E85D3F] text-white flex items-center justify-center hover:opacity-90 active:scale-95 transition-all shadow-sm"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                title="下一曲 (⌘/Ctrl + →)"
                aria-label="下一曲"
                className="w-9 h-9 rounded-full flex items-center justify-center text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors"
              >
                <SkipForward className="w-4 h-4 fill-current" />
              </button>

              <SleepTimerControl
                mode={sleepTimerMode}
                remainingSec={sleepTimerRemainingSec}
                onSelectMode={onSelectSleepTimer}
                variant="desktop"
              />
            </div>

            <div className="w-full flex items-center gap-2.5">
              <span className="text-[11px] font-mono-num text-neutral-500 dark:text-neutral-400 w-10 text-right shrink-0">
                {formatDuration(currentTime)}
              </span>
              <div className="relative flex-1 h-4 flex items-center">
                <div className="w-full h-1 rounded-full bg-black/10 dark:bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-[#D94A2B] dark:bg-[#E85D3F]"
                    style={{width: `${progressPercent}%`}}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDuration || 1}
                  step={0.1}
                  value={Math.min(currentTime, safeDuration || 1)}
                  disabled={!currentTrack}
                  onChange={(e) => onSeek(parseFloat(e.target.value))}
                  aria-label="播放进度"
                  className="audio-slider absolute inset-0 w-full h-full opacity-100"
                />
              </div>
              <span className="text-[11px] font-mono-num text-neutral-500 dark:text-neutral-400 w-10 shrink-0">
                {formatDuration(safeDuration)}
              </span>
            </div>
          </div>

          {/* Right: Sound Effects, Spectrum toggle, Lyrics controls, Queue, Volume */}
          <div className="flex items-center justify-end gap-1 shrink-0">
            <SoundEffectSelector
              value={soundEffect}
              onChange={onChangeSoundEffect}
              customEq={customEq}
              onChangeCustomEq={onChangeCustomEq}
              variant="desktop"
            />

            <button
              type="button"
              onClick={onToggleSpectrum}
              title={showSpectrum ? '隐藏实时频谱律动' : '显示实时频谱律动'}
              aria-label="切换频谱律动"
              className={`h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
                showSpectrum
                  ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
                  : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              <AudioLines className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleToggleBottomBarLyric}
              title={showBottomMarquee ? '隐藏底栏滚动歌词' : '在底部播放区展示匀速滚动歌词（自动关闭其他桌面歌词）'}
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                showBottomBarLyric && !showFloatingLyrics && !isCrossAppOpen
                  ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              <Captions className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">底栏词</span>
            </button>

            <button
              type="button"
              onClick={handleToggleFloatingLyrics}
              title={
                showFloatingLyrics && !isCrossAppOpen
                  ? '关闭应用内多行悬浮歌词'
                  : '在播放栏上方展开三行无边框上下滚动歌词（自动关闭其他桌面歌词）'
              }
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                showFloatingLyrics && !isCrossAppOpen
                  ? 'bg-[#D94A2B] dark:bg-[#E85D3F] text-white'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              <Subtitles className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">桌面词</span>
            </button>

            {!isTauriIOS() && (
              <button
                type="button"
                onClick={() => void handleCrossAppLyrics()}
                title={
                  isTauriDesktop()
                    ? '开启 / 关闭 macOS 原生透明无边框桌面歌词（自动关闭其他桌面歌词）'
                    : '跨应用置顶小窗（自动关闭其他桌面歌词）'
                }
                aria-label="跨应用置顶歌词窗"
                className={`h-8 w-8 rounded-lg inline-flex items-center justify-center transition-colors shrink-0 ${
                  isCrossAppOpen
                    ? 'bg-[#D94A2B] dark:bg-[#E85D3F] text-white'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                }`}
              >
                <PictureInPicture2 className="w-3.5 h-3.5" />
              </button>
            )}

            {isTauriDesktop() && nativeLyricsOpen && (
              <button
                type="button"
                onClick={() => void handleToggleNativeLyricsLock()}
                title={
                  nativeLyricsLocked
                    ? '悬浮歌词已锁定穿透 — 点击解锁并恢复拖动'
                    : '锁定悬浮歌词并开启鼠标穿透'
                }
                aria-label={nativeLyricsLocked ? '解锁悬浮歌词' : '锁定悬浮歌词'}
                className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  nativeLyricsLocked
                    ? 'bg-amber-500 text-white hover:bg-amber-600'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
                }`}
              >
                {nativeLyricsLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>解锁</span>
                  </>
                ) : (
                  <Unlock className="w-3.5 h-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleDesktopSideTab('lyrics')}
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopSideTab === 'lyrics'
                  ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>歌词</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleDesktopSideTab('queue')}
              className={`h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopSideTab === 'queue'
                  ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]'
              }`}
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>队列</span>
            </button>

            <div className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-black/[0.08] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={onToggleMute}
                title="静音 / 取消静音 (M)"
                aria-label={isMuted ? '取消静音' : '静音'}
                className="w-8 h-8 flex items-center justify-center rounded-md text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <div className="relative w-14 xl:w-20 h-4 flex items-center">
                <div className="w-full h-1 rounded-full bg-black/10 dark:bg-white/12 overflow-hidden">
                  <div
                    className="h-full bg-neutral-700 dark:bg-neutral-300"
                    style={{width: `${(isMuted ? 0 : volume) * 100}%`}}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
                  aria-label="音量"
                  className="audio-slider absolute inset-0 w-full h-full"
                />
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* MOBILE COMPACT MINI PLAYER BAR (< lg) WITH LIVE LYRIC LINE */}
      {currentTrack && (
        <div className="lg:hidden fixed left-3 right-3 bottom-[calc(58px+env(safe-area-inset-bottom,0px))] z-30 rounded-xl bg-white/95 dark:bg-[#171A23]/95 backdrop-blur-md border border-black/10 dark:border-white/12 shadow-xl overflow-hidden">
          <div className="h-[2px] w-full bg-black/5 dark:bg-white/10">
            <div
              className="h-full bg-[#D94A2B] dark:bg-[#E85D3F]"
              style={{width: `${progressPercent}%`}}
            />
          </div>
          <div className="flex items-center gap-2.5 px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => setMobileSheetOpen(true)}
              className="flex items-center gap-2.5 flex-1 min-w-0 text-left min-h-[44px]"
            >
              <CoverArt
                src={coverUrl}
                alt={currentTrack.title}
                sizeClass="w-10 h-10"
                roundedClass="rounded-md"
                spinning={isPlaying && !coverUrl}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#111318] dark:text-white truncate">
                  {currentTrack.title}
                </p>
                <p
                  className={`text-xs truncate ${
                    livePrimaryLine
                      ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {livePrimaryLine || currentTrack.artist}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              aria-label={isPlaying ? '暂停' : '播放'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#111318] dark:text-white active:scale-95 transition-transform"
            >
              {isPlaying ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              aria-label="下一曲"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 active:scale-95 transition-transform"
            >
              <SkipForward className="w-5 h-5 fill-current" />
            </button>
          </div>
        </div>
      )}

      {/* MOBILE FULL-SCREEN NOW PLAYING & LYRICS SHEET WITH AMBIENT COVER GLOW */}
      {mobileSheetOpen && currentTrack && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col bg-[#F7F7F8] dark:bg-[#0B0C0F] pt-safe pb-safe overflow-hidden">
          {/* Dark-mode cover-derived ambient radial glow */}
          {ambientRgb && (
            <div
              aria-hidden="true"
              className="hidden dark:block pointer-events-none absolute inset-0 transition-all duration-700"
              style={{
                background: `radial-gradient(circle at 50% 28%, rgba(${ambientRgb}, 0.34) 0%, rgba(${ambientRgb}, 0.12) 40%, rgba(11, 12, 15, 0) 76%)`,
              }}
            />
          )}

          {/* Sheet top header */}
          <div className="relative z-10 flex items-center justify-between px-4 h-14 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              aria-label="收起播放页"
              className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center text-neutral-600 dark:text-neutral-300"
            >
              <ChevronDown className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-black/[0.05] dark:bg-white/[0.07]">
              {(
                [
                  {id: 'cover', label: '封面'},
                  {id: 'lyrics', label: '歌词'},
                  {id: 'queue', label: '队列'},
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileSheetTab(tab.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    mobileSheetTab === tab.id
                      ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onAddCurrentToPlaylist(currentTrack.id)}
              aria-label="加入歌单"
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-neutral-600 dark:text-neutral-300"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {/* Sheet body */}
          <div className="relative z-10 flex-1 min-h-0 overflow-hidden">
            {mobileSheetTab === 'cover' && (
              <div className="h-full flex flex-col items-center justify-center px-6 text-center">
                <CoverArt
                  src={coverUrl}
                  alt={currentTrack.title}
                  sizeClass="w-48 h-48 sm:w-60 sm:h-60 shadow-2xl"
                  roundedClass="rounded-2xl"
                  spinning={isPlaying && !coverUrl}
                />
                <h2 className="mt-4 text-xl font-semibold text-[#111318] dark:text-white max-w-full truncate">
                  {currentTrack.title}
                </h2>
                <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400 max-w-full truncate">
                  {currentTrack.artist} · {currentTrack.album}
                </p>

                {showSpectrum && (
                  <div className="mt-3 w-44 h-6 flex items-center justify-center">
                    <AudioSpectrum
                      isPlaying={isPlaying}
                      enabled={showSpectrum}
                      getFrequencyData={getFrequencyData}
                      variant="sheet"
                      className="w-full h-full"
                    />
                  </div>
                )}

                <div className="mt-3 flex items-center justify-center gap-2 flex-wrap">
                  <SoundEffectSelector
                    value={soundEffect}
                    onChange={onChangeSoundEffect}
                    customEq={customEq}
                    onChangeCustomEq={onChangeCustomEq}
                    variant="mobile"
                  />
                  <SleepTimerControl
                    mode={sleepTimerMode}
                    remainingSec={sleepTimerRemainingSec}
                    onSelectMode={onSelectSleepTimer}
                    variant="mobile"
                  />
                  <button
                    type="button"
                    onClick={onToggleSpectrum}
                    aria-label="切换频谱"
                    className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors ${
                      showSpectrum
                        ? 'bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18 text-[#D94A2B] dark:text-[#E85D3F]'
                        : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    <AudioLines className="w-3.5 h-3.5" />
                    <span>频谱</span>
                  </button>
                </div>

                <FloatingLyricsOverlay
                  visible
                  variant="mobile"
                  trackTitle={currentTrack.title}
                  parsedLyrics={parsedLyrics}
                  currentTime={currentTime}
                  duration={safeDuration}
                  isPlaying={isPlaying}
                  lyricOffsetSec={lyricOffsetSec}
                  showBilingualLyrics={showBilingualLyrics}
                  onOpenFullLyrics={() => setMobileSheetTab('lyrics')}
                />
              </div>
            )}

            {mobileSheetTab === 'lyrics' && (
              <LyricsPanel
                track={currentTrack}
                parsedLyrics={parsedLyrics}
                currentTime={currentTime}
                lyricOffsetSec={lyricOffsetSec}
                showBilingualLyrics={showBilingualLyrics}
                onSeek={onSeek}
                onAttachLrc={onAttachLrc}
                onAdjustLyricOffset={onAdjustLyricOffset}
                onToggleBilingualLyrics={onToggleBilingualLyrics}
                compact
              />
            )}

            {mobileSheetTab === 'queue' && (
              <QueuePanel
                orderedTrackIds={activeOrderedQueue}
                trackMap={trackMap}
                currentTrackId={currentTrack.id}
                isPlaying={isPlaying}
                sourceLabel={queueSourceLabel}
                onSelectTrack={onSelectQueueTrack}
                onAddToPlaylist={onAddTracksToPlaylist}
                onReorderQueue={onReorderQueue}
                onRemoveTrack={onRemoveQueueTrack}
                onRemoveManyTracks={onRemoveManyQueueTracks}
                onClearQueue={onClearQueue}
              />
            )}
          </div>

          {/* Sheet transport controls */}
          <div className="relative z-10 px-6 pt-3 pb-6 border-t border-black/[0.06] dark:border-white/[0.06] shrink-0 space-y-4">
            <div className="space-y-1.5">
              <div className="relative w-full h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#D94A2B] dark:bg-[#E85D3F]"
                    style={{width: `${progressPercent}%`}}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={safeDuration || 1}
                  step={0.1}
                  value={Math.min(currentTime, safeDuration || 1)}
                  onChange={(e) => onSeek(parseFloat(e.target.value))}
                  aria-label="播放进度"
                  className="audio-slider absolute inset-0 w-full h-full"
                />
              </div>
              <div className="flex items-center justify-between text-xs font-mono-num text-neutral-500 dark:text-neutral-400">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(safeDuration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={onCyclePlayMode}
                aria-label={`播放模式：${playModeLabel(playMode)}`}
                className={`min-w-[48px] min-h-[48px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                  playMode !== 'repeat-all'
                    ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                <PlayModeIcon mode={playMode} className="w-5 h-5" />
                <span className="text-[10px] mt-0.5">{playModeLabel(playMode)}</span>
              </button>

              <button
                type="button"
                onClick={onPrev}
                aria-label="上一曲"
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-[#111318] dark:text-white active:scale-95 transition-transform"
              >
                <SkipBack className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? '暂停' : '播放'}
                className="w-16 h-16 rounded-full bg-[#D94A2B] dark:bg-[#E85D3F] text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform"
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                aria-label="下一曲"
                className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-[#111318] dark:text-white active:scale-95 transition-transform"
              >
                <SkipForward className="w-6 h-6 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => setMobileSheetTab((t) => (t === 'lyrics' ? 'cover' : 'lyrics'))}
                aria-label="切换歌词视图"
                className={`min-w-[48px] min-h-[48px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                  mobileSheetTab === 'lyrics'
                    ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                    : 'text-neutral-500 dark:text-neutral-400'
                }`}
              >
                <FileText className="w-5 h-5" />
                <span className="text-[10px] mt-0.5">歌词</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
