import React, {useEffect, useRef} from 'react';

interface AudioSpectrumProps {
  isPlaying: boolean;
  enabled: boolean;
  getFrequencyData: (target: Uint8Array<ArrayBuffer>) => boolean;
  variant?: 'bar' | 'sheet';
  className?: string;
}

/**
 * Minimalist forged-orange real-time frequency visualizer driven by Web Audio AnalyserNode.
 * Renders subtle flat baseline when paused, and crisp 60fps reactive bars while playing.
 */
export const AudioSpectrum: React.FC<AudioSpectrumProps> = ({
  isPlaying,
  enabled,
  getFrequencyData,
  variant = 'bar',
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const barCount = variant === 'sheet' ? 32 : 24;
    const bins = new Uint8Array(new ArrayBuffer(64));
    const smoothed = new Float32Array(barCount);
    let rafId = 0;

    let cssWidth = Math.max(1, Math.floor(canvas.clientWidth));
    let cssHeight = Math.max(1, Math.floor(canvas.clientHeight));

    const resolveAccentColor = () => {
      const isDark = document.documentElement.classList.contains('dark');
      const computedAccent = getComputedStyle(document.documentElement)
        .getPropertyValue('--accent')
        .trim();
      return computedAccent || (isDark ? '#E85D3F' : '#D94A2B');
    };
    let accentColor = resolveAccentColor();

    const syncCanvasMetrics = (w: number, h: number) => {
      cssWidth = Math.max(1, Math.floor(w));
      cssHeight = Math.max(1, Math.floor(h));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = cssWidth * dpr;
      const targetH = cssHeight * dpr;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };
    syncCanvasMetrics(cssWidth, cssHeight);

    const scheduleRedraw = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      syncCanvasMetrics(entry.contentRect.width, entry.contentRect.height);
      scheduleRedraw();
    });
    ro.observe(canvas);

    const mo = new MutationObserver(() => {
      accentColor = resolveAccentColor();
      scheduleRedraw();
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-color-theme'],
    });

    const renderFrame = (timeMs: number) => {
      rafId = 0;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = cssWidth;
      const height = cssHeight;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const hasLiveFft = isPlaying && getFrequencyData(bins);
      const gap = variant === 'sheet' ? 3 : 2;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);

      for (let i = 0; i < barCount; i++) {
        let targetNorm = 0.08;
        if (isPlaying) {
          if (hasLiveFft) {
            // Focus on musical frequency range (bins 1..40) with gentle emphasis on lows/mids
            const binIdx = Math.min(44, Math.floor(1 + (i / barCount) * 38));
            const raw = bins[binIdx] / 255;
            targetNorm = Math.max(0.08, Math.pow(raw, 1.15));
          } else {
            // Subtle organic fallback pulse when audio plays without Web Audio connection
            const t = timeMs * 0.004;
            const wave =
              0.28 +
              0.22 * Math.sin(t + i * 0.45) +
              0.16 * Math.cos(t * 1.37 - i * 0.31);
            targetNorm = Math.max(0.1, Math.min(0.75, wave));
          }
        }

        // Smooth decay for clean audio hardware meter feel
        const lerp = targetNorm > smoothed[i] ? 0.38 : 0.16;
        smoothed[i] = smoothed[i] + (targetNorm - smoothed[i]) * lerp;

        const barH = Math.max(2, smoothed[i] * height);
        const x = i * (barWidth + gap);
        const y = variant === 'sheet' ? (height - barH) / 2 : height - barH;

        ctx.fillStyle = accentColor;
        ctx.globalAlpha = isPlaying ? 0.42 + smoothed[i] * 0.52 : 0.22;
        ctx.beginPath();
        const radius = Math.min(barWidth / 2, 1.5);
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (isPlaying || smoothed.some((v) => v > 0.1)) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    scheduleRedraw();
    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      ro.disconnect();
      mo.disconnect();
    };
  }, [isPlaying, enabled, getFrequencyData, variant]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`block pointer-events-none ${className}`}
    />
  );
};
