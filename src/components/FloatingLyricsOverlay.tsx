import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ParsedLyrics} from '../types/music';
import {findActiveLyricIndex} from '../utils/lrcParser';

interface FloatingLyricsOverlayProps {
  visible: boolean;
  trackTitle: string;
  parsedLyrics: ParsedLyrics | null;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  lyricOffsetSec?: number;
  showBilingualLyrics?: boolean;
  variant?: 'desktop' | 'mobile';
  onSeek?: (seconds: number) => void;
  onOpenFullLyrics?: () => void;
}

/** Advance lyrics slightly ahead of vocal onset so the upcoming line glides into center right on beat */
const LYRIC_LEAD_SECONDS = 0.35;

/**
 * Clean, borderless, transparent 3-line bottom-to-top scrolling lyrics stage:
 * - Desktop variant: docked above bottom playback controls (never overlaps song list)
 * - Mobile variant: embedded cleanly below title/artist on the mobile Cover player page
 * - Zero box borders, zero extra controls, crisp bold active center line with smooth upward glide
 */
export const FloatingLyricsOverlay: React.FC<FloatingLyricsOverlayProps> = ({
  visible,
  trackTitle,
  parsedLyrics,
  currentTime,
  duration,
  isPlaying,
  lyricOffsetSec = 0,
  showBilingualLyrics = true,
  variant = 'desktop',
  onSeek,
  onOpenFullLyrics,
}) => {
  const lines = parsedLyrics?.lines ?? [];
  const isSynced = Boolean(parsedLyrics?.isSynced && lines.length > 0);
  const isMobile = variant === 'mobile';
  const rowHeight = isMobile ? 32 : 34;

  const [activeIdx, setActiveIdx] = useState(0);
  const anchorRef = useRef({audioTime: currentTime, wallTime: performance.now()});

  const computeIndex = useCallback(
    (timeSec: number) => {
      if (lines.length === 0) return 0;
      if (!isSynced) return 0;
      const idx = findActiveLyricIndex(lines, timeSec + lyricOffsetSec + LYRIC_LEAD_SECONDS);
      return idx < 0 ? 0 : idx;
    },
    [lines, isSynced, lyricOffsetSec]
  );

  useEffect(() => {
    anchorRef.current = {audioTime: currentTime, wallTime: performance.now()};
    setActiveIdx(computeIndex(currentTime));
  }, [currentTime, trackTitle, computeIndex]);

  useEffect(() => {
    if (!visible || !isPlaying || !isSynced) return;
    let rafId = 0;
    const tick = () => {
      const elapsed = (performance.now() - anchorRef.current.wallTime) / 1000;
      const estimated = anchorRef.current.audioTime + Math.max(0, elapsed);
      const clamped = duration > 0 ? Math.min(estimated, duration) : estimated;
      const nextIdx = computeIndex(clamped);
      setActiveIdx((prev) => (prev === nextIdx ? prev : nextIdx));
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [visible, isPlaying, isSynced, duration, computeIndex]);

  if (!visible) return null;

  const displayLines =
    lines.length > 0
      ? lines
      : [{time: 0, texts: [trackTitle ? `${trackTitle} · 暂无同步歌词` : '等待播放曲目']}];

  const clampedIdx = Math.max(0, Math.min(activeIdx, displayLines.length - 1));
  const viewportHeight = rowHeight * 3;
  const centerY = viewportHeight / 2 - rowHeight / 2;
  const translateY = centerY - clampedIdx * rowHeight;

  return (
    <div
      className={`w-full bg-transparent flex items-center justify-center select-none overflow-hidden ${
        isMobile ? 'mt-4 px-2' : 'px-6 py-1'
      }`}
    >
      <div
        className={`relative w-full overflow-hidden bg-transparent ${
          isMobile ? 'max-w-full' : 'max-w-4xl'
        }`}
        style={{
          height: `${viewportHeight}px`,
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 22%, black 78%, transparent 100%)',
        }}
      >
        <div
          className="absolute left-0 right-0 top-0 will-change-transform"
          style={{
            transform: `translate3d(0, ${translateY}px, 0)`,
            transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {displayLines.map((line, i) => {
            const primary = line.texts[0] || '';
            const secondary = showBilingualLyrics && line.texts[1] ? ` · ${line.texts[1]}` : '';
            const text = `${primary}${secondary}`;
            const isActive = i === clampedIdx;
            const dist = Math.abs(i - clampedIdx);

            return (
              <button
                key={`${line.time}-${i}`}
                type="button"
                onClick={() => {
                  if (onOpenFullLyrics) {
                    onOpenFullLyrics();
                  } else if (isSynced && lines.length > 0 && onSeek) {
                    onSeek(Math.max(0, line.time - lyricOffsetSec));
                  }
                }}
                style={{
                  height: `${rowHeight}px`,
                  lineHeight: `${rowHeight}px`,
                }}
                className={`block w-full text-center whitespace-nowrap overflow-hidden text-ellipsis transition-[opacity,transform,font-size,color] duration-300 ease-out ${
                  isMobile ? 'px-2' : 'px-4'
                } ${
                  isActive
                    ? isMobile
                      ? 'text-[16px] font-bold text-[#111318] dark:text-[#F9FAFB] opacity-100 scale-100'
                      : 'text-[22px] font-bold text-[#111318] dark:text-[#F9FAFB] opacity-100 scale-100'
                    : dist === 1
                    ? isMobile
                      ? 'text-[13px] font-normal text-[#111318]/45 dark:text-[#F9FAFB]/45 opacity-85 scale-[0.96]'
                      : 'text-[15px] font-normal text-[#111318]/40 dark:text-[#F9FAFB]/40 opacity-85 scale-[0.96] hover:text-[#111318]/75 dark:hover:text-[#F9FAFB]/75'
                    : isMobile
                    ? 'text-[12px] font-normal text-[#111318]/20 dark:text-[#F9FAFB]/20 opacity-0 scale-[0.92]'
                    : 'text-[14px] font-normal text-[#111318]/18 dark:text-[#F9FAFB]/18 opacity-0 scale-[0.92]'
                }`}
              >
                {text}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
