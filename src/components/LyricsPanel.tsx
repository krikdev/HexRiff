import React, {useEffect, useMemo, useRef, useState} from 'react';
import {FileText, Languages, Minus, Plus, RotateCcw, Upload} from 'lucide-react';
import {usePlaybackTime} from '../hooks/usePlaybackTime';
import {ParsedLyrics, TrackMeta} from '../types/music';
import {findActiveLyricIndex} from '../utils/lrcParser';

interface LyricsPanelProps {
  track: TrackMeta | null;
  parsedLyrics: ParsedLyrics | null;
  currentTime?: number;
  lyricOffsetSec?: number;
  showBilingualLyrics?: boolean;
  ambientRgb?: string | null;
  onSeek: (seconds: number) => void;
  onAttachLrc: (trackId: string, file: File) => void;
  onAdjustLyricOffset?: (trackId: string, deltaOrReset: number | 'reset') => void;
  onToggleBilingualLyrics?: () => void;
  compact?: boolean;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  parsedLyrics,
  currentTime,
  lyricOffsetSec = 0,
  showBilingualLyrics = true,
  ambientRgb = null,
  onSeek,
  onAttachLrc,
  onAdjustLyricOffset,
  onToggleBilingualLyrics,
  compact = false,
}) => {
  const storeTime = usePlaybackTime();
  const activeTime = currentTime ?? storeTime;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const userScrollingUntilRef = useRef<number>(0);
  const [manualScrollActive, setManualScrollActive] = useState(false);

  const effectiveTime = Math.max(0, activeTime + lyricOffsetSec);

  const hasBilingualLines = useMemo(() => {
    if (!parsedLyrics) return false;
    return parsedLyrics.lines.some((l) => l.texts.length > 1);
  }, [parsedLyrics]);

  const activeIndex = useMemo(() => {
    if (!parsedLyrics || !parsedLyrics.isSynced) return -1;
    return findActiveLyricIndex(parsedLyrics.lines, effectiveTime);
  }, [parsedLyrics, effectiveTime]);

  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < userScrollingUntilRef.current) return;
    const container = containerRef.current;
    const activeEl = lineRefs.current[activeIndex];
    if (!container || !activeEl) return;

    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [activeIndex]);

  const handleManualScroll = () => {
    userScrollingUntilRef.current = Date.now() + 3500;
    if (!manualScrollActive) {
      setManualScrollActive(true);
      window.setTimeout(() => setManualScrollActive(false), 3600);
    }
  };

  if (!track) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center">
        <FileText className="w-8 h-8 text-neutral-400 dark:text-neutral-600 mb-3" />
        <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
          暂无正在播放的曲目
        </p>
        <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-500">
          播放任意歌曲后，将自动匹配同目录同名 .lrc 或内嵌歌词
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full flex flex-col min-h-0 overflow-hidden">
      {/* Subtle cover-derived ambient glow in dark mode */}
      {ambientRgb && (
        <div
          aria-hidden="true"
          className="hidden dark:block pointer-events-none absolute inset-0 opacity-35 transition-all duration-700"
          style={{
            background: `radial-gradient(circle at 50% 18%, rgba(${ambientRgb}, 0.28) 0%, rgba(${ambientRgb}, 0.08) 42%, transparent 74%)`,
          }}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".lrc,.txt,text/plain"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onAttachLrc(track.id, file);
          e.target.value = '';
        }}
      />

      {/* Quiet metadata + lyric sync offset & bilingual controls */}
      <div className="relative z-10 flex flex-col gap-1.5 px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {parsedLyrics
                ? `${parsedLyrics.sourceLabel}${parsedLyrics.isSynced ? ' · 点击可跳转' : ' · 纯文本'}`
                : '未匹配到同名 .lrc 或内嵌歌词'}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {hasBilingualLines && onToggleBilingualLyrics && (
              <button
                type="button"
                onClick={onToggleBilingualLyrics}
                title={showBilingualLyrics ? '仅显示主语言歌词' : '显示双语翻译歌词'}
                className={`inline-flex items-center gap-1 h-7 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  showBilingualLyrics
                    ? 'bg-accent/12 dark:bg-accent/18 text-accent'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                <Languages className="w-3.5 h-3.5" />
                <span>译</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-accent transition-colors whitespace-nowrap shrink-0 h-7 px-2 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>关联 .lrc</span>
            </button>
          </div>
        </div>

        {/* Per-track lyric timing offset fine-tuner */}
        {parsedLyrics?.isSynced && onAdjustLyricOffset && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="whitespace-nowrap">
              时间轴偏移{' '}
              <span className="font-mono-num text-[#111318] dark:text-neutral-200">
                {lyricOffsetSec > 0 ? `+${lyricOffsetSec.toFixed(1)}s` : `${lyricOffsetSec.toFixed(1)}s`}
              </span>
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => onAdjustLyricOffset(track.id, -0.2)}
                title="歌词延后 0.2 秒（当歌词偏快时点击）"
                className="h-6 px-1.5 rounded bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-0.5 font-mono-num transition-colors"
              >
                <Minus className="w-3 h-3" />
                <span>0.2s</span>
              </button>
              <button
                type="button"
                onClick={() => onAdjustLyricOffset(track.id, 0.2)}
                title="歌词提前 0.2 秒（当歌词偏慢时点击）"
                className="h-6 px-1.5 rounded bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-neutral-600 dark:text-neutral-300 inline-flex items-center gap-0.5 font-mono-num transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>0.2s</span>
              </button>
              {lyricOffsetSec !== 0 && (
                <button
                  type="button"
                  onClick={() => onAdjustLyricOffset(track.id, 'reset')}
                  title="重置歌词偏移为 0.0s"
                  aria-label="重置歌词偏移"
                  className="h-6 w-6 rounded bg-black/[0.04] dark:bg-white/[0.06] hover:text-accent flex items-center justify-center transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Lyrics viewport */}
      {!parsedLyrics || parsedLyrics.lines.length === 0 ? (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
          <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
            {track.title}
          </p>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            {track.artist} · {track.album}
          </p>
          <p className="mt-4 text-xs text-neutral-500 max-w-[240px] leading-relaxed">
            将同名 <span className="font-mono-num">.lrc</span> 文件放在同一目录即可自动同步，或点击下方手动绑定。
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 h-9 px-4 rounded-lg border border-black/10 dark:border-white/10 text-xs font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
          >
            选择本地 .lrc 歌词文件
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          onWheel={handleManualScroll}
          onTouchMove={handleManualScroll}
          className={`relative z-10 flex-1 overflow-y-auto px-5 ${compact ? 'py-16' : 'py-24'} space-y-4`}
        >
          {parsedLyrics.lines.map((line, idx) => {
            const isActive = parsedLyrics.isSynced && idx === activeIndex;
            const isPast = parsedLyrics.isSynced && activeIndex >= 0 && idx < activeIndex;
            const visibleTexts = showBilingualLyrics ? line.texts : line.texts.slice(0, 1);
            return (
              <button
                key={`${line.time}-${idx}`}
                ref={(el) => {
                  lineRefs.current[idx] = el;
                }}
                type="button"
                disabled={!parsedLyrics.isSynced}
                onClick={() => {
                  if (parsedLyrics.isSynced && line.time >= 0) {
                    userScrollingUntilRef.current = 0;
                    onSeek(Math.max(0, line.time - lyricOffsetSec));
                  }
                }}
                className={`block w-full text-left rounded-lg px-2.5 py-1.5 transition-all duration-200 ${
                  parsedLyrics.isSynced
                    ? 'cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    : 'cursor-default'
                }`}
              >
                {visibleTexts.map((txt, tIdx) => (
                  <p
                    key={tIdx}
                    className={`leading-relaxed transition-all duration-200 ${
                      isActive
                        ? tIdx === 0
                          ? 'text-base sm:text-lg font-semibold text-accent'
                          : 'text-sm font-medium text-[#111318] dark:text-neutral-200 mt-0.5'
                        : isPast
                        ? tIdx === 0
                          ? 'text-sm text-neutral-400 dark:text-neutral-500'
                          : 'text-xs text-neutral-400/80 dark:text-neutral-600 mt-0.5'
                        : tIdx === 0
                        ? 'text-sm sm:text-[15px] text-neutral-700 dark:text-neutral-300'
                        : 'text-xs text-neutral-500 dark:text-neutral-400 mt-0.5'
                    }`}
                  >
                    {txt}
                  </p>
                ))}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
