import {describe, expect, it} from 'vitest';
import {FolderNode, TrackMeta} from '../../types/music';
import {filterAndSortTracks, filterSubfolders} from '../trackFilterSort';

function makeTrack(overrides: Partial<TrackMeta>): TrackMeta {
  return {
    id: 'a/song.flac',
    relativePath: 'a/song.flac',
    folderPath: 'a',
    fileName: 'song.flac',
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    format: 'FLAC',
    size: 1000,
    duration: 180,
    lastModified: 1700000000000,
    ...overrides,
  };
}

describe('trackFilterSort', () => {
  const t1 = makeTrack({
    id: '1',
    title: 'Track 2',
    artist: 'Beta',
    album: 'Alpha',
    fileName: '02_metal.flac',
    format: 'FLAC',
    size: 5000,
    duration: 240,
  });
  const t2 = makeTrack({
    id: '2',
    title: 'Track 10',
    artist: 'Alpha',
    album: 'Gamma',
    fileName: '10_ballad.mp3',
    format: 'MP3',
    size: 2000,
    duration: 120,
  });
  const t3 = makeTrack({
    id: '3',
    title: 'Track 1',
    artist: 'Gamma',
    album: 'Beta',
    fileName: '01_intro.wav',
    format: 'WAV',
    size: 9000,
    duration: 60,
  });

  it('filters subfolders case-insensitively', () => {
    const children: FolderNode[] = [
      {
        name: 'Metallica',
        path: 'Metallica',
        parentPath: '',
        trackIds: [],
        totalTrackCount: 3,
        totalSize: 0,
        children: [],
      },
      {
        name: 'Jazz Classics',
        path: 'Jazz Classics',
        parentPath: '',
        trackIds: [],
        totalTrackCount: 2,
        totalSize: 0,
        children: [],
      },
    ];
    expect(filterSubfolders(children, '')).toHaveLength(2);
    expect(filterSubfolders(children, '  metal ').map((c) => c.name)).toEqual(['Metallica']);
  });

  it('uses recursive pool when searching and direct tracks when query is empty', () => {
    const direct = [t1];
    const recursive = [t1, t2, t3];
    expect(filterAndSortTracks(direct, recursive, '', 'default', 'asc').map((t) => t.id)).toEqual([
      '1',
    ]);
    expect(
      filterAndSortTracks(direct, recursive, 'ballad', 'default', 'asc').map((t) => t.id)
    ).toEqual(['2']);
  });

  it('sorts tracks across default, title (numeric), artist, format, size, and duration', () => {
    const list = [t1, t2, t3];

    expect(filterAndSortTracks(list, null, '', 'default', 'desc').map((t) => t.id)).toEqual([
      '3',
      '2',
      '1',
    ]);
    // Numeric natural sort: Track 1 < Track 2 < Track 10
    expect(filterAndSortTracks(list, null, '', 'title', 'asc').map((t) => t.id)).toEqual([
      '3',
      '1',
      '2',
    ]);
    expect(filterAndSortTracks(list, null, '', 'artist', 'asc').map((t) => t.id)).toEqual([
      '2',
      '1',
      '3',
    ]);
    expect(filterAndSortTracks(list, null, '', 'format', 'asc').map((t) => t.id)).toEqual([
      '1',
      '2',
      '3',
    ]);
    expect(filterAndSortTracks(list, null, '', 'size', 'desc').map((t) => t.id)).toEqual([
      '3',
      '1',
      '2',
    ]);
    expect(filterAndSortTracks(list, null, '', 'duration', 'asc').map((t) => t.id)).toEqual([
      '3',
      '2',
      '1',
    ]);
  });
});
