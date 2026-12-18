import {AudioFormat} from '../types/music';

export interface ExtractedAudioTags {
  title?: string;
  artist?: string;
  album?: string;
  lyrics?: string;
  coverBlob?: Blob;
  duration?: number;
}

export const SUPPORTED_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'flac',
  'wav',
  'm4a',
  'aac',
  'ogg',
  'opus',
  'alac',
  'caf',
]);

export function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

export function isSupportedAudioFile(fileName: string): boolean {
  if (fileName.startsWith('._') || fileName.startsWith('.')) return false;
  return SUPPORTED_AUDIO_EXTENSIONS.has(getExtension(fileName));
}

export function isLyricFile(fileName: string): boolean {
  if (fileName.startsWith('._') || fileName.startsWith('.')) return false;
  return getExtension(fileName) === 'lrc';
}

export function detectAudioFormat(fileName: string): AudioFormat {
  const ext = getExtension(fileName).toUpperCase();
  switch (ext) {
    case 'MP3':
    case 'FLAC':
    case 'WAV':
    case 'M4A':
    case 'AAC':
    case 'OGG':
    case 'OPUS':
    case 'ALAC':
      return ext;
    default:
      return 'AUDIO';
  }
}

export function stripExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx > 0 ? fileName.slice(0, idx) : fileName;
}

/**
 * Fallback metadata extraction from filename and folder hierarchy.
 * Handles patterns like "01 - Artist - Title.flac" or "Artist - Title.mp3".
 */
export function inferMetaFromPath(fileName: string, folderPath: string): {
  title: string;
  artist: string;
  album: string;
} {
  const base = stripExtension(fileName).trim();
  const cleanedTrackPrefix = base.replace(/^\d{1,3}[\s._-]+/, '').trim();
  const parts = cleanedTrackPrefix.split(/\s+-\s+/);

  const folders = folderPath.split('/').filter(Boolean);
  const lastFolder = folders[folders.length - 1] || '本地曲库';
  const parentFolder = folders.length >= 2 ? folders[folders.length - 2] : '';

  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || parentFolder || '未知艺术家',
      title: parts.slice(1).join(' - ').trim() || cleanedTrackPrefix,
      album: lastFolder,
    };
  }

  return {
    title: cleanedTrackPrefix || base,
    artist: parentFolder || '未知艺术家',
    album: lastFolder,
  };
}

function decodeTextWithEncoding(bytes: Uint8Array, encoding: number): string {
  if (bytes.length === 0) return '';
  if (encoding === 0) {
    // ISO-8859-1 or GBK for Chinese legacy ID3 tags
    try {
      return new TextDecoder('utf-8', {fatal: true}).decode(bytes).replace(/\0+$/, '').trim();
    } catch {
      try {
        return new TextDecoder('gb18030').decode(bytes).replace(/\0+$/, '').trim();
      } catch {
        return new TextDecoder('iso-8859-1').decode(bytes).replace(/\0+$/, '').trim();
      }
    }
  }
  if (encoding === 1) {
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes.subarray(2)).replace(/\0+$/, '').trim();
    }
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes.subarray(2)).replace(/\0+$/, '').trim();
    }
    return new TextDecoder('utf-16le').decode(bytes).replace(/\0+$/, '').trim();
  }
  if (encoding === 2) {
    return new TextDecoder('utf-16be').decode(bytes).replace(/\0+$/, '').trim();
  }
  return new TextDecoder('utf-8').decode(bytes).replace(/\0+$/, '').trim();
}

