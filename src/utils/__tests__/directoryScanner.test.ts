import {describe, expect, it} from 'vitest';
import {TrackMeta} from '../../types/music';
import {
  buildFolderTreeFromTracks,
  collectFolderTrackIds,
  findFolderNode,
  normalizePath,
  scanFromFileList,
  scanFromNativeEntries,
} from '../directoryScanner';

function makeFileWithRelativePath(name: string, relPath: string, size = 1024): File {
  const file = new File([new Uint8Array(size)], name, {lastModified: 1_700_000_000_000});
  Object.defineProperty(file, 'webkitRelativePath', {
    value: relPath,
    configurable: true,
  });
  return file;
}

describe('normalizePath', () => {
  it('normalizes backslashes, duplicate slashes, and leading/trailing slashes', () => {
    expect(normalizePath('\\Music\\\\Rock//01.flac/')).toBe('Music/Rock/01.flac');
    expect(normalizePath('///')).toBe('');
  });
});

describe('scanFromFileList', () => {
  it('extracts shared root directory, pairs same-folder .lrc files, and ignores hidden/unsupported files', () => {
    const files = [
      makeFileWithRelativePath('01.flac', 'MyMusic/AlbumA/01.flac', 2048),
      makeFileWithRelativePath('01.lrc', 'MyMusic/AlbumA/01.lrc', 120),
      makeFileWithRelativePath('._01.flac', 'MyMusic/AlbumA/._01.flac', 64),
      makeFileWithRelativePath('cover.jpg', 'MyMusic/AlbumA/cover.jpg', 500),
    ];

    const result = scanFromFileList(files);
    expect(result.rootName).toBe('MyMusic');
    expect(result.audioFiles).toHaveLength(1);
    expect(result.audioFiles[0]).toMatchObject({
      relativePath: 'AlbumA/01.flac',
      folderPath: 'AlbumA',
      fileName: '01.flac',
      format: 'FLAC',
      lyricPath: 'AlbumA/01.lrc',
    });
    expect(result.lyricMap.has('AlbumA/01.lrc')).toBe(true);
  });
});

describe('scanFromNativeEntries', () => {
  it('preserves native absolute paths for audio and matched lyrics', () => {
    const result = scanFromNativeEntries('本机 HexRiff 目录', [
      {
        relativePath: 'Jazz/Blue.mp3',
        absolutePath: '/var/mobile/Documents/Jazz/Blue.mp3',
        fileName: 'Blue.mp3',
        size: 3000,
        lastModified: 1000,
        isLyric: false,
      },
      {
        relativePath: 'Jazz/Blue.lrc',
        absolutePath: '/var/mobile/Documents/Jazz/Blue.lrc',
        fileName: 'Blue.lrc',
        size: 100,
        lastModified: 1000,
        isLyric: true,
      },
    ]);

    expect(result.sourceKind).toBe('tauri-native');
    expect(result.audioFiles).toHaveLength(1);
    expect(result.audioFiles[0].nativePath).toBe('/var/mobile/Documents/Jazz/Blue.mp3');
    expect(result.audioFiles[0].nativeLyricPath).toBe('/var/mobile/Documents/Jazz/Blue.lrc');
  });
});

describe('buildFolderTreeFromTracks', () => {
  it('preserves explicit empty folderPaths and computes recursive counts and sizes', () => {
    const tracks: TrackMeta[] = [
      {
        id: 'Rock/CD1/01.flac',
        relativePath: 'Rock/CD1/01.flac',
        folderPath: 'Rock/CD1',
        fileName: '01.flac',
        title: '01',
        artist: 'A',
        album: 'CD1',
        format: 'FLAC',
        size: 1000,
        duration: 180,
      },
      {
        id: 'Rock/CD2/02.flac',
        relativePath: 'Rock/CD2/02.flac',
        folderPath: 'Rock/CD2',
        fileName: '02.flac',
        title: '02',
        artist: 'A',
        album: 'CD2',
        format: 'FLAC',
        size: 2500,
        duration: 210,
      },
    ];

    const root = buildFolderTreeFromTracks('本地曲库', tracks, ['Rock/EmptyAlbum']);
    expect(root.totalTrackCount).toBe(2);
    expect(root.totalSize).toBe(3500);

    const emptyNode = findFolderNode(root, 'Rock/EmptyAlbum');
    expect(emptyNode).not.toBeNull();
    expect(emptyNode?.totalTrackCount).toBe(0);

    const rockNode = findFolderNode(root, 'Rock');
    expect(rockNode).not.toBeNull();
    expect(collectFolderTrackIds(rockNode!, false)).toEqual([]);
    expect(collectFolderTrackIds(rockNode!, true)).toEqual([
      'Rock/CD1/01.flac',
      'Rock/CD2/02.flac',
    ]);
  });
});
