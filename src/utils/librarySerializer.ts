import {AudioFormat, LibraryIndex, Playlist, TrackMeta} from '../types/music';

const VALID_AUDIO_FORMATS = new Set<AudioFormat>([
  'MP3',
  'FLAC',
  'WAV',
  'M4A',
  'AAC',
  'OGG',
  'OPUS',
  'ALAC',
  'AUDIO',
]);

function normalizeAudioFormat(value: unknown): AudioFormat {
  if (typeof value === 'string') {
    const upper = value.toUpperCase() as AudioFormat;
    if (VALID_AUDIO_FORMATS.has(upper)) return upper;
  }
  return 'AUDIO';
}

// Strip XML 1.0 forbidden control characters (e.g. NUL bytes from legacy ID3 tags) before escaping
const XML_INVALID_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

function escapeXml(value: string): string {
  return value
    .replace(XML_INVALID_CHARS_REGEX, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function serializeLibraryToJson(library: LibraryIndex): string {
  return JSON.stringify(library, null, 2);
}

export function serializeLibraryToXml(library: LibraryIndex): string {
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(
    `<HexRiffLibrary schemaVersion="${library.schemaVersion}" rootName="${escapeXml(
      library.rootName
    )}" importedAt="${escapeXml(library.importedAt)}" updatedAt="${escapeXml(library.updatedAt)}">`
  );

  lines.push('  <ExcludedPaths>');
  for (const p of library.excludedPaths) {
    lines.push(`    <Path>${escapeXml(p)}</Path>`);
  }
  lines.push('  </ExcludedPaths>');

  if (library.folderPaths && library.folderPaths.length > 0) {
    lines.push('  <FolderPaths>');
    for (const fp of library.folderPaths) {
      lines.push(`    <Folder>${escapeXml(fp)}</Folder>`);
    }
    lines.push('  </FolderPaths>');
  }

  lines.push('  <Tracks>');
  for (const t of library.tracks) {
    const offsetAttr =
      typeof t.lyricOffsetSec === 'number' && t.lyricOffsetSec !== 0
        ? ` lyricOffset="${t.lyricOffsetSec.toFixed(2)}"`
        : '';
    lines.push(
      `    <Track id="${escapeXml(t.id)}" format="${escapeXml(t.format)}" size="${
        t.size || 0
      }" duration="${Number.isFinite(t.duration) ? t.duration.toFixed(2) : 0}"${offsetAttr}>`
    );
    lines.push(`      <RelativePath>${escapeXml(t.relativePath)}</RelativePath>`);
    lines.push(`      <FolderPath>${escapeXml(t.folderPath)}</FolderPath>`);
    lines.push(`      <FileName>${escapeXml(t.fileName)}</FileName>`);
    lines.push(`      <Title>${escapeXml(t.title)}</Title>`);
    lines.push(`      <Artist>${escapeXml(t.artist)}</Artist>`);
    lines.push(`      <Album>${escapeXml(t.album)}</Album>`);
    if (t.lyricPath) {
      lines.push(`      <LyricPath>${escapeXml(t.lyricPath)}</LyricPath>`);
    }
    if (t.inlineLyrics) {
      lines.push(`      <InlineLyrics>${escapeXml(t.inlineLyrics)}</InlineLyrics>`);
    }
    if (t.staticCoverUrl) {
      lines.push(`      <StaticCoverUrl>${escapeXml(t.staticCoverUrl)}</StaticCoverUrl>`);
    }
    lines.push('    </Track>');
  }
  lines.push('  </Tracks>');

  lines.push('  <Playlists>');
  for (const pl of library.playlists) {
    lines.push(
      `    <Playlist id="${escapeXml(pl.id)}" name="${escapeXml(pl.name)}" createdAt="${escapeXml(
        pl.createdAt
      )}" updatedAt="${escapeXml(pl.updatedAt)}">`
    );
    if (pl.description) {
      lines.push(`      <Description>${escapeXml(pl.description)}</Description>`);
    }
    for (const trackId of pl.trackIds) {
      lines.push(`      <TrackRef>${escapeXml(trackId)}</TrackRef>`);
    }
    lines.push('    </Playlist>');
  }
  lines.push('  </Playlists>');

  lines.push('</HexRiffLibrary>');
  return lines.join('\n');
}

function getChildText(parent: Element, tagName: string): string {
  const el = parent.getElementsByTagName(tagName)[0];
  return el?.textContent ?? '';
}

export function parseLibraryXml(xmlText: string): LibraryIndex {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('XML 索引文件格式无效，无法解析。');
  }

  const root = doc.documentElement;
  if (
    !root ||
    (root.tagName !== 'HexRiffLibrary' &&
      root.tagName !== 'HexRifLibrary' &&
      root.tagName !== 'FolioLibrary')
  ) {
    throw new Error('该 XML 文件不是有效的 HexRiff 媒体库索引。');
  }

  const rootName = root.getAttribute('rootName') || '本地曲库';
  const now = new Date().toISOString();
  const importedAt = root.getAttribute('importedAt') || now;
  const updatedAt = root.getAttribute('updatedAt') || now;

  const excludedPaths: string[] = [];
  const excludedContainer = root.getElementsByTagName('ExcludedPaths')[0];
  if (excludedContainer) {
    const pathNodes = excludedContainer.getElementsByTagName('Path');
    for (let i = 0; i < pathNodes.length; i++) {
      const val = pathNodes[i].textContent?.trim();
      if (val) excludedPaths.push(val);
    }
  }

  const folderPaths: string[] = [];
  const foldersContainer = root.getElementsByTagName('FolderPaths')[0];
  if (foldersContainer) {
    const folderNodes = foldersContainer.getElementsByTagName('Folder');
    for (let i = 0; i < folderNodes.length; i++) {
      const val = folderNodes[i].textContent?.trim();
      if (val) folderPaths.push(val);
    }
  }

  const tracks: TrackMeta[] = [];
  const trackNodes = root.getElementsByTagName('Track');
  for (let i = 0; i < trackNodes.length; i++) {
    const node = trackNodes[i];
    const relativePath = getChildText(node, 'RelativePath');
    if (!relativePath) continue;
    const id = node.getAttribute('id') || relativePath;
    const format = normalizeAudioFormat(node.getAttribute('format'));
    const rawSize = parseInt(node.getAttribute('size') || '0', 10);
    const size = Number.isFinite(rawSize) && rawSize > 0 ? rawSize : 0;
    const rawDur = parseFloat(node.getAttribute('duration') || '0');
    const duration = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
    const rawOffset = parseFloat(node.getAttribute('lyricOffset') || '0');
    const lyricOffsetSec = Number.isFinite(rawOffset) && rawOffset !== 0 ? rawOffset : undefined;
    const lyricPath = getChildText(node, 'LyricPath') || undefined;
    const inlineLyrics = getChildText(node, 'InlineLyrics') || undefined;
    const staticCoverUrl = getChildText(node, 'StaticCoverUrl') || undefined;

    tracks.push({
      id,
      relativePath,
      folderPath: getChildText(node, 'FolderPath'),
      fileName: getChildText(node, 'FileName') || relativePath.split('/').pop() || relativePath,
      title: getChildText(node, 'Title') || relativePath,
      artist: getChildText(node, 'Artist') || '未知艺术家',
      album: getChildText(node, 'Album') || '本地曲库',
      format,
      size,
      duration,
      lyricPath,
      inlineLyrics,
      lyricOffsetSec,
      staticCoverUrl,
    });
  }

  const playlists: Playlist[] = [];
  const playlistNodes = root.getElementsByTagName('Playlist');
  for (let i = 0; i < playlistNodes.length; i++) {
    const node = playlistNodes[i];
    const id = node.getAttribute('id') || `pl_${Date.now()}_${i}`;
    const name = node.getAttribute('name') || `歌单 ${i + 1}`;
    const createdAt = node.getAttribute('createdAt') || now;
    const plUpdatedAt = node.getAttribute('updatedAt') || now;
    const description = getChildText(node, 'Description') || undefined;

    const trackIds: string[] = [];
    const refNodes = node.getElementsByTagName('TrackRef');
    for (let j = 0; j < refNodes.length; j++) {
      const ref = refNodes[j].textContent?.trim();
      if (ref) trackIds.push(ref);
    }

    playlists.push({
      id,
      name,
      description,
      createdAt,
      updatedAt: plUpdatedAt,
      trackIds,
    });
  }

  return {
    schemaVersion: 1,
    appName: 'HexRiff',
    rootName,
    importedAt,
    updatedAt,
    excludedPaths,
    folderPaths: folderPaths.length > 0 ? folderPaths : undefined,
    tracks,
    playlists,
  };
}

function sanitizeJsonTrack(raw: unknown): TrackMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const relativePath = typeof obj.relativePath === 'string' ? obj.relativePath.trim() : '';
  if (!relativePath) return null;

  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : relativePath;
  const lastSlash = relativePath.lastIndexOf('/');
  const derivedFolder = lastSlash > 0 ? relativePath.slice(0, lastSlash) : '';
  const derivedFileName = lastSlash >= 0 ? relativePath.slice(lastSlash + 1) : relativePath;

  const size = typeof obj.size === 'number' && Number.isFinite(obj.size) && obj.size > 0 ? obj.size : 0;
  const duration =
    typeof obj.duration === 'number' && Number.isFinite(obj.duration) && obj.duration > 0
      ? obj.duration
      : 0;
  const lyricOffsetSec =
    typeof obj.lyricOffsetSec === 'number' &&
    Number.isFinite(obj.lyricOffsetSec) &&
    obj.lyricOffsetSec !== 0
      ? obj.lyricOffsetSec
      : undefined;
  const lastModified =
    typeof obj.lastModified === 'number' && Number.isFinite(obj.lastModified) && obj.lastModified > 0
      ? obj.lastModified
      : undefined;

  return {
    id,
    relativePath,
    folderPath: typeof obj.folderPath === 'string' ? obj.folderPath : derivedFolder,
    fileName:
      typeof obj.fileName === 'string' && obj.fileName.trim() ? obj.fileName : derivedFileName,
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : derivedFileName,
    artist: typeof obj.artist === 'string' && obj.artist.trim() ? obj.artist : '未知艺术家',
    album: typeof obj.album === 'string' && obj.album.trim() ? obj.album : '本地曲库',
    format: normalizeAudioFormat(obj.format),
    size,
    duration,
    lyricPath: typeof obj.lyricPath === 'string' && obj.lyricPath ? obj.lyricPath : undefined,
    nativePath: typeof obj.nativePath === 'string' && obj.nativePath ? obj.nativePath : undefined,
    nativeLyricPath:
      typeof obj.nativeLyricPath === 'string' && obj.nativeLyricPath
        ? obj.nativeLyricPath
        : undefined,
    inlineLyrics:
      typeof obj.inlineLyrics === 'string' && obj.inlineLyrics ? obj.inlineLyrics : undefined,
    lyricOffsetSec,
    staticCoverUrl:
      typeof obj.staticCoverUrl === 'string' && obj.staticCoverUrl ? obj.staticCoverUrl : undefined,
    lastModified,
  };
}