function readSyncSafeInt(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

function parseId3v2(buffer: ArrayBuffer): ExtractedAudioTags {
  const result: ExtractedAudioTags = {};
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 10) return result;
  if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return result; // "ID3"

  const view = new DataView(buffer);
  const majorVersion = bytes[3];
  if (majorVersion !== 3 && majorVersion !== 4) return result;

  const tagSize = readSyncSafeInt(view, 6);
  const limit = Math.min(bytes.length, 10 + tagSize);
  let pos = 10;

  // Skip extended header if present
  const flags = bytes[5];
  if ((flags & 0x40) !== 0 && pos + 4 <= limit) {
    const extSize = majorVersion === 4 ? readSyncSafeInt(view, pos) : view.getUint32(pos);
    pos += extSize + (majorVersion === 3 ? 4 : 0);
  }

  while (pos + 10 <= limit) {
    const frameId = String.fromCharCode(
      bytes[pos],
      bytes[pos + 1],
      bytes[pos + 2],
      bytes[pos + 3]
    );
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      majorVersion === 4 ? readSyncSafeInt(view, pos + 4) : view.getUint32(pos + 4);
    if (frameSize <= 0 || pos + 10 + frameSize > bytes.length) break;

    const frameData = bytes.subarray(pos + 10, pos + 10 + frameSize);

    if (frameId === 'TIT2' && frameData.length > 1) {
      result.title = decodeTextWithEncoding(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TPE1' && frameData.length > 1) {
      result.artist = decodeTextWithEncoding(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'TALB' && frameData.length > 1) {
      result.album = decodeTextWithEncoding(frameData.subarray(1), frameData[0]);
    } else if (frameId === 'USLT' && frameData.length > 5 && !result.lyrics) {
      const encoding = frameData[0];
      let idx = 4; // skip encoding + 3-byte language
      const isUtf16 = encoding === 1 || encoding === 2;
      if (isUtf16) {
        while (idx + 1 < frameData.length && !(frameData[idx] === 0 && frameData[idx + 1] === 0)) {
          idx += 2;
        }
        idx += 2;
      } else {
        while (idx < frameData.length && frameData[idx] !== 0) idx++;
        idx += 1;
      }
      if (idx < frameData.length) {
        result.lyrics = decodeTextWithEncoding(frameData.subarray(idx), encoding);
      }
    } else if (frameId === 'APIC' && frameData.length > 16 && !result.coverBlob) {
      const encoding = frameData[0];
      let idx = 1;
      let mimeEnd = idx;
      while (mimeEnd < frameData.length && frameData[mimeEnd] !== 0) mimeEnd++;
      const mime =
        new TextDecoder('ascii').decode(frameData.subarray(idx, mimeEnd)) || 'image/jpeg';
      idx = mimeEnd + 2; // skip null + picture type
      const isUtf16 = encoding === 1 || encoding === 2;
      if (isUtf16) {
        while (idx + 1 < frameData.length && !(frameData[idx] === 0 && frameData[idx + 1] === 0)) {
          idx += 2;
        }
        idx += 2;
      } else {
        while (idx < frameData.length && frameData[idx] !== 0) idx++;
        idx += 1;
      }
      if (idx < frameData.length) {
        const picBytes = frameData.slice(idx);
        result.coverBlob = new Blob([picBytes], {
          type: mime.includes('/') ? mime : 'image/jpeg',
        });
      }
    }

    pos += 10 + frameSize;
  }

  return result;
}

function parseFlac(buffer: ArrayBuffer): ExtractedAudioTags {
  const result: ExtractedAudioTags = {};
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 42) return result;
  // "fLaC"
  if (bytes[0] !== 0x66 || bytes[1] !== 0x4c || bytes[2] !== 0x61 || bytes[3] !== 0x43) {
    return result;
  }

  const view = new DataView(buffer);
  let pos = 4;
  let isLast = false;

  while (!isLast && pos + 4 <= bytes.length) {
    const header = bytes[pos];
    isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
    pos += 4;
    if (pos + blockLen > bytes.length) break;

    if (blockType === 0 && blockLen >= 18) {
      // STREAMINFO for accurate FLAC duration
      const sampleRate =
        (bytes[pos + 10] << 12) | (bytes[pos + 11] << 4) | ((bytes[pos + 12] & 0xf0) >>> 4);
      const totalSamplesHigh = bytes[pos + 13] & 0x0f;
      const totalSamplesLow = view.getUint32(pos + 14);
      const totalSamples = totalSamplesHigh * 0x100000000 + totalSamplesLow;
      if (sampleRate > 0 && totalSamples > 0) {
        result.duration = totalSamples / sampleRate;
      }
    } else if (blockType === 4) {
      // VORBIS_COMMENT (little-endian lengths)
      const blockEnd = pos + blockLen;
      let p = pos;
      if (p + 4 <= blockEnd) {
        const vendorLen = view.getUint32(p, true);
        p += 4;
        if (vendorLen <= blockEnd - p) {
          p += vendorLen;
          if (p + 4 <= blockEnd) {
            const commentCount = view.getUint32(p, true);
            p += 4;
            const utf8 = new TextDecoder('utf-8');
            for (let i = 0; i < commentCount && p + 4 <= blockEnd; i++) {
              const len = view.getUint32(p, true);
              p += 4;
              if (len > blockEnd - p) break;
              const text = utf8.decode(bytes.subarray(p, p + len));
              p += len;
              const eq = text.indexOf('=');
              if (eq > 0) {
                const key = text.slice(0, eq).toUpperCase();
                const val = text.slice(eq + 1).trim();
                if (key === 'TITLE' && !result.title) result.title = val;
                else if (key === 'ARTIST' && !result.artist) result.artist = val;
                else if (key === 'ALBUM' && !result.album) result.album = val;
                else if ((key === 'LYRICS' || key === 'UNSYNCEDLYRICS') && !result.lyrics) {
                  result.lyrics = val;
                }
              }
            }
          }
        }
      }
    } else if (blockType === 6 && !result.coverBlob) {
      // PICTURE block (with strict bounds checks against blockEnd)
      const blockEnd = pos + blockLen;
      let p = pos + 4; // skip picture type
      if (p + 4 <= blockEnd) {
        const mimeLen = view.getUint32(p);
        p += 4;
        if (mimeLen <= blockEnd - p) {
          const mime =
            new TextDecoder('ascii').decode(bytes.subarray(p, p + mimeLen)) || 'image/jpeg';
          p += mimeLen;
          if (p + 4 <= blockEnd) {
            const descLen = view.getUint32(p);
            p += 4;
            if (descLen <= blockEnd - p && 16 <= blockEnd - p - descLen) {
              p += descLen + 16; // skip description + width/height/depth/colors
              if (p + 4 <= blockEnd) {
                const dataLen = view.getUint32(p);
                p += 4;
                if (dataLen > 0 && dataLen <= blockEnd - p) {
                  result.coverBlob = new Blob([bytes.slice(p, p + dataLen)], {type: mime});
                }
              }
            }
          }
        }
      }
    }

    pos += blockLen;
  }

  return result;
}

function parseMp4Atoms(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  result: ExtractedAudioTags
) {
  let pos = start;
  const utf8 = new TextDecoder('utf-8');

  while (pos + 8 <= end) {
    const rawSize = view.getUint32(pos);
    const name = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);

    let boxSize: number;
    let headerSize = 8;
    if (rawSize === 0) {
      boxSize = end - pos;
    } else if (rawSize === 1) {
      if (pos + 16 > end) break;
      const hi = view.getUint32(pos + 8);
      const lo = view.getUint32(pos + 12);
      boxSize = hi * 0x100000000 + lo;
      headerSize = 16;
    } else {
      boxSize = rawSize;
    }

    if (boxSize < headerSize || pos + boxSize > end) break;
    const bodyStart = pos + headerSize;
    const boxEnd = pos + boxSize;

    if (name === 'moov' || name === 'udta' || name === 'ilst') {
      parseMp4Atoms(bytes, view, bodyStart, boxEnd, result);
    } else if (name === 'meta') {
      // meta box has 4-byte version/flags header before child atoms
      if (bodyStart + 4 <= boxEnd) {
        parseMp4Atoms(bytes, view, bodyStart + 4, boxEnd, result);
      }
    } else if (
      name === '\u00a9nam' ||
      name === '\u00a9ART' ||
      name === '\u00a9alb' ||
      name === '\u00a9lyr' ||
      name === 'covr'
    ) {
      // Find nested 'data' atom
      let inner = bodyStart;
      while (inner + 16 <= boxEnd) {
        const innerSize = view.getUint32(inner);
        if (innerSize < 16 || inner + innerSize > boxEnd) break;
        const innerName = String.fromCharCode(
          bytes[inner + 4],
          bytes[inner + 5],
          bytes[inner + 6],
          bytes[inner + 7]
        );
        if (innerName === 'data') {
          const typeIndicator = view.getUint32(inner + 8);
          const payload = bytes.subarray(inner + 16, inner + innerSize);
          if (name === 'covr' && !result.coverBlob) {
            const mime = typeIndicator === 14 ? 'image/png' : 'image/jpeg';
            result.coverBlob = new Blob([bytes.slice(inner + 16, inner + innerSize)], {type: mime});
          } else {
            const val = utf8.decode(payload).trim();
            if (name === '\u00a9nam' && !result.title) result.title = val;
            else if (name === '\u00a9ART' && !result.artist) result.artist = val;
            else if (name === '\u00a9alb' && !result.album) result.album = val;
            else if (name === '\u00a9lyr' && !result.lyrics) result.lyrics = val;
          }
          break;
        }
        inner += innerSize;
      }
    }

    pos = boxEnd;
  }
}

