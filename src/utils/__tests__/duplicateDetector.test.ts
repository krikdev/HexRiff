import {describe, expect, it} from 'vitest';
import {LibraryIndex, ScanFileEntry, ScanResult, TrackMeta} from '../../types/music';
import {detectDirectoryDuplicates} from '../duplicateDetector';

function makeTrack(
  relativePath: string,
  size: number,
  lastModified = 1_700_000_000_000
): TrackMeta {
  const slash = relativePath.lastIndexOf('/');
  const folderPath = slash > 0 ? relativePath.slice(0, slash) : '';
  const fileName = slash >= 0 ? relativePath.slice(slash + 1) : relativePath;
  return {
    id: relativePath,
    relativePath,
    folderPath,
    fileName,
    title: fileName,
    artist: 'Artist',
    album: 'Album',
    format: 'FLAC',
    size,
    duration: 200,
    lastModified,
  };
}

function makeScanEntry(
  relativePath: string,
  size: number,
  lastModified = 1_700_000_000_000
): ScanFileEntry {
  const slash = relativePath.lastIndexOf('/');
  const folderPath = slash > 0 ? relativePath.slice(0, slash) : '';
  const fileName = slash >= 0 ? relativePath.slice(slash + 1) : relativePath;
  return {
    relativePath,
    folderPath,
    fileName,
    size,
    lastModified,
    format: 'FLAC',
  };
}

function makeScanResult(
  rootName: string,
  audioFiles: ScanFileEntry[],
  rootHandle?: FileSystemDirectoryHandle
): ScanResult {
  return {
    rootName,
    rootHandle,
    tree: {path: '', name: rootName, type: 'folder', size: 0, children: []},
    audioFiles,
    lyricMap: new Map(),
    sourceKind: rootHandle ? 'fs-access' : 'file-input',
  };
}

function makeLibrary(tracks: TrackMeta[]): LibraryIndex {
  return {
    schemaVersion: 1,
    appName: 'HexRiff',
    rootName: '本地曲库',
    importedAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    excludedPaths: [],
    tracks,
    playlists: [],
  };
}

describe('detectDirectoryDuplicates', () => {
  it('returns none when existing library is null or empty', async () => {
    const scan = makeScanResult('Rock', [makeScanEntry('01.flac', 5000)]);
    const report = await detectDirectoryDuplicates(scan, null, {});
    expect(report.kind).toBe('none');
    expect(report.effectiveRootName).toBe('Rock');
    expect(report.duplicateEntryPaths.size).toBe(0);
  });

  it('detects re-importing the same top-level folder as same-root and fully duplicate', async () => {
    const library = makeLibrary([
      makeTrack('华语/周杰伦/晴天.flac', 40_000),
      makeTrack('华语/周杰伦/七里香.flac', 42_000),
    ]);
    const scan = makeScanResult('华语', [
      makeScanEntry('周杰伦/晴天.flac', 40_000),
      makeScanEntry('周杰伦/七里香.flac', 42_000),
    ]);

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('same-root');
    expect(report.matchedExistingPath).toBe('华语');
    expect(report.isFullyDuplicate).toBe(true);
    expect(report.duplicateEntryPaths.size).toBe(2);
  });

  it('detects re-importing an already-imported nested subfolder', async () => {
    const library = makeLibrary([
      makeTrack('华语/周杰伦/晴天.flac', 40_000),
      makeTrack('华语/林俊杰/江南.flac', 38_000),
    ]);
    const scan = makeScanResult('周杰伦', [
      makeScanEntry('晴天.flac', 40_000),
      makeScanEntry('新歌.flac', 35_000),
    ]);

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('existing-subfolder');
    expect(report.matchedExistingPath).toBe('华语/周杰伦');
    expect(report.isFullyDuplicate).toBe(false);
    expect(report.duplicateEntryPaths.has('晴天.flac')).toBe(true);
    expect(report.duplicateEntryPaths.has('新歌.flac')).toBe(false);
  });

  it('detects importing a parent folder that contains an already-imported top-level folder', async () => {
    const library = makeLibrary([makeTrack('Metallica/Master.flac', 90_000)]);
    const scan = makeScanResult('Metal', [
      makeScanEntry('Metallica/Master.flac', 90_000),
      makeScanEntry('Slayer/Reign.flac', 85_000),
    ]);

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('contains-existing');
    expect(report.matchedExistingPath).toBe('Metallica');
    expect(report.duplicateEntryPaths.has('Metallica/Master.flac')).toBe(true);
    expect(report.duplicateEntryPaths.has('Slayer/Reign.flac')).toBe(false);
  });

  it('allows same-named folder at a different path with different contents by disambiguating name', async () => {
    const library = makeLibrary([makeTrack('精选/A.flac', 11_000)]);
    const scan = makeScanResult('精选', [makeScanEntry('B.flac', 22_000)]);

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('none');
    expect(report.isFullyDuplicate).toBe(false);
    expect(report.duplicateEntryPaths.size).toBe(0);
    expect(report.effectiveRootName).toBe('精选 (2)');
  });

  it('detects individual file fingerprint overlap in a differently named folder', async () => {
    const library = makeLibrary([makeTrack('专辑A/Song.flac', 55_000)]);
    const scan = makeScanResult('合集B', [
      makeScanEntry('Song.flac', 55_000),
      makeScanEntry('Unique.flac', 66_000),
    ]);

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('partial-files');
    expect(report.duplicateEntryPaths.has('Song.flac')).toBe(true);
    expect(report.duplicateEntryPaths.has('Unique.flac')).toBe(false);
  });

  it('uses OS-level FileSystemDirectoryHandle identity when rootHandle matches saved handle', async () => {
    const library = makeLibrary([makeTrack('Live/Track1.flac', 12_345)]);
    const fakeSavedHandle = {
      name: 'Live',
      isSameEntry: async () => true,
      resolve: async () => null,
    } as unknown as FileSystemDirectoryHandle;
    const fakeIncomingHandle = {
      name: 'Live',
      isSameEntry: async () => true,
      resolve: async () => null,
    } as unknown as FileSystemDirectoryHandle;

    const scan = makeScanResult('Live', [makeScanEntry('Track1.flac', 12_345)], fakeIncomingHandle);
    const report = await detectDirectoryDuplicates(scan, library, {Live: fakeSavedHandle});
    expect(report.kind).toBe('same-root');
    expect(report.matchedExistingPath).toBe('Live');
    expect(report.isFullyDuplicate).toBe(true);
  });

  it('skips root name disambiguation for tauri-native multi-folder selections', async () => {
    const library = makeLibrary([makeTrack('音乐库/Old/A.flac', 10_000)]);
    const scan: ScanResult = {
      ...makeScanResult('音乐库', [makeScanEntry('NewAlbum/B.flac', 20_000)]),
      sourceKind: 'tauri-native',
    };

    const report = await detectDirectoryDuplicates(scan, library, {});
    expect(report.kind).toBe('none');
    expect(report.effectiveRootName).toBe('音乐库');
  });
});
