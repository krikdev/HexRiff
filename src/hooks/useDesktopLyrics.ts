import {useCallback, useEffect, useRef, useState} from 'react';
import {LyricLine} from '../types/music';
import {findActiveLyricIndex} from '../utils/lrcParser';

interface DocumentPiPAPI {
  requestWindow: (options?: {
    width?: number;
    height?: number;
    disallowReturnToOpener?: boolean;
  }) => Promise<Window>;
  window?: Window | null;
}

interface DesktopLyricsInput {
  trackTitle: string;
  lines: LyricLine[];
  isSynced: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  onNotify: (msg: string, tone?: 'neutral' | 'success' | 'warning') => void;
}

const DOC_PIP_ROW_HEIGHT = 44;
const LYRIC_LEAD_SECONDS = 0.35;

/**
 * Optional Cross-App Always-on-Top PiP Lyrics projector (for when the browser window itself is hidden/minimized):
 * - Uses 60fps local clock + 0.35s lead-in offset so upcoming lines glide upward right on beat (zero latency!)
 * - Clean bright surface, crisp black typography, zero custom buttons/controls, snappy 360ms upward glide
 */
export function useDesktopLyrics(input: DesktopLyricsInput) {
  const [isOpen, setIsOpen] = useState(false);
  const [engine, setEngine] = useState<'doc-pip' | 'video-pip' | null>(null);

  const pipWindowRef = useRef<Window | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const anchorRef = useRef({audioTime: input.currentTime, wallTime: performance.now()});
  useEffect(() => {
    anchorRef.current = {audioTime: input.currentTime, wallTime: performance.now()};
  }, [input.currentTime, input.trackTitle]);

  const liveRef = useRef({
    trackTitle: input.trackTitle,
    lines: input.lines,
    isSynced: input.isSynced,
    duration: input.duration,
    isPlaying: input.isPlaying,
  });
  liveRef.current = {
    trackTitle: input.trackTitle,
    lines: input.lines,
    isSynced: input.isSynced,
    duration: input.duration,
    isPlaying: input.isPlaying,
  };

  const canvasScrollPosRef = useRef<number>(0);
  const lastDocPipIdxRef = useRef<number>(-1);
  const lastTrackSignatureRef = useRef<string>('');

  const getLeadActiveIndex = useCallback(() => {
    const {lines, isSynced, isPlaying, duration} = liveRef.current;
    if (lines.length === 0) return 0;
    if (!isSynced) return 0;
    const elapsed = isPlaying ? (performance.now() - anchorRef.current.wallTime) / 1000 : 0;
    const estimated = anchorRef.current.audioTime + Math.max(0, elapsed);
    const clamped = duration > 0 ? Math.min(estimated, duration) : estimated;
    const idx = findActiveLyricIndex(lines, clamped + LYRIC_LEAD_SECONDS);
    return idx < 0 ? 0 : idx;
  }, []);

  const populateDocPipLines = useCallback((win: Window, lines: LyricLine[], title: string) => {
    const doc = win.document;
    const trackEl = doc.getElementById('folio-lyric-track');
    if (!trackEl) return;

    trackEl.innerHTML = '';

    const displayLines =
      lines.length > 0
        ? lines.map((l) => l.texts[0] || '')
        : [title ? `${title} · 暂无同步歌词` : '等待播放曲目'];

    displayLines.forEach((text, i) => {
      const row = doc.createElement('div');
      row.dataset.idx = String(i);
      row.textContent = text;
      row.style.cssText =
        `height:${DOC_PIP_ROW_HEIGHT}px;line-height:${DOC_PIP_ROW_HEIGHT}px;` +
        'text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
        'padding:0 24px;box-sizing:border-box;font-size:16px;font-weight:400;' +
        'color:rgba(17,19,24,0.34);transform:scale(0.95);' +
        'transition:color 340ms ease,font-size 340ms ease,transform 360ms cubic-bezier(0.22,1,0.36,1),opacity 340ms ease;';
      trackEl.appendChild(row);
    });
  }, []);

  const syncDocPipScroll = useCallback((win: Window, activeIndex: number) => {
    const doc = win.document;
    const trackEl = doc.getElementById('folio-lyric-track');
    if (!trackEl) return;

    const children = trackEl.children;
    const clampedIdx = Math.max(0, Math.min(activeIndex, Math.max(0, children.length - 1)));
    const viewportHeight = win.innerHeight || 104;
    const centerOffset = viewportHeight / 2 - DOC_PIP_ROW_HEIGHT / 2;
    const translateY = centerOffset - clampedIdx * DOC_PIP_ROW_HEIGHT;

    trackEl.style.transform = `translate3d(0, ${translateY}px, 0)`;

    for (let i = 0; i < children.length; i++) {
      const row = children[i] as HTMLElement;
      const dist = Math.abs(i - clampedIdx);
      if (i === clampedIdx) {
        row.style.color = '#111318';
        row.style.fontSize = '22px';
        row.style.fontWeight = '600';
        row.style.transform = 'scale(1)';
        row.style.opacity = '1';
      } else if (dist === 1) {
        row.style.color = 'rgba(17,19,24,0.36)';
        row.style.fontSize = '15px';
        row.style.fontWeight = '400';
        row.style.transform = 'scale(0.96)';
        row.style.opacity = '0.85';
      } else {
        row.style.color = 'rgba(17,19,24,0.18)';
        row.style.fontSize = '14px';
        row.style.fontWeight = '400';
        row.style.transform = 'scale(0.92)';
        row.style.opacity = '0.35';
      }
    }
  }, []);

  const drawAnimatedCanvasFrame = useCallback(
    (canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;

      const {lines, trackTitle} = liveRef.current;
      const displayLines =
        lines.length > 0
          ? lines.map((l) => l.texts[0] || '')
          : [trackTitle ? `${trackTitle} · 暂无同步歌词` : '等待播放曲目'];

      const targetPos = Math.max(0, Math.min(getLeadActiveIndex(), displayLines.length - 1));
      const currentPos = canvasScrollPosRef.current;
      const delta = targetPos - currentPos;

      // Crisp ~320ms upward glide (snappy, zero sluggish lag)
      if (Math.abs(delta) > 4 || Math.abs(delta) < 0.002) {
        canvasScrollPosRef.current = targetPos;
      } else {
        canvasScrollPosRef.current = currentPos + delta * 0.22;
      }

      const pos = canvasScrollPosRef.current;

      ctx.fillStyle = '#F7F8FA';
      ctx.fillRect(0, 0, w, h);

      const rowHeight = 82;
      const centerY = h / 2;
      const startIdx = Math.max(0, Math.floor(pos) - 2);
      const endIdx = Math.min(displayLines.length - 1, Math.ceil(pos) + 2);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let i = startIdx; i <= endIdx; i++) {
        const dist = i - pos;
        const absDist = Math.abs(dist);
        const y = centerY + dist * rowHeight;
        if (y < -40 || y > h + 40) continue;

        const focus = Math.max(0, 1 - absDist);
        const fontSize = Math.round(31 + focus * 17);
        const fontWeight = focus > 0.55 ? 600 : 400;
        const alpha = Math.max(
          0,
          Math.min(1, 0.24 + focus * 0.72 - Math.max(0, absDist - 1) * 0.22)
        );

        ctx.fillStyle = `rgba(17, 19, 24, ${alpha.toFixed(3)})`;
        ctx.font = `${fontWeight} ${fontSize}px "Plus Jakarta Sans", -apple-system, "PingFang SC", sans-serif`;
        ctx.fillText(displayLines[i], w / 2, y, w - 88);
      }

      const topFade = ctx.createLinearGradient(0, 0, 0, 56);
      topFade.addColorStop(0, 'rgba(247, 248, 250, 1)');
      topFade.addColorStop(1, 'rgba(247, 248, 250, 0)');
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, w, 56);

      const bottomFade = ctx.createLinearGradient(0, h - 56, 0, h);
      bottomFade.addColorStop(0, 'rgba(247, 248, 250, 0)');
      bottomFade.addColorStop(1, 'rgba(247, 248, 250, 1)');
      ctx.fillStyle = bottomFade;
      ctx.fillRect(0, h - 56, w, 56);
    },
    [getLeadActiveIndex]
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const close = useCallback(async () => {
    stopLoop();

    if (pipWindowRef.current) {
      try {
        pipWindowRef.current.close();
      } catch {
        // ignore
      }
      pipWindowRef.current = null;
    }

    if (typeof document !== 'undefined' && document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {
        // ignore
      }
    }

    if (videoRef.current) {
      const v = videoRef.current as HTMLVideoElement & {
        webkitPresentationMode?: string;
        webkitSetPresentationMode?: (mode: string) => void;
      };
      if (v.webkitPresentationMode === 'picture-in-picture' && v.webkitSetPresentationMode) {
        try {
          v.webkitSetPresentationMode('inline');
        } catch {
          // ignore
        }
      }
      v.pause();
      v.srcObject = null;
      v.remove();
      videoRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    canvasRef.current = null;
    lastDocPipIdxRef.current = -1;
    setIsOpen(false);
    setEngine(null);
  }, [stopLoop]);

  const open = useCallback(async () => {
    const docPip = (window as unknown as {documentPictureInPicture?: DocumentPiPAPI})
      .documentPictureInPicture;

    if (docPip && typeof docPip.requestWindow === 'function') {
      try {
        const pipWin = await docPip.requestWindow({
          width: 680,
          height: 104,
          disallowReturnToOpener: true,
        });
        pipWindowRef.current = pipWin;

        const doc = pipWin.document;
        doc.title = '跨窗歌词';
        doc.documentElement.style.cssText = 'margin:0;padding:0;background:transparent;';
        doc.body.style.cssText =
          'margin:0;padding:0;height:100vh;width:100vw;overflow:hidden;user-select:none;' +
          'background:#F7F8FA;color:#111318;' +
          'font-family:"Plus Jakarta Sans",-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;';

        const viewport = doc.createElement('div');
        viewport.style.cssText =
          'position:relative;width:100%;height:100%;overflow:hidden;' +
          'mask-image:linear-gradient(to bottom,transparent 0%,black 22%,black 78%,transparent 100%);' +
          '-webkit-mask-image:linear-gradient(to bottom,transparent 0%,black 22%,black 78%,transparent 100%);';

        const trackEl = doc.createElement('div');
        trackEl.id = 'folio-lyric-track';
        trackEl.style.cssText =
          'position:absolute;left:0;right:0;top:0;will-change:transform;' +
          'transition:transform 380ms cubic-bezier(0.22,1,0.36,1);';

        viewport.appendChild(trackEl);
        doc.body.appendChild(viewport);

        const sig = `${input.trackTitle}::${input.lines.length}::${input.lines[0]?.texts[0] ?? ''}`;
        lastTrackSignatureRef.current = sig;
        populateDocPipLines(pipWin, input.lines, input.trackTitle);
        const startIdx = getLeadActiveIndex();
        lastDocPipIdxRef.current = startIdx;
        syncDocPipScroll(pipWin, startIdx);

        pipWin.addEventListener('resize', () => {
          syncDocPipScroll(pipWin, getLeadActiveIndex());
        });

        pipWin.addEventListener('pagehide', () => {
          pipWindowRef.current = null;
          stopLoop();
          setIsOpen(false);
          setEngine(null);
        });

        // 60fps clock tick for Doc-PiP lead-in precision
        const tickDoc = () => {
          if (!pipWindowRef.current) return;
          const idx = getLeadActiveIndex();
          if (idx !== lastDocPipIdxRef.current) {
            lastDocPipIdxRef.current = idx;
            syncDocPipScroll(pipWindowRef.current, idx);
          }
          rafRef.current = window.requestAnimationFrame(tickDoc);
        };
        rafRef.current = window.requestAnimationFrame(tickDoc);

        setIsOpen(true);
        setEngine('doc-pip');
        input.onNotify('已开启跨窗置顶歌词（隐藏浏览器窗口后仍可见）', 'success');
        return;
      } catch {
        // Fall through to Video PiP
      }
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1360;
      canvas.height = 220;
      canvasRef.current = canvas;
      canvasScrollPosRef.current = getLeadActiveIndex();
      drawAnimatedCanvasFrame(canvas);

      const stream = canvas.captureStream(30);
      streamRef.current = stream;

      const video = document.createElement('video') as HTMLVideoElement & {
        webkitSetPresentationMode?: (mode: string) => void;
        webkitSupportsPresentationMode?: (mode: string) => boolean;
      };
      video.muted = true;
      video.playsInline = true;
      video.disableRemotePlayback = true;
      video.srcObject = stream;
      video.style.cssText =
        'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;bottom:0;right:0;';
      document.body.appendChild(video);
      videoRef.current = video;

      await video.play();

      video.addEventListener('leavepictureinpicture', () => {
        void close();
      });

      if (typeof video.requestPictureInPicture === 'function') {
        await video.requestPictureInPicture();
      } else if (
        typeof video.webkitSupportsPresentationMode === 'function' &&
        video.webkitSupportsPresentationMode('picture-in-picture') &&
        typeof video.webkitSetPresentationMode === 'function'
      ) {
        video.webkitSetPresentationMode('picture-in-picture');
      } else {
        throw new Error('PiP unsupported');
      }

      let lastDraw = 0;
      const animate = (now: number) => {
        if (canvasRef.current && now - lastDraw >= 32) {
          drawAnimatedCanvasFrame(canvasRef.current);
          lastDraw = now;
        }
        rafRef.current = window.requestAnimationFrame(animate);
      };
      rafRef.current = window.requestAnimationFrame(animate);

      setIsOpen(true);
      setEngine('video-pip');
      input.onNotify('已开启跨窗画中画歌词（浏览器会附加系统边框；新标签页打开更简洁）', 'success');
    } catch {
      await close();
      input.onNotify('当前窗口限制了跨窗置顶权限，请在新标签页打开后重试', 'warning');
    }
  }, [
    input,
    getLeadActiveIndex,
    populateDocPipLines,
    syncDocPipScroll,
    drawAnimatedCanvasFrame,
    stopLoop,
    close,
  ]);

  const toggle = useCallback(() => {
    if (isOpen) {
      void close();
    } else {
      void open();
    }
  }, [isOpen, close, open]);

  // Repopulate Doc-PiP list whenever track changes
  useEffect(() => {
    if (!isOpen || engine !== 'doc-pip' || !pipWindowRef.current) return;
    const sig = `${input.trackTitle}::${input.lines.length}::${input.lines[0]?.texts[0] ?? ''}`;
    if (sig !== lastTrackSignatureRef.current) {
      lastTrackSignatureRef.current = sig;
      populateDocPipLines(pipWindowRef.current, input.lines, input.trackTitle);
      const idx = getLeadActiveIndex();
      lastDocPipIdxRef.current = idx;
      syncDocPipScroll(pipWindowRef.current, idx);
    }
  }, [isOpen, engine, input.trackTitle, input.lines, populateDocPipLines, getLeadActiveIndex, syncDocPipScroll]);

  useEffect(() => {
    return () => {
      void close();
    };
  }, [close]);

  return {
    isPipLyricsOpen: isOpen,
    togglePipLyrics: toggle,
    closePipLyrics: close,
  };
}
