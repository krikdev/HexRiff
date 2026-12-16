import {LyricLine, ParsedLyrics} from '../types/music';

/**
 * Decode text buffer supporting UTF-8 (with or without BOM) and fallback to GB18030/GBK
 * for legacy Chinese .lrc files.
 */
export function decodeLyricBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // UTF-16 LE / BE BOM check
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }
  try {
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gb18030').decode(bytes);
    } catch {
      try {
        return new TextDecoder('gbk').decode(bytes);
      } catch {
        return new TextDecoder('utf-8').decode(bytes);
      }
    }
  }
}

const TIME_TAG_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_TAG_REGEX = /^\[offset:\s*([+-]?\d+)\s*\]$/i;
const META_TAG_REGEX = /^\[(ti|ar|al|by|re|ve|length):.*\]$/i;

/**
 * Parse LRC formatted lyrics or plain unsynced lyrics.
 * Supports multiple timestamps per line and groups identical timestamps (e.g. bilingual lyrics).
 */
export function parseLrc(rawText: string, sourceLabel: string): ParsedLyrics {
  const normalized = rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return {lines: [], isSynced: false, sourceLabel, rawText: ''};
  }

  let offsetSeconds = 0;
  const rawLines = normalized.split('\n');
  const timedEntries: Array<{time: number; text: string}> = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_TAG_REGEX);
    if (offsetMatch) {
      offsetSeconds = parseInt(offsetMatch[1], 10) / 1000;
      continue;
    }

    if (META_TAG_REGEX.test(trimmed)) {
      continue;
    }

    const timestamps: number[] = [];
    TIME_TAG_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = TIME_TAG_REGEX.exec(trimmed)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fracStr = match[3] || '0';
      let frac = 0;
      if (fracStr.length === 1) frac = parseInt(fracStr, 10) / 10;
      else if (fracStr.length === 2) frac = parseInt(fracStr, 10) / 100;
      else frac = parseInt(fracStr, 10) / 1000;

      const time = Math.max(0, minutes * 60 + seconds + frac + offsetSeconds);
      timestamps.push(time);
    }

    if (timestamps.length > 0) {
      const content = trimmed.replace(TIME_TAG_REGEX, '').trim();
      for (const t of timestamps) {
        if (content.length > 0) {
          timedEntries.push({time: t, text: content});
        }
      }
    }
  }

  if (timedEntries.length === 0) {
    // Plain unsynced lyrics
    const plainLines: LyricLine[] = rawLines
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !META_TAG_REGEX.test(l))
      .map((l) => ({time: -1, texts: [l]}));
    return {
      lines: plainLines,
      isSynced: false,
      sourceLabel,
      rawText: normalized,
    };
  }

  timedEntries.sort((a, b) => a.time - b.time);

  // Merge entries sharing nearly identical timestamps (bilingual lyrics)
  const grouped: LyricLine[] = [];
  for (const entry of timedEntries) {
    const last = grouped[grouped.length - 1];
    if (last && Math.abs(last.time - entry.time) < 0.05) {
      if (!last.texts.includes(entry.text)) {
        last.texts.push(entry.text);
      }
    } else {
      grouped.push({time: entry.time, texts: [entry.text]});
    }
  }

  return {
    lines: grouped,
    isSynced: true,
    sourceLabel,
    rawText: normalized,
  };
}

/**
 * Binary search for active lyric index at current playback time.
 */
export function findActiveLyricIndex(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1;
  if (currentTime < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time <= currentTime + 0.12) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}
