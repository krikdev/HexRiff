/**
 * Lightweight dominant-color extractor for album artwork ambient glow.
 * Samples an offscreen 16x16 canvas and caches results per URL.
 */

const colorCache = new Map<string, string>();
const MAX_CACHE = 120;

export async function extractCoverGlowRgb(coverUrl: string | null): Promise<string | null> {
  if (!coverUrl) return null;
  const cached = colorCache.get(coverUrl);
  if (cached) {
    // Refresh LRU order on cache hit
    colorCache.delete(coverUrl);
    colorCache.set(coverUrl, cached);
    return cached;
  }

  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (rgb: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      img.onload = null;
      img.onerror = null;
      resolve(rgb);
    };
    const timeoutId = window.setTimeout(() => finish(null), 5000);

    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const size = 16;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const {data} = ctx.getImageData(0, 0, size, size);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let weightSum = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 180) continue;

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;

          // Favor mid-luminance saturated pixels over pure white/black borders
          if (lum < 0.08 || lum > 0.92) continue;
          const w = 0.25 + sat * 1.8;
          rSum += r * w;
          gSum += g * w;
          bSum += b * w;
          weightSum += w;
        }

        if (weightSum <= 0) {
          finish(null);
          return;
        }

        // Clamp luminance into a tasteful low-key range for dark ambient glow
        let r = Math.round(rSum / weightSum);
        let g = Math.round(gSum / weightSum);
        let b = Math.round(bSum / weightSum);

        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        if (lum < 72 && lum > 1) {
          const scale = 72 / lum;
          r = Math.min(220, Math.round(r * scale));
          g = Math.min(220, Math.round(g * scale));
          b = Math.min(220, Math.round(b * scale));
        }

        const rgb = `${r}, ${g}, ${b}`;
        if (colorCache.size >= MAX_CACHE) {
          const firstKey = colorCache.keys().next().value;
          if (firstKey) colorCache.delete(firstKey);
        }
        colorCache.set(coverUrl, rgb);
        finish(rgb);
      } catch {
        finish(null);
      }
    };
    img.onerror = () => finish(null);
    img.src = coverUrl;
  });
}
