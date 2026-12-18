import React from 'react';
import {
  AudioLines,
  ChevronDown,
  FileText,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import {usePlaybackTime} from '../hooks/usePlaybackTime';
import {
  CustomEqSettings,
  ParsedLyrics,
  PlayMode,
  SleepTimerMode,
  SoundEffectId,
  TrackMeta,
} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {AudioSpectrum} from './AudioSpectrum';
import {CoverArt} from './CoverArt';
import {FloatingLyricsOverlay} from './FloatingLyricsOverlay';
import {LyricsPanel} from './LyricsPanel';
import {QueuePanel} from './QueuePanel';
import {SleepTimerControl} from './SleepTimerControl';
import {SoundEffectSelector} from './SoundEffectSelector';

export type MobileSheetTab = 'cover' | 'lyrics' | 'queue';

interface MobileNowPlayingSheetProps {
  currentTrack: TrackMeta;
  coverUrl: string | null;
  ambientRgb: string | null;
  isPlaying: boolean;
  safeDuration: number;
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
  lyricOffsetSec: number;
  onAdjustLyricOffset: (trackId: string, deltaOrReset: number | 'reset') => void;
  parsedLyrics: ParsedLyrics | null;
  activeOrderedQueue: string[];
  trackMap: Map<string, TrackMeta>;
  queueSourceLabel: string;
  activeTab: MobileSheetTab;
  onChangeTab: (tab: MobileSheetTab) => void;
  onClose: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onCyclePlayMode: () => void;
  onAttachLrc: (trackId: string, file: File) => void;
  onSelectQueueTrack: (trackId: string) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onRemoveQueueTrack: (trackId: string) => void;
  onRemoveManyQueueTracks: (trackIds: string[]) => void;
  onClearQueue: () => void;
  onAddCurrentToPlaylist: (trackId: string) => void;
  onAddTracksToPlaylist: (trackIds: string[]) => void;
}

function PlayModeIcon({mode, className = 'w-5 h-5'}: {mode: PlayMode; className?: string}) {
  if (mode === 'shuffle') return <Shuffle className={className} />;
  if (mode === 'repeat-one') return <Repeat1 className={className} />;
  return <Repeat className={className} />;
}

function playModeLabel(mode: PlayMode): string {
  if (mode === 'shuffle') return '随机播放';
  if (mode === 'repeat-one') return '单曲循环';
  return '列表循环';
}

const MobileSheetFloatingLyrics: React.FC<{
  trackTitle: string;
  parsedLyrics: ParsedLyrics | null;
  safeDuration: number;
  isPlaying: boolean;
  lyricOffsetSec: number;
  showBilingualLyrics: boolean;
  onOpenFullLyrics: () => void;
}> = ({
  trackTitle,
  parsedLyrics,
  safeDuration,
  isPlaying,
  lyricOffsetSec,
  showBilingualLyrics,
  onOpenFullLyrics,
}) => {
  const currentTime = usePlaybackTime();
  return (
    <FloatingLyricsOverlay
      visible
      variant="mobile"
      trackTitle={trackTitle}
      parsedLyrics={parsedLyrics}
      currentTime={currentTime}
      duration={safeDuration}
      isPlaying={isPlaying}
      lyricOffsetSec={lyricOffsetSec}
      showBilingualLyrics={showBilingualLyrics}
      onOpenFullLyrics={onOpenFullLyrics}
    />
  );
};

const MobileSheetProgressScrubber: React.FC<{
  safeDuration: number;
  onSeek: (seconds: number) => void;
}> = ({safeDuration, onSeek}) => {
  const currentTime = usePlaybackTime();
  const progressPercent = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;

  return (
    <div className="space-y-1.5">
      <div className="relative w-full h-5 flex items-center">
        <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/15 overflow-hidden">
          <div className="h-full bg-accent" style={{width: `${progressPercent}%`}} />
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
  );
};

export const MobileNowPlayingSheet: React.FC<MobileNowPlayingSheetProps> = ({
  currentTrack,
  coverUrl,
  ambientRgb,
  isPlaying,
  safeDuration,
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
  lyricOffsetSec,
  onAdjustLyricOffset,
  parsedLyrics,
  activeOrderedQueue,
  trackMap,
  queueSourceLabel,
  activeTab,
  onChangeTab,
  onClose,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onCyclePlayMode,
  onAttachLrc,
  onSelectQueueTrack,
  onReorderQueue,
  onRemoveQueueTrack,
  onRemoveManyQueueTracks,
  onClearQueue,
  onAddCurrentToPlaylist,
  onAddTracksToPlaylist,
}) => {
  return (
    <div className="lg:hidden fixed inset-0 z-50 flex flex-col bg-canvas pt-safe pb-safe overflow-hidden">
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
          onClick={onClose}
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
              onClick={() => onChangeTab(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-white/90 dark:bg-white/[0.12] text-[#111318] dark:text-white shadow-sm'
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
        {activeTab === 'cover' && (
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
                    ? 'bg-accent/12 dark:bg-accent/18 text-accent'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300'
                }`}
              >
                <AudioLines className="w-3.5 h-3.5" />
                <span>频谱</span>
              </button>
            </div>

            <MobileSheetFloatingLyrics
              trackTitle={currentTrack.title}
              parsedLyrics={parsedLyrics}
              safeDuration={safeDuration}
              isPlaying={isPlaying}
              lyricOffsetSec={lyricOffsetSec}
              showBilingualLyrics={showBilingualLyrics}
              onOpenFullLyrics={() => onChangeTab('lyrics')}
            />
          </div>
        )}

        {activeTab === 'lyrics' && (
          <LyricsPanel
            track={currentTrack}
            parsedLyrics={parsedLyrics}
            lyricOffsetSec={lyricOffsetSec}
            showBilingualLyrics={showBilingualLyrics}
            onSeek={onSeek}
            onAttachLrc={onAttachLrc}
            onAdjustLyricOffset={onAdjustLyricOffset}
            onToggleBilingualLyrics={onToggleBilingualLyrics}
            compact
          />
        )}

        {activeTab === 'queue' && (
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
        <MobileSheetProgressScrubber safeDuration={safeDuration} onSeek={onSeek} />

        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onCyclePlayMode}
            aria-label={`播放模式：${playModeLabel(playMode)}`}
            className={`min-w-[48px] min-h-[48px] flex flex-col items-center justify-center rounded-xl transition-colors ${
              playMode !== 'repeat-all'
                ? 'text-accent'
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
            className="w-16 h-16 rounded-full bg-accent text-white flex items-center justify-center shadow-lg active:scale-95 transition-transform"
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
            onClick={() => onChangeTab(activeTab === 'lyrics' ? 'cover' : 'lyrics')}
            aria-label="切换歌词视图"
            className={`min-w-[48px] min-h-[48px] flex flex-col items-center justify-center rounded-xl transition-colors ${
              activeTab === 'lyrics'
                ? 'text-accent'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <FileText className="w-5 h-5" />
            <span className="text-[10px] mt-0.5">歌词</span>
          </button>
        </div>
      </div>
    </div>
  );
};
