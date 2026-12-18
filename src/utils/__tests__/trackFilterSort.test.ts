import {describe, expect, it} from 'vitest';
import {FolderNode, TrackMeta} from '../../types/music';
import {
  filterAndSortTracks,
  filterSubfolders,
  searchGlobalLibrary,
} from '../trackFilterSort';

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

function makeFolder(name: string, path: string, parentPath = ''): FolderNode {
  return {
    name,
    path,
    parentPath,
    trackIds: [],
    totalTrackCount: 3,
    totalSize: 0,
    children: [],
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
    album: 'Gamma Ballad',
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
      makeFolder('Metallica', 'Metallica'),
      makeFolder('Jazz Classics', 'Jazz Classics'),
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

  it('does NOT falsely match hidden fileName track numbers, extensions, or parent folder paths', () => {
    const noiseTracks = [
      makeTrack({
        id: 'noise-filename',
        title: '晴天',
        artist: '周杰伦',
        album: '叶惠美',
        fileName: '18 - 晴天.mp3',
        folderPath: '2018精选/CD1',
      }),
      makeTrack({
        id: 'noise-ext',
        title: '稻香',
        artist: '周杰伦',
        album: '魔杰座',
        fileName: '03. 稻香.mp3',
        folderPath: '2018精选/CD2',
      }),
    ];

    // Searching "18" must NOT match hidden "18 - " filename prefix or "2018精选" folderPath
    expect(filterAndSortTracks(noiseTracks, null, '18', 'default', 'asc')).toEqual([]);
    // Searching "3" or "mp3" must NOT match ".mp3" extension or "03." prefix
    expect(filterAndSortTracks(noiseTracks, null, '3', 'default', 'asc')).toEqual([]);
    expect(filterAndSortTracks(noiseTracks, null, 'mp3', 'default', 'asc')).toEqual([]);

    const globalRes = searchGlobalLibrary(
      noiseTracks,
      [
        makeFolder('2018精选', '2018精选'),
        makeFolder('CD1', '2018精选/CD1', '2018精选'),
        makeFolder('CD2', '2018精选/CD2', '2018精选'),
      ],
      '18'
    );
    expect(globalRes.matchedTracks).toEqual([]);
    expect(globalRes.totalTrackMatches).toBe(0);
    // Folder search should match "2018精选" directly without flooding unrelated child folders CD1/CD2
    expect(globalRes.matchedFolders.map((f) => f.path)).toEqual(['2018精选']);
  });

  it('ranks exact title > title prefix > title substring > artist > album even past 60 items', () => {
    const albumMatches = Array.from({length: 70}, (_, idx) =>
      makeTrack({
        id: `album-${idx}`,
        title: `Live Melody ${String.fromCharCode(65 + (idx % 26))}${String.fromCharCode(65 + Math.floor(idx / 26))}`,
        artist: 'Various',
        album: '2018 Live',
        fileName: `${idx}.flac`,
      })
    );
    const exact = makeTrack({id: 'exact', title: '18', artist: 'One Direction', album: 'Four'});
    const prefix = makeTrack({
      id: 'prefix',
      title: '18 And Life',
      artist: 'Skid Row',
      album: 'Skid Row',
    });
    const substr = makeTrack({
      id: 'substr',
      title: 'Forever 18',
      artist: 'Someone',
      album: 'Classic',
    });
    const artistMatch = makeTrack({
      id: 'artist',
      title: 'Anthem',
      artist: '1876',
      album: 'Debut',
    });

    const all = [...albumMatches, substr, artistMatch, prefix, exact];
    const res = searchGlobalLibrary(all, [], '18', 60);

    expect(res.totalTrackMatches).toBe(74);
    expect(res.matchedTracks).toHaveLength(60);
    expect(res.matchedTracks.slice(0, 4).map((t) => t.id)).toEqual([
      'exact',
      'prefix',
      'substr',
      'artist',
    ]);
  });

  it('supports multi-term search across artist and title', () => {
    const tracks = [
      makeTrack({id: 'a', title: '晴天', artist: '周杰伦', album: '叶惠美'}),
      makeTrack({id: 'b', title: '晴天', artist: '翻唱歌手', album: '翻唱集'}),
    ];
    const res = searchGlobalLibrary(tracks, [], '周杰伦 晴天');
    expect(res.matchedTracks.map((t) => t.id)).toEqual(['a']);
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
