import {describe, expect, it, vi} from 'vitest';
import {playbackTimeStore} from '../../hooks/usePlaybackTime';
import {RuntimeAudioSource, TrackMeta} from '../../types/music';
import {
  collectAllFolderPathsFromLibrary,
  fisherYatesShuffle,
  resolveAudioSourceFromMaps,
} from '../libraryHelpers';

function makeTrack(overrides: Partial<TrackMeta> = {}): TrackMeta {
  return {
    id: 'Rock/Album/song.flac',
    relativePath: 'Rock/Album/song.flac',
    folderPath: 'Rock/Album',
    fileName: 'song.flac',
    title: 'Song',
    artist: 'Artist',
    album: 'Album',
    format: 'FLAC',
    size: 123456,
    duration: 210,
    lastModified: 1700000000000,
    ...overrides,
  };
}

describe('libraryHelpers', () => {
  it('collects all folder paths and ancestor prefixes without duplicates', () => {
    const tracks = [
      makeTrack({folderPath: 'Rock/2020/Live'}),
      makeTrack({id: 'Jazz/Classic/a.mp3', relativePath: 'Jazz/Classic/a.mp3', folderPath: 'Jazz/Classic'}),
    ];
    const paths = collectAllFolderPathsFromLibrary(tracks, ['EmptyFolder/Sub']);
    expect(new Set(paths)).toEqual(
      new Set([
        'EmptyFolder',
        'EmptyFolder/Sub',
        'Rock',
        'Rock/2020',
        'Rock/2020/Live',
        'Jazz',
        'Jazz/Classic',
      ])
    );
  });

  it('resolves runtime audio source via exact path, stripped top folder, and fileName::size fingerprint', () => {
    const srcExact: RuntimeAudioSource = {kind: 'native-path', path: '/exact.flac'};
    const srcStripped: RuntimeAudioSource = {kind: 'native-path', path: '/stripped.flac'};
    const srcFp: RuntimeAudioSource = {kind: 'native-path', path: '/fingerprint.flac'};

    const track = makeTrack();

    // 1. Exact relativePath match
    expect(
      resolveAudioSourceFromMaps(track, new Map([[track.relativePath, srcExact]]), new Map())
    ).toBe(srcExact);

    // 2. Stripped top-level folder fallback
    expect(
      resolveAudioSourceFromMaps(track, new Map([['Album/song.flac', srcStripped]]), new Map())
    ).toBe(srcStripped);

    // 3. Fingerprint fallback (case-insensitive fileName::size)
    expect(
      resolveAudioSourceFromMaps(
        track,
        new Map(),
        new Map([[`${track.fileName.toLowerCase()}::${track.size}`, srcFp]])
      )
    ).toBe(srcFp);
  });

  it('fisherYatesShuffle preserves anchorId at index 0 and keeps exact permutation', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const shuffled = fisherYatesShuffle(ids, 'c');
    expect(shuffled[0]).toBe('c');
    expect(shuffled.length).toBe(ids.length);
    expect(new Set(shuffled)).toEqual(new Set(ids));
  });
});

describe('playbackTimeStore', () => {
  it('notifies subscribers only when playback time changes and supports unsubscribe', () => {
    const listener = vi.fn();
    playbackTimeStore.setTime(0);
    const unsub = playbackTimeStore.subscribe(listener);

    playbackTimeStore.setTime(12.5);
    expect(playbackTimeStore.getTime()).toBe(12.5);
    expect(listener).toHaveBeenCalledTimes(1);

    // Deduplicated identical timestamp
    playbackTimeStore.setTime(12.5);
    expect(listener).toHaveBeenCalledTimes(1);

    // Invalid NaN/negative values clamped to 0
    playbackTimeStore.setTime(-5);
    expect(playbackTimeStore.getTime()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    playbackTimeStore.setTime(42);
    expect(listener).toHaveBeenCalledTimes(2);
    playbackTimeStore.setTime(0);
  });
});