function sanitizeJsonPlaylist(raw: unknown, index: number, now: string): Playlist | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '';
  if (!name) return null;

  const trackIds = Array.isArray(obj.trackIds)
    ? obj.trackIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
    : [];

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `pl_${Date.now()}_${index}`,
    name,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim()
        : undefined,
    createdAt: typeof obj.createdAt === 'string' && obj.createdAt ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : now,
    trackIds,
  };
}

export function parseLibraryContent(content: string): LibraryIndex {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('索引文件内容为空，无法导入。');
  }
  if (trimmed.startsWith('<')) {
    return parseLibraryXml(trimmed);
  }
  let parsed: Record<string, unknown>;
  try {
    const json: unknown = JSON.parse(trimmed);
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('JSON 索引文件结构无效，无法导入。');
    }
    parsed = json as Record<string, unknown>;
  } catch (err) {
    if (err instanceof Error && err.message.includes('JSON 索引文件')) throw err;
    throw new Error('JSON 索引文件格式无效，无法解析。');
  }

  if (!Array.isArray(parsed.tracks)) {
    throw new Error('JSON 索引文件缺少 tracks 字段，无法导入。');
  }

  const now = new Date().toISOString();
  const tracks: TrackMeta[] = [];
  for (const item of parsed.tracks) {
    const clean = sanitizeJsonTrack(item);
    if (clean) tracks.push(clean);
  }

  const playlists: Playlist[] = [];
  if (Array.isArray(parsed.playlists)) {
    parsed.playlists.forEach((item, i) => {
      const clean = sanitizeJsonPlaylist(item, i, now);
      if (clean) playlists.push(clean);
    });
  }

  const excludedPaths = Array.isArray(parsed.excludedPaths)
    ? parsed.excludedPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : [];

  const folderPaths = Array.isArray(parsed.folderPaths)
    ? parsed.folderPaths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
    : undefined;

  return {
    schemaVersion: 1,
    appName: 'HexRiff',
    rootName:
      typeof parsed.rootName === 'string' && parsed.rootName.trim()
        ? parsed.rootName.trim()
        : '本地曲库',
    importedAt: typeof parsed.importedAt === 'string' && parsed.importedAt ? parsed.importedAt : now,
    updatedAt: typeof parsed.updatedAt === 'string' && parsed.updatedAt ? parsed.updatedAt : now,
    excludedPaths,
    folderPaths: folderPaths && folderPaths.length > 0 ? folderPaths : undefined,
    tracks,
    playlists,
  };
}

export function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], {type: `${mimeType};charset=utf-8`});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
