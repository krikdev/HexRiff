import {describe, expect, it} from 'vitest';
import {LibraryIndex} from '../../types/music';
import {
  parseLibraryContent,
  parseLibraryXml,
  serializeLibraryToJson,
  serializeLibraryToXml,
} from '../librarySerializer';

function sampleLibrary(): LibraryIndex {
  return {
    schemaVersion: 1,
    appName: 'HexRiff',
    rootName: '本地曲库',
    importedAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-02T12:00:00.000Z',
    excludedPaths: ['摇滚/试听版'],
    folderPaths: ['摇滚', '摇滚/空目录'],
    tracks: [
      {
        id: '摇滚/Classic/Track & Roll.flac',
        relativePath: '摇滚/Classic/Track & Roll.flac',
        folderPath: '摇滚/Classic',
        fileName: 'Track & Roll.flac',
        title: 'Track & <Roll>',
        artist: 'Band "A"',
        album: "Greatest 'Hits'",
        format: 'FLAC',
        size: 32_000_000,
        duration: 245.5,
        lyricPath: '摇滚/Classic/Track & Roll.lrc',
        inlineLyrics: '[00:01.00]Hello',
        lyricOffsetSec: -0.4,
      },
    ],
    playlists: [
      {
        id: 'pl_1',
        name: '深夜歌单',
        description: '精选',
        createdAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-02T12:00:00.000Z',
        trackIds: ['摇滚/Classic/Track & Roll.flac'],
      },
    ],
  };
}

describe('librarySerializer XML', () => {
  it('round-trips full library metadata including folderPaths, lyricOffset, and XML entities', () => {
    const lib = sampleLibrary();
    const xml = serializeLibraryToXml(lib);
    expect(xml).toContain('<HexRiffLibrary');
    expect(xml).toContain('<FolderPaths>');
    expect(xml).toContain('lyricOffset="-0.40"');

    const restored = parseLibraryContent(xml);
    expect(restored.appName).toBe('HexRiff');
    expect(restored.excludedPaths).toEqual(['摇滚/试听版']);
    expect(restored.folderPaths).toEqual(['摇滚', '摇滚/空目录']);
    expect(restored.tracks).toHaveLength(1);
    expect(restored.tracks[0]).toMatchObject({
      id: '摇滚/Classic/Track & Roll.flac',
      title: 'Track & <Roll>',
      artist: 'Band "A"',
      album: "Greatest 'Hits'",
      format: 'FLAC',
      size: 32_000_000,
      duration: 245.5,
      lyricOffsetSec: -0.4,
    });
    expect(restored.playlists[0].trackIds).toEqual(['摇滚/Classic/Track & Roll.flac']);
  });

  it('strips illegal XML 1.0 control characters so dirty ID3 tags never corrupt exported XML', () => {
    const lib = sampleLibrary();
    lib.tracks[0].title = 'Bad\u0000Title\u0007Here\u001F!';
    const xml = serializeLibraryToXml(lib);
    const parsed = parseLibraryXml(xml);
    expect(parsed.tracks[0].title).toBe('BadTitleHere!');
  });

  it('keeps backward compatibility with legacy <HexRifLibrary> and <FolioLibrary> root tags', () => {
    for (const legacyTag of ['HexRifLibrary', 'FolioLibrary']) {
      const legacyXml = `<?xml version="1.0" encoding="UTF-8"?>
        <${legacyTag} schemaVersion="1" rootName="旧曲库">
          <Tracks>
            <Track id="a.mp3" format="MP3" size="1024" duration="120">
              <RelativePath>a.mp3</RelativePath>
              <FolderPath></FolderPath>
              <FileName>a.mp3</FileName>
              <Title>Legacy Song</Title>
              <Artist>Old Artist</Artist>
              <Album>Old Album</Album>
            </Track>
          </Tracks>
        </${legacyTag}>`;
      const parsed = parseLibraryXml(legacyXml);
      expect(parsed.appName).toBe('HexRiff');
      expect(parsed.rootName).toBe('旧曲库');
      expect(parsed.tracks).toHaveLength(1);
      expect(parsed.tracks[0].title).toBe('Legacy Song');
    }
  });

  it('rejects unrelated XML documents', () => {
    expect(() => parseLibraryXml('<OtherRoot />')).toThrow('不是有效的 HexRiff 媒体库索引');
  });
});

describe('librarySerializer JSON', () => {
  it('round-trips JSON cleanly', () => {
    const lib = sampleLibrary();
    const json = serializeLibraryToJson(lib);
    const parsed = parseLibraryContent(json);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.folderPaths).toEqual(['摇滚', '摇滚/空目录']);
    expect(parsed.playlists).toHaveLength(1);
  });

  it('sanitizes malformed track/playlist entries without crashing', () => {
    const dirtyJson = JSON.stringify({
      rootName: '导入库',
      tracks: [
        null,
        {title: 'missing relativePath'},
        {
          relativePath: 'Pop/Hit.xyz',
          format: 'UNKNOWN_FMT',
          size: -50,
          duration: 'NaN',
        },
      ],
      playlists: [
        {id: 'bad', name: '   '},
        {name: 'Valid List', trackIds: ['Pop/Hit.xyz', 123, '']},
      ],
      excludedPaths: ['skip/me', 42],
    });

    const parsed = parseLibraryContent(dirtyJson);
    expect(parsed.tracks).toHaveLength(1);
    expect(parsed.tracks[0]).toMatchObject({
      id: 'Pop/Hit.xyz',
      relativePath: 'Pop/Hit.xyz',
      folderPath: 'Pop',
      fileName: 'Hit.xyz',
      title: 'Hit.xyz',
      artist: '未知艺术家',
      format: 'AUDIO',
      size: 0,
      duration: 0,
    });
    expect(parsed.playlists).toHaveLength(1);
    expect(parsed.playlists[0].trackIds).toEqual(['Pop/Hit.xyz']);
    expect(parsed.excludedPaths).toEqual(['skip/me']);
  });

  it('throws clear errors on empty, non-object, or tracks-less JSON', () => {
    expect(() => parseLibraryContent('   ')).toThrow();
    expect(() => parseLibraryContent('[]')).toThrow();
    expect(() => parseLibraryContent('{}')).toThrow('缺少 tracks 字段');
    expect(() => parseLibraryContent('{invalid json')).toThrow('格式无效');
  });
});
