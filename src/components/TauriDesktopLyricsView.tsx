import React, {useEffect, useMemo, useState} from 'react';
import {Lock, Unlock, X} from 'lucide-react';
import {findActiveLyricIndex} from '../utils/lrcParser';
import {
  closeNativeDesktopLyrics,
  NativeLyricsSyncPayload,
  notifyNativeLyricsClosed,
  readDesktopLyricsState,
  setNativeLyricsClickThrough,
  subscribeDesktopLyricsState,
} from '../utils/tauriBridge';

const LYRIC_LEAD_SECONDS = 0.35;

/**
 * Pure transparent, frameless, always-on-top macOS native desktop lyrics window
 * rendered when Tauri v2 opens the secondary window at `#/desktop-lyrics`.
 */
export const TauriDesktopLyricsView: React.FC = () => {
  const [state, setState] = useState<NativeLyricsSyncPayload | null>(() =>
    readDesktopLyricsState()
  );
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    const unsubscribe = subscribeDesktopLyricsState((next) => {
      setState(next);
      setNowMs(Date.now());
    });
    const onUnload = () => notifyNativeLyricsClosed();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      unsubscribe();
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);

  // Smooth interpolation clock between storage updates while playing
  useEffect(() => {
    if (!state?.isPlaying || !state.isSynced) return;
    let rafId = 0;
    const tick = () => {
      setNowMs(Date.now());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [state?.isPlaying, state?.isSynced]);

  const {prevLine, activeLine, activeSubLine, nextLine} = useMemo(() => {
    if (!state || state.lines.length === 0) {
      return {
        prevLine: '',
        activeLine: state?.trackTitle || 'HexRiff · 桌面歌词已就绪',
        activeSubLine: state?.artist || '',
        nextLine: '',
      };
    }

    const elapsedSec = state.isPlaying ? Math.max(0, (nowMs - state.updatedAt) / 1000) : 0;
    const estTime = state.currentTime + elapsedSec + (state.lyricOffsetSec || 0);
    const idx = state.isSynced
      ? Math.max(0, findActiveLyricIndex(state.lines, estTime + LYRIC_LEAD_SECONDS))
      : 0;

    const curr = state.lines[idx];
    const prev = idx > 0 ? state.lines[idx - 1] : null;
    const next = idx + 1 < state.lines.length ? state.lines[idx + 1] : null;

    return {
      prevLine: prev?.texts[0] || '',
      activeLine: curr?.texts[0] || state.trackTitle,
      activeSubLine: state.showBilingual && curr?.texts[1] ? curr.texts[1] : '',
      nextLine: next?.texts[0] || '',
    };
  }, [state, nowMs]);

  const handleToggleLock = async () => {
    const next = !locked;
    setLocked(next);
    await setNativeLyricsClickThrough(next);
  };

  return (
    <div
      data-tauri-drag-region
      className="group relative w-screen h-screen bg-transparent flex flex-col items-center justify-center px-6 select-none overflow-hidden cursor-move"
    >
      {/* Hover-only subtle controls (Lock click-through & Close) */}
      <div className="absolute top-1.5 right-2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
        <button
          type="button"
          onClick={() => void handleToggleLock()}
          title={locked ? '已开启鼠标穿透' : '锁定歌词并开启鼠标穿透'}
          className="h-6 px-2 rounded-md bg-black/65 text-white/90 text-[11px] inline-flex items-center gap-1 hover:bg-black/80"
        >
          {locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
          <span>{locked ? '已锁定' : '穿透'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            notifyNativeLyricsClosed();
            void closeNativeDesktopLyrics();
          }}
          title="关闭桌面歌词"
          className="h-6 w-6 rounded-md bg-black/65 text-white/90 flex items-center justify-center hover:bg-red-600"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3-line pure borderless lyrics with subtle shadow for readability over any wallpaper */}
      <div className="w-full text-center space-y-1 pointer-events-none">
        {prevLine && (
          <p
            className="text-[14px] font-normal text-white/60 truncate"
            style={{textShadow: '0 1px 6px rgba(0,0,0,0.85)'}}
          >
            {prevLine}
          </p>
        )}
        <p
          className="text-[24px] font-bold text-[#F9FAFB] truncate"
          style={{textShadow: '0 2px 12px rgba(0,0,0,0.92), 0 0 18px rgba(232,93,63,0.45)'}}
        >
          {activeLine}
        </p>
        {activeSubLine ? (
          <p
            className="text-[14px] font-medium text-white/85 truncate"
            style={{textShadow: '0 1px 8px rgba(0,0,0,0.85)'}}
          >
            {activeSubLine}
          </p>
        ) : (
          nextLine && (
            <p
              className="text-[14px] font-normal text-white/60 truncate"
              style={{textShadow: '0 1px 6px rgba(0,0,0,0.85)'}}
            >
              {nextLine}
            </p>
          )
        )}
      </div>
    </div>
  );
};
