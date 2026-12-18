import {describe, expect, it} from 'vitest';
import {appendToShuffledQueue} from '../usePlaybackQueue';

describe('appendToShuffledQueue', () => {
  it('rebuilds full shuffled queue instead of collapsing when shuffledIds is empty in shuffle mode', () => {
    const prevQueue = ['a', 'b', 'c'];
    const result = appendToShuffledQueue([], prevQueue, ['d'], 'shuffle', 'b');

    expect(result).toHaveLength(4);
    expect(new Set(result)).toEqual(new Set(['a', 'b', 'c', 'd']));
    expect(result[0]).toBe('b');
  });

  it('keeps shuffledIds empty when not in shuffle mode and shuffledIds was empty', () => {
    const result = appendToShuffledQueue([], ['a', 'b'], ['c'], 'repeat-all', 'a');
    expect(result).toEqual([]);
  });

  it('appends only deduplicated new tracks when shuffledIds already exists', () => {
    const prevShuf = ['c', 'a', 'b'];
    const result = appendToShuffledQueue(prevShuf, ['a', 'b', 'c'], ['b', 'd', 'e'], 'shuffle');

    expect(result.slice(0, 3)).toEqual(['c', 'a', 'b']);
    expect(result.slice(3)).toEqual(['d', 'e']);
  });

  it('returns the exact same reference when there are no new tracks to add', () => {
    const prevShuf = ['a', 'b'];
    const result = appendToShuffledQueue(prevShuf, ['a', 'b'], ['a', 'b'], 'shuffle');
    expect(result).toBe(prevShuf);
  });
});
