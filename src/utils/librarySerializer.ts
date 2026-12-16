import {AudioFormat, LibraryIndex, Playlist, TrackMeta} from '../types/music';

function escapeXml(value: string): string {
  return value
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
    const format = (node.getAttribute('format') || 'AUDIO') as AudioFormat;
    const size = parseInt(node.getAttribute('size') || '0', 10) || 0;
    const duration = parseFloat(node.getAttribute('duration') || '0') || 0;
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

export function parseLibraryContent(content: string): LibraryIndex {
  const trimmed = content.trim();
  if (trimmed.startsWith('<')) {
    return parseLibraryXml(trimmed);
  }
  const parsed = JSON.parse(trimmed) as Partial<LibraryIndex>;
  if (!parsed || !Array.isArray(parsed.tracks)) {
    throw new Error('JSON 索引文件缺少 tracks 字段，无法导入。');
  }
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    appName: 'HexRiff',
    rootName: parsed.rootName || '本地曲库',
    importedAt: parsed.importedAt || now,
    updatedAt: parsed.updatedAt || now,
    excludedPaths: Array.isArray(parsed.excludedPaths) ? parsed.excludedPaths : [],
    folderPaths: Array.isArray(parsed.folderPaths) ? parsed.folderPaths : undefined,
    tracks: parsed.tracks,
    playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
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
