import React, {useEffect, useMemo, useRef, useState} from 'react';
import {FileText, Upload} from 'lucide-react';
import {ParsedLyrics, TrackMeta} from '../types/music';
import {findActiveLyricIndex} from '../utils/lrcParser';

interface LyricsPanelProps {
  track: TrackMeta | null;
  parsedLyrics: ParsedLyrics | null;
  currentTime: number;
  onSeek: (seconds: number) => void;
  onAttachLrc: (trackId: string, file: File) => void;
  compact?: boolean;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  track,
  parsedLyrics,
  currentTime,
  onSeek,
  onAttachLrc,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const userScrollingUntilRef = useRef<number>(0);
  const [manualScrollActive, setManualScrollActive] = useState(false);

  const activeIndex = useMemo(() => {
    if (!parsedLyrics || !parsedLyrics.isSynced) return -1;
    return findActiveLyricIndex(parsedLyrics.lines, currentTime);
  }, [parsedLyrics, currentTime]);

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
    <div className="h-full flex flex-col min-h-0">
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

      {/* Quiet metadata header */}
      <div className="flex items-center justify-between gap-2 px-5 py-3 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
        <div className="min-w-0">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            {parsedLyrics
              ? `${parsedLyrics.sourceLabel}${parsedLyrics.isSynced ? ' · 点击歌词可跳转' : ' · 纯文本歌词'}`
              : '未匹配到同名 .lrc 或内嵌歌词'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors whitespace-nowrap shrink-0 min-h-[32px] px-2 rounded-md hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>关联 .lrc</span>
        </button>
      </div>

      {/* Lyrics viewport */}
      {!parsedLyrics || parsedLyrics.lines.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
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
          className={`flex-1 overflow-y-auto px-5 ${compact ? 'py-16' : 'py-24'} space-y-4`}
        >
          {parsedLyrics.lines.map((line, idx) => {
            const isActive = parsedLyrics.isSynced && idx === activeIndex;
            const isPast = parsedLyrics.isSynced && activeIndex >= 0 && idx < activeIndex;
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
                    onSeek(line.time);
                  }
                }}
                className={`block w-full text-left rounded-lg px-2.5 py-1.5 transition-all duration-200 ${
                  parsedLyrics.isSynced
                    ? 'cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    : 'cursor-default'
                }`}
              >
                {line.texts.map((txt, tIdx) => (
                  <p
                    key={tIdx}
                    className={`leading-relaxed transition-all duration-200 ${
                      isActive
                        ? tIdx === 0
                          ? 'text-base sm:text-lg font-semibold text-[#D94A2B] dark:text-[#E85D3F]'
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