function parseM4a(buffer: ArrayBuffer): ExtractedAudioTags {
  const result: ExtractedAudioTags = {};
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 16) return result;
  const view = new DataView(buffer);
  parseMp4Atoms(bytes, view, 0, bytes.length, result);
  return result;
}

function parseWavDuration(buffer: ArrayBuffer): number | undefined {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 12) return undefined;
  const riff = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const wave = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
  if (riff !== 'RIFF' || wave !== 'WAVE') return undefined;

  const view = new DataView(buffer);
  let byteRate = 0;
  let dataSize: number | null = null;
  let pos = 12;

  while (pos + 8 <= bytes.length) {
    const chunkId = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
    const chunkSize = view.getUint32(pos + 4, true);
    const chunkDataStart = pos + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && chunkDataStart + 12 <= bytes.length) {
      byteRate = view.getUint32(chunkDataStart + 8, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      if (byteRate > 0) return dataSize / byteRate;
    }

    const paddedSize = chunkSize + (chunkSize % 2);
    if (chunkDataStart + paddedSize <= pos) break;
    pos = chunkDataStart + paddedSize;
  }

  if (byteRate > 0 && dataSize !== null) {
    return dataSize / byteRate;
  }
  return undefined;
}

/**
 * Extracts embedded tags (title, artist, album, lyrics, cover) from the first chunk of a local audio file
 * without loading entire huge FLAC/WAV files into memory.
 */
export async function extractAudioTags(file: File, format: AudioFormat): Promise<ExtractedAudioTags> {
  try {
    // Read header slice (up to 1.5MB for cover art & tags; M4A moov may be at head or tail)
    const sliceLimit = Math.min(file.size, 1_500_000);
    const headBuffer = await file.slice(0, sliceLimit).arrayBuffer();

    if (format === 'MP3') {
      return parseId3v2(headBuffer);
    }
    if (format === 'FLAC') {
      return parseFlac(headBuffer);
    }
    if (format === 'WAV') {
      const duration = parseWavDuration(headBuffer);
      return {duration};
    }
    if (format === 'M4A' || format === 'ALAC' || format === 'AAC') {
      const headTags = parseM4a(headBuffer);
      if (!headTags.title && !headTags.coverBlob && file.size > sliceLimit) {
        // Some M4A files store moov atom at the end of the file
        const tailStart = Math.max(0, file.size - 1_500_000);
        const tailBuffer = await file.slice(tailStart, file.size).arrayBuffer();
        return parseM4a(tailBuffer);
      }
      return headTags;
    }
    return {};
  } catch {
    return {};
  }
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
