import React, {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {ParsedLyrics} from '../types/music';
import {findActiveLyricIndex} from '../utils/lrcParser';

interface BottomLyricMarqueeProps {
  trackTitle: string;
  parsedLyrics: ParsedLyrics | null;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  lyricOffsetSec?: number;
  showBilingualLyrics?: boolean;
  onSeek: (seconds: number) => void;
  onOpenFullLyrics: () => void;
}

const ITEM_GAP_PX = 40;

interface ItemBounds {
  left: number;
  right: number;
  center: number;
}

export const BottomLyricMarquee: React.FC<BottomLyricMarqueeProps> = ({
  trackTitle,
  parsedLyrics,
  currentTime,
  duration,
  isPlaying,
  lyricOffsetSec = 0,
  showBilingualLyrics = true,
  onSeek,
  onOpenFullLyrics,
}) => {
  const lines = parsedLyrics?.lines ?? [];
  const isSynced = Boolean(parsedLyrics?.isSynced && lines.length > 0);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const boundsRef = useRef<ItemBounds[]>([]);
  const viewportWidthRef = useRef<number>(0);

  // Smooth 60fps clock synced gently to audio currentTime (only re-anchors on seek/drift > 140ms)
  const anchorRef = useRef({audioTime: currentTime, wallTime: performance.now()});
  const activeIdxRef = useRef<number>(0);
  const [activeIdx, setActiveIdx] = useState<number>(0);

  const measureBounds = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    viewportWidthRef.current = vp.clientWidth;
    boundsRef.current = itemRefs.current.map((el) => {
      if (!el) return {left: 0, right: 0, center: 0};
      const left = el.offsetLeft;
      const right = left + el.offsetWidth;
      return {left, right, center: left + el.offsetWidth / 2};
    });
  }, []);

  const applyTransformForTime = useCallback(
    (rawTimeSec: number) => {
      const timeSec = Math.max(0, rawTimeSec + lyricOffsetSec);
      const trackEl = trackRef.current;
      const bounds = boundsRef.current;
      const vpWidth = viewportWidthRef.current;
      if (!trackEl || lines.length === 0 || bounds.length === 0 || vpWidth <= 0) return;

      if (!isSynced) {
        const b0 = bounds[0];
        trackEl.style.transform = `translate3d(${(vpWidth / 2 - b0.center).toFixed(1)}px, 0, 0)`;
        if (activeIdxRef.current !== 0) {
          activeIdxRef.current = 0;
          setActiveIdx(0);
        }
        return;
      }

      const rawIdx = findActiveLyricIndex(lines, timeSec);
      const idx = rawIdx < 0 ? 0 : rawIdx;

      if (idx !== activeIdxRef.current) {
        activeIdxRef.current = idx;
        setActiveIdx(idx);
      }

      const currBound = bounds[idx];
      if (!currBound) return;

      // Before the very first synced lyric timestamp, hold the first line cleanly centered
      if (rawIdx < 0) {
        const tx = vpWidth / 2 - currBound.center;
        trackEl.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
        return;
      }

      const currLine = lines[idx];
      const nextLine = lines[idx + 1];

      const startX = currBound.left - ITEM_GAP_PX / 2;
      const endX = currBound.right + ITEM_GAP_PX / 2;

      const lineDuration = nextLine
        ? Math.max(0.25, nextLine.time - currLine.time)
        : Math.max(2.5, duration > currLine.time ? duration - currLine.time : 4);

      const progress = Math.max(0, Math.min(1, (timeSec - currLine.time) / lineDuration));
      const targetX = startX + (endX - startX) * progress;

      const tx = vpWidth / 2 - targetX;
      trackEl.style.transform = `translate3d(${tx.toFixed(1)}px, 0, 0)`;
    },
    [lines, isSynced, duration, lyricOffsetSec]
  );

  useLayoutEffect(() => {
    itemRefs.current = itemRefs.current.slice(0, lines.length);
    measureBounds();
    anchorRef.current = {audioTime: currentTime, wallTime: performance.now()};
    applyTransformForTime(currentTime);
  }, [lines, trackTitle, showBilingualLyrics, measureBounds, applyTransformForTime]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const ro = new ResizeObserver(() => {
      measureBounds();
      const elapsed = isPlaying ? (performance.now() - anchorRef.current.wallTime) / 1000 : 0;
      applyTransformForTime(anchorRef.current.audioTime + Math.max(0, elapsed));
    });
    ro.observe(vp);
    return () => ro.disconnect();
  }, [measureBounds, applyTransformForTime, isPlaying]);

  // Sync audio clock without causing micro-jumps on normal 250ms timeupdate ticks
  useEffect(() => {
    const now = performance.now();
    if (!isPlaying) {
      anchorRef.current = {audioTime: currentTime, wallTime: now};
      applyTransformForTime(currentTime);
      return;
    }
    const estimated = anchorRef.current.audioTime + (now - anchorRef.current.wallTime) / 1000;
    const drift = Math.abs(currentTime - estimated);
    if (drift > 0.14) {
      anchorRef.current = {audioTime: currentTime, wallTime: now};
      applyTransformForTime(currentTime);
    }
  }, [currentTime, isPlaying, applyTransformForTime]);

  useEffect(() => {
    if (!isPlaying || !isSynced) return;
    anchorRef.current = {audioTime: currentTime, wallTime: performance.now()};
    let rafId = 0;
    const tick = () => {
      const elapsed = (performance.now() - anchorRef.current.wallTime) / 1000;
      const estimated = anchorRef.current.audioTime + Math.max(0, elapsed);
      applyTransformForTime(duration > 0 ? Math.min(estimated, duration) : estimated);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, isSynced, duration, applyTransformForTime]);

  if (lines.length === 0) {
    return (
      <div className="h-11 px-6 border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] flex items-center justify-center">
        <button
          type="button"
          onClick={onOpenFullLyrics}
          className="text-sm text-neutral-400 dark:text-neutral-500 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors truncate max-w-2xl"
        >
          {trackTitle} · 暂无同步歌词
        </button>
      </div>
    );
  }

  return (
    <div
      className="h-11 border-b border-black/[0.06] dark:border-white/[0.06] bg-black/[0.015] dark:bg-white/[0.02] flex items-center overflow-hidden select-none"
      title="按句间时间间隔匀速滑动，点击任意一句可跳转播放"
    >
      <div
        ref={viewportRef}
        className="relative w-full h-full overflow-hidden flex items-center"
        style={{
          maskImage:
            'linear-gradient(to right, transparent 0%, black 9%, black 91%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent 0%, black 9%, black 91%, transparent 100%)',
        }}
      >
        <div
          ref={trackRef}
          style={{gap: `${ITEM_GAP_PX}px`}}
          className="inline-flex items-center whitespace-nowrap will-change-transform"
        >
          {lines.map((line, i) => {
            const primary = line.texts[0] || '';
            const secondary = showBilingualLyrics && line.texts[1] ? ` · ${line.texts[1]}` : '';
            const text = `${primary}${secondary}`;
            const isActive = i === activeIdx;
            const dist = Math.abs(i - activeIdx);

            return (
              <button
                key={`${line.time}-${i}`}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                onClick={() =>
                  isSynced ? onSeek(Math.max(0, line.time - lyricOffsetSec)) : onOpenFullLyrics()
                }
                style={
                  isActive
                    ? {textShadow: '0 0 0.55px currentColor, 0 0 0.55px currentColor'}
                    : undefined
                }
                className={`text-[16px] font-medium leading-none py-1 transition-[color,opacity,transform] duration-300 cursor-pointer hover:text-[#D94A2B] dark:hover:text-[#E85D3F] ${
                  isActive
                    ? 'text-[#111318] dark:text-white scale-[1.06] opacity-100'
                    : dist === 1
                    ? 'text-neutral-500 dark:text-neutral-400 scale-[0.96] opacity-85'
                    : 'text-neutral-400 dark:text-neutral-500 scale-[0.94] opacity-55'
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
