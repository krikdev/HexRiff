import {describe, expect, it} from 'vitest';
import {
  detectAudioFormat,
  extractAudioTags,
  formatDuration,
  formatFileSize,
  inferMetaFromPath,
  isLyricFile,
  isSupportedAudioFile,
} from '../audioMetadata';

function buildId3v23File(frames: Array<{id: string; payload: Uint8Array}>): File {
  const frameChunks: Uint8Array[] = [];
  let totalFramesSize = 0;
  for (const f of frames) {
    const chunk = new Uint8Array(10 + f.payload.length);
    for (let i = 0; i < 4; i++) chunk[i] = f.id.charCodeAt(i);
    const view = new DataView(chunk.buffer);
    view.setUint32(4, f.payload.length);
    chunk.set(f.payload, 10);
    frameChunks.push(chunk);
    totalFramesSize += chunk.length;
  }

  const header = new Uint8Array(10);
  header.set([0x49, 0x44, 0x33, 3, 0, 0]); // ID3v2.3
  // Sync-safe integer for tag size
  header[6] = (totalFramesSize >>> 21) & 0x7f;
  header[7] = (totalFramesSize >>> 14) & 0x7f;
  header[8] = (totalFramesSize >>> 7) & 0x7f;
  header[9] = totalFramesSize & 0x7f;

  const out = new Uint8Array(10 + totalFramesSize);
  out.set(header, 0);
  let offset = 10;
  for (const chunk of frameChunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return new File([out], 'song.mp3');
}

function buildFlacFile(sampleRate: number, totalSamples: number, comments: string[]): File {
  // STREAMINFO block (type 0, 34 bytes)
  const streamInfo = new Uint8Array(34);
  streamInfo[10] = (sampleRate >>> 12) & 0xff;
  streamInfo[11] = (sampleRate >>> 4) & 0xff;
  streamInfo[12] = (sampleRate & 0x0f) << 4;
  const high = Math.floor(totalSamples / 0x100000000) & 0x0f;
  const low = totalSamples >>> 0;
  streamInfo[13] = high;
  new DataView(streamInfo.buffer).setUint32(14, low);

  // VORBIS_COMMENT block (type 4, last block)
  const enc = new TextEncoder();
  const vendor = enc.encode('HexRiff');
  const encodedComments = comments.map((c) => enc.encode(c));
  const vcSize =
    4 + vendor.length + 4 + encodedComments.reduce((sum, b) => sum + 4 + b.length, 0);
  const vc = new Uint8Array(vcSize);
  const vcView = new DataView(vc.buffer);
  let p = 0;
  vcView.setUint32(p, vendor.length, true);
  p += 4;
  vc.set(vendor, p);
  p += vendor.length;
  vcView.setUint32(p, encodedComments.length, true);
  p += 4;
  for (const b of encodedComments) {
    vcView.setUint32(p, b.length, true);
    p += 4;
    vc.set(b, p);
    p += b.length;
  }

  const totalLen = 4 + 4 + streamInfo.length + 4 + vc.length;
  const out = new Uint8Array(totalLen);
  out.set([0x66, 0x4c, 0x61, 0x43], 0); // fLaC
  let pos = 4;
  // STREAMINFO header (not last, type 0)
  out[pos] = 0x00;
  out[pos + 1] = (streamInfo.length >>> 16) & 0xff;
  out[pos + 2] = (streamInfo.length >>> 8) & 0xff;
  out[pos + 3] = streamInfo.length & 0xff;
  pos += 4;
  out.set(streamInfo, pos);
  pos += streamInfo.length;

  // VORBIS_COMMENT header (last = 0x80 | 4)
  out[pos] = 0x84;
  out[pos + 1] = (vc.length >>> 16) & 0xff;
  out[pos + 2] = (vc.length >>> 8) & 0xff;
  out[pos + 3] = vc.length & 0xff;
  pos += 4;
  out.set(vc, pos);

  return new File([out], 'song.flac');
}

describe('audioMetadata helpers', () => {
  it('identifies supported audio and lyric files while rejecting macOS AppleDouble dotfiles', () => {
    expect(isSupportedAudioFile('track.FLAC')).toBe(true);
    expect(isSupportedAudioFile('._track.flac')).toBe(false);
    expect(isSupportedAudioFile('.DS_Store')).toBe(false);
    expect(isLyricFile('track.LRC')).toBe(true);
    expect(isLyricFile('._track.lrc')).toBe(false);
    expect(detectAudioFormat('demo.m4a')).toBe('M4A');
    expect(detectAudioFormat('voice.caf')).toBe('AUDIO');
  });

  it('infers artist, title, and album from common filename and folder conventions', () => {
    expect(inferMetaFromPath('01 - 周杰伦 - 晴天.flac', '华语/叶惠美')).toEqual({
      artist: '周杰伦',
      title: '晴天',
      album: '叶惠美',
    });
    expect(inferMetaFromPath('02. 稻香.mp3', '周杰伦/魔杰座')).toEqual({
      artist: '周杰伦',
      title: '稻香',
      album: '魔杰座',
    });
  });

  it('formats durations and file sizes cleanly', () => {
    expect(formatDuration(0)).toBe('--:--');
    expect(formatDuration(125)).toBe('02:05');
    expect(formatFileSize(0)).toBe('0 B');
    expect(formatFileSize(512 * 1024)).toBe('512 KB');
    expect(formatFileSize(15 * 1024 * 1024)).toBe('15.0 MB');
  });
});

describe('extractAudioTags binary parsers', () => {
  it('parses ID3v2.3 title, artist, album, lyrics, and APIC cover blob', async () => {
    const enc = new TextEncoder();
    const utf8Text = (s: string) => {
      const b = enc.encode(s);
      const out = new Uint8Array(1 + b.length);
      out[0] = 3; // UTF-8
      out.set(b, 1);
      return out;
    };
    const usltPayload = new Uint8Array([3, 0x65, 0x6e, 0x67, 0x00, ...enc.encode('[00:01.00]Hi')]);
    const apicPayload = new Uint8Array([
      0, // encoding
      ...enc.encode('image/png'),
      0, // mime null
      3, // front cover
      0, // desc null
      0x89,
      0x50,
      0x4e,
      0x47,
    ]);

    const file = buildId3v23File([
      {id: 'TIT2', payload: utf8Text('铁血摇滚')},
      {id: 'TPE1', payload: utf8Text('HexRiff Band')},
      {id: 'TALB', payload: utf8Text('Forged')},
      {id: 'USLT', payload: usltPayload},
      {id: 'APIC', payload: apicPayload},
    ]);

    const tags = await extractAudioTags(file, 'MP3');
    expect(tags.title).toBe('铁血摇滚');
    expect(tags.artist).toBe('HexRiff Band');
    expect(tags.album).toBe('Forged');
    expect(tags.lyrics).toBe('[00:01.00]Hi');
    expect(tags.coverBlob?.type).toBe('image/png');
    expect(tags.coverBlob?.size).toBe(4);
  });

  it('parses FLAC STREAMINFO duration and VORBIS_COMMENT tags', async () => {
    const file = buildFlacFile(44100, 44100 * 180, [
      'TITLE=无损测试',
      'ARTIST=测试歌手',
      'ALBUM=测试专辑',
      'LYRICS=[00:02.00]FLAC Lyric',
    ]);

    const tags = await extractAudioTags(file, 'FLAC');
    expect(tags.duration).toBeCloseTo(180, 2);
    expect(tags.title).toBe('无损测试');
    expect(tags.artist).toBe('测试歌手');
    expect(tags.album).toBe('测试专辑');
    expect(tags.lyrics).toBe('[00:02.00]FLAC Lyric');
  });

  it('safely ignores malformed FLAC PICTURE block headers without losing prior tags', async () => {
    const validFlac = buildFlacFile(44100, 44100 * 90, ['TITLE=完好标题', 'ARTIST=完好歌手']);
    const validBytes = new Uint8Array(await validFlac.arrayBuffer());
    // Clear the "isLast" bit on the VORBIS_COMMENT block header (at offset 4 + 4 + 34 = 42)
    validBytes[42] = 0x04;

    // Append a malformed PICTURE block (type 6, last = 0x86) whose mimeLen exceeds blockLen
    const badPicturePayload = new Uint8Array(12);
    const pv = new DataView(badPicturePayload.buffer);
    pv.setUint32(0, 3); // picture type: Front Cover
    pv.setUint32(4, 0x7fffffff); // bogus huge mimeLen
    pv.setUint32(8, 0);

    const out = new Uint8Array(validBytes.length + 4 + badPicturePayload.length);
    out.set(validBytes, 0);
    let pos = validBytes.length;
    out[pos] = 0x86; // last block + PICTURE (6)
    out[pos + 1] = 0;
    out[pos + 2] = 0;
    out[pos + 3] = badPicturePayload.length;
    pos += 4;
    out.set(badPicturePayload, pos);

    const tags = await extractAudioTags(new File([out], 'malformed-cover.flac'), 'FLAC');
    expect(tags.duration).toBeCloseTo(90, 2);
    expect(tags.title).toBe('完好标题');
    expect(tags.artist).toBe('完好歌手');
    expect(tags.coverBlob).toBeUndefined();
  });

  it('parses WAV duration when non-fmt chunks like JUNK precede fmt and data', async () => {
    const enc = new TextEncoder();
    const junkPayload = new Uint8Array(10); // 10 bytes JUNK
    const fmtPayload = new Uint8Array(16);
    const fmtView = new DataView(fmtPayload.buffer);
    fmtView.setUint16(0, 1, true); // PCM
    fmtView.setUint16(2, 2, true); // stereo
    fmtView.setUint32(4, 44100, true); // sampleRate
    const byteRate = 44100 * 2 * 2; // 176400 bytes/sec
    fmtView.setUint32(8, byteRate, true);
    fmtView.setUint16(12, 4, true); // blockAlign
    fmtView.setUint16(14, 16, true); // bitsPerSample

    const dataSize = byteRate * 12; // 12 seconds
    const totalSize = 12 + (8 + junkPayload.length) + (8 + fmtPayload.length) + 8;
    const out = new Uint8Array(totalSize);
    const view = new DataView(out.buffer);
    out.set(enc.encode('RIFF'), 0);
    view.setUint32(4, totalSize - 8, true);
    out.set(enc.encode('WAVE'), 8);

    let p = 12;
    out.set(enc.encode('JUNK'), p);
    view.setUint32(p + 4, junkPayload.length, true);
    out.set(junkPayload, p + 8);
    p += 8 + junkPayload.length;

    out.set(enc.encode('fmt '), p);
    view.setUint32(p + 4, fmtPayload.length, true);
    out.set(fmtPayload, p + 8);
    p += 8 + fmtPayload.length;

    out.set(enc.encode('data'), p);
    view.setUint32(p + 4, dataSize, true);

    const file = new File([out], 'studio-master.wav');
    const tags = await extractAudioTags(file, 'WAV');
    expect(tags.duration).toBeCloseTo(12, 2);
  });

  it('parses MP4/M4A metadata inside 64-bit largesize (size=1) and unbounded (size=0) boxes', async () => {
    const enc = new TextEncoder();
    const makeAtom = (type: string, payload: Uint8Array): Uint8Array => {
      const box = new Uint8Array(8 + payload.length);
      new DataView(box.buffer).setUint32(0, box.length);
      for (let i = 0; i < 4; i++) box[4 + i] = type.charCodeAt(i);
      box.set(payload, 8);
      return box;
    };
    const makeDataAtom = (text: string): Uint8Array => {
      const textBytes = enc.encode(text);
      const payload = new Uint8Array(8 + textBytes.length);
      new DataView(payload.buffer).setUint32(0, 1); // UTF-8 type indicator
      payload.set(textBytes, 8);
      return makeAtom('data', payload);
    };

    const titleAtom = makeAtom('\u00A9nam', makeDataAtom('64-Bit Box Song'));
    const artistAtom = makeAtom('\u00A9ART', makeDataAtom('HexRiff Lab'));
    const ilstPayload = new Uint8Array(titleAtom.length + artistAtom.length);
    ilstPayload.set(titleAtom, 0);
    ilstPayload.set(artistAtom, titleAtom.length);

    // ilst encoded with size=0 (extends to end of parent meta box)
    const ilstZero = new Uint8Array(8 + ilstPayload.length);
    new DataView(ilstZero.buffer).setUint32(0, 0);
    ilstZero.set(enc.encode('ilst'), 4);
    ilstZero.set(ilstPayload, 8);

    // meta has 4-byte version/flags prefix before child atoms
    const metaPayload = new Uint8Array(4 + ilstZero.length);
    metaPayload.set(ilstZero, 4);
    const metaAtom = makeAtom('meta', metaPayload);
    const udtaAtom = makeAtom('udta', metaAtom);

    // Wrap udta inside a 64-bit largesize moov box (rawSize === 1, 16-byte header)
    const moovTotal = 16 + udtaAtom.length;
    const moovLarge = new Uint8Array(moovTotal);
    const mv = new DataView(moovLarge.buffer);
    mv.setUint32(0, 1); // signals 64-bit extended size
    moovLarge.set(enc.encode('moov'), 4);
    mv.setUint32(8, 0); // high 32 bits
    mv.setUint32(12, moovTotal); // low 32 bits
    moovLarge.set(udtaAtom, 16);

    const file = new File([moovLarge], 'large.m4a');
    const tags = await extractAudioTags(file, 'M4A');
    expect(tags.title).toBe('64-Bit Box Song');
    expect(tags.artist).toBe('HexRiff Lab');
  });
});

