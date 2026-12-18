import {describe, expect, it} from 'vitest';
import {decodeLyricBuffer, findActiveLyricIndex, parseLrc} from '../lrcParser';

describe('decodeLyricBuffer', () => {
  it('decodes UTF-8 text accurately', () => {
    const encoded = new TextEncoder().encode('[00:01.00]晴天 - 周杰伦');
    expect(decodeLyricBuffer(encoded.buffer)).toBe('[00:01.00]晴天 - 周杰伦');
  });

  it('decodes UTF-16 LE with BOM', () => {
    const str = '测试歌词';
    const bytes = new Uint8Array(2 + str.length * 2);
    bytes[0] = 0xff;
    bytes[1] = 0xfe;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      bytes[2 + i * 2] = code & 0xff;
      bytes[2 + i * 2 + 1] = code >> 8;
    }
    expect(decodeLyricBuffer(bytes.buffer)).toBe('测试歌词');
  });

  it('decodes UTF-16 BE with BOM', () => {
    const str = 'AB';
    const bytes = new Uint8Array([0xfe, 0xff, 0x00, 0x41, 0x00, 0x42]);
    expect(decodeLyricBuffer(bytes.buffer)).toBe(str);
  });

  it('falls back to GB18030 for legacy Chinese bytes', () => {
    // "你好" in GB18030/GBK: C4 E3 BA C3
    const bytes = new Uint8Array([0xc4, 0xe3, 0xba, 0xc3]);
    expect(decodeLyricBuffer(bytes.buffer)).toBe('你好');
  });
});

describe('parseLrc', () => {
  it('parses synced lyrics, expands multi-timestamps, skips metadata, and applies offset', () => {
    const raw = [
      '\uFEFF[ti:Test Song]',
      '[ar:HexRiff]',
      '[offset:500]',
      '[00:01.00][00:10.50]Chorus line',
      '[00:05.250]Middle verse',
    ].join('\r\n');

    const parsed = parseLrc(raw, 'test.lrc');
    expect(parsed.isSynced).toBe(true);
    expect(parsed.sourceLabel).toBe('test.lrc');
    expect(parsed.lines).toHaveLength(3);
    expect(parsed.lines[0].time).toBeCloseTo(1.5, 3);
    expect(parsed.lines[0].texts).toEqual(['Chorus line']);
    expect(parsed.lines[1].time).toBeCloseTo(5.75, 3);
    expect(parsed.lines[1].texts).toEqual(['Middle verse']);
    expect(parsed.lines[2].time).toBeCloseTo(11.0, 3);
    expect(parsed.lines[2].texts).toEqual(['Chorus line']);
  });

  it('groups bilingual lines sharing nearly identical timestamps and deduplicates identical lines', () => {
    const raw = [
      '[00:12.00]Hello world',
      '[00:12.02]你好世界',
      '[00:12.02]你好世界',
      '[00:15.00]Next line',
    ].join('\n');

    const parsed = parseLrc(raw, 'bilingual.lrc');
    expect(parsed.isSynced).toBe(true);
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0].texts).toEqual(['Hello world', '你好世界']);
    expect(parsed.lines[1].texts).toEqual(['Next line']);
  });

  it('falls back to plain unsynced lyrics when no timestamps exist', () => {
    const raw = '[ti:Plain]\nFirst line\n\nSecond line';
    const parsed = parseLrc(raw, 'plain.txt');
    expect(parsed.isSynced).toBe(false);
    expect(parsed.lines).toEqual([
      {time: -1, texts: ['First line']},
      {time: -1, texts: ['Second line']},
    ]);
  });

  it('returns empty lines for blank content', () => {
    const parsed = parseLrc('   \n  ', 'empty.lrc');
    expect(parsed.isSynced).toBe(false);
    expect(parsed.lines).toEqual([]);
  });
});

describe('findActiveLyricIndex', () => {
  const lines = [
    {time: 5, texts: ['Line 1']},
    {time: 10, texts: ['Line 2']},
    {time: 20, texts: ['Line 3']},
  ];

  it('returns -1 for empty lines or time before first line', () => {
    expect(findActiveLyricIndex([], 10)).toBe(-1);
    expect(findActiveLyricIndex(lines, 2)).toBe(-1);
  });

  it('finds exact and intermediate active line with 120ms lead tolerance', () => {
    expect(findActiveLyricIndex(lines, 5)).toBe(0);
    expect(findActiveLyricIndex(lines, 9.9)).toBe(1); // 9.9 + 0.12 = 10.02 >= 10
    expect(findActiveLyricIndex(lines, 15)).toBe(1);
    expect(findActiveLyricIndex(lines, 99)).toBe(2);
  });
});
