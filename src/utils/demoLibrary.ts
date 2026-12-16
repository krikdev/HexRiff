import {AudioFormat, ScanFileEntry, ScanResult, ScanTreeNode} from '../types/music';

interface DemoTrackSpec {
  relativePath: string;
  folderPath: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  format: AudioFormat;
  coverUrl: string;
  chords: number[][];
  lrc: string;
}

const DEMO_COVER_NOCTURNE = `${import.meta.env.BASE_URL}src/assets/images/demo_cover_nocturne_1797358287455.jpg`;
const DEMO_COVER_ACOUSTIC = `${import.meta.env.BASE_URL}src/assets/images/demo_cover_acoustic_1797358288019.jpg`;

const DEMO_SPECS: DemoTrackSpec[] = [
  {
    relativePath: '华语/夜间独白/01 - 雨落长街.flac',
    folderPath: '华语/夜间独白',
    fileName: '01 - 雨落长街.flac',
    title: '雨落长街',
    artist: '林屿',
    album: '夜间独白',
    format: 'FLAC',
    coverUrl: DEMO_COVER_NOCTURNE,
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 349.23],
      [196.0, 246.94, 293.66, 392.0],
    ],
    lrc: `[00:00.00]雨落长街 - 林屿
[00:02.20]窗外细雨正穿过霓虹边缘
[00:05.80]留声机转过安静的午夜两点
[00:09.60]所有旧文件夹都还按原样安放
[00:13.20]像时间未曾搬动过一页书签
[00:16.80]点亮任一句歌词 回到那个瞬间
[00:20.40]雨声渐远 夜色温柔收尾`,
  },
  {
    relativePath: '华语/夜间独白/02 - 玻璃窗后的灯火.m4a',
    folderPath: '华语/夜间独白',
    fileName: '02 - 玻璃窗后的灯火.m4a',
    title: '玻璃窗后的灯火',
    artist: '林屿',
    album: '夜间独白',
    format: 'M4A',
    coverUrl: DEMO_COVER_NOCTURNE,
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [196.0, 246.94, 293.66, 392.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 440.0],
    ],
    lrc: `[00:00.00]玻璃窗后的灯火 - 林屿
[00:02.50]晚风停在地铁口微湿的台阶
[00:06.10]耳机里的低频把喧嚣轻轻隔绝
[00:10.00]从桌面到口袋 曲库始终如一
[00:14.00]每一段旋律都沿着熟悉路径响起
[00:18.20]直到整条街的灯火慢慢入眠`,
  },
  {
    relativePath: '器乐与原声/午后木吉他/01 - Cedar Light.wav',
    folderPath: '器乐与原声/午后木吉他',
    fileName: '01 - Cedar Light.wav',
    title: 'Cedar Light',
    artist: 'Sora Quartet',
    album: '午后木吉他',
    format: 'WAV',
    coverUrl: DEMO_COVER_ACOUSTIC,
    chords: [
      [329.63, 415.3, 493.88, 659.25],
      [246.94, 329.63, 369.99, 493.88],
      [277.18, 329.63, 415.3, 493.88],
      [220.0, 277.18, 329.63, 440.0],
    ],
    lrc: `[00:00.00]Cedar Light - Sora Quartet
[00:02.00]Sunlight slips across the timber grain
[00:02.00]午后微光斜斜落在雪松木纹之上
[00:07.20]Warm strings breathe in an unhurried room
[00:07.20]温润琴弦在静谧房间里缓慢呼吸
[00:13.00]Every chord holds the weight of quiet afternoons
[00:13.00]每个和弦都盛着安静午后的温度
[00:18.80]Fading softly into golden dust
[00:18.80]在金色微尘里轻声淡去`,
  },
  {
    relativePath: '待整理草稿/语音备忘录_未命名.mp3',
    folderPath: '待整理草稿',
    fileName: '语音备忘录_未命名.mp3',
    title: '语音备忘录_未命名',
    artist: '本地录音',
    album: '待整理草稿',
    format: 'MP3',
    coverUrl: DEMO_COVER_ACOUSTIC,
    chords: [
      [220.0, 261.63, 329.63],
      [246.94, 293.66, 369.99],
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
    ],
    lrc: `[00:00.00]语音备忘录（测试排除目录用）
[00:03.00]你可以在导入目录树确认弹窗中取消勾选「待整理草稿」
[00:09.00]即可将此类杂项文件夹排除在正式音乐库之外`,
  },
];

/**
 * Generates a gentle, genuine PCM WAV audio blob with warm electric-piano harmonic chords.
 */
function synthesizeAmbientWav(chords: number[][], durationSec = 24): Blob {
  const sampleRate = 22050;
  const totalSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalSamples * 2, true);

  const chordLen = durationSec / chords.length;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / chordLen));
    const localT = t - chordIdx * chordLen;
    const notes = chords[chordIdx];

    // Smooth ADSR envelope per chord
    const attack = Math.min(1, localT / 0.18);
    const release = Math.min(1, Math.max(0, (chordLen - localT) / 0.65));
    const decay = Math.exp(-localT * 0.42);
    const env = attack * release * (0.35 + 0.65 * decay);

    let sample = 0;
    for (let n = 0; n < notes.length; n++) {
      const freq = notes[n];
      const stagger = Math.max(0, localT - n * 0.06);
      if (stagger <= 0) continue;
      const fundamental = Math.sin(2 * Math.PI * freq * t);
      const secondHarmonic = 0.22 * Math.sin(2 * Math.PI * freq * 2 * t) * Math.exp(-stagger * 1.4);
      const warmth = 0.08 * Math.sin(2 * Math.PI * (freq * 0.5) * t);
      sample += (fundamental + secondHarmonic + warmth) / notes.length;
    }

    // Global gentle fade out at track end
    const masterFade = Math.min(1, Math.max(0, (durationSec - t) / 1.2));
    const clamped = Math.max(-0.9, Math.min(0.9, sample * env * masterFade * 0.42));
    view.setInt16(44 + i * 2, Math.floor(clamped * 32767), true);
  }

  return new Blob([buffer], {type: 'audio/wav'});
}

export interface DemoBundle {
  scanResult: ScanResult;
  blobs: Map<string, Blob>;
  metaOverrides: Map<
    string,
    {title: string; artist: string; album: string; coverUrl: string; lrc: string; duration: number}
  >;
}

export function createDemoBundle(): DemoBundle {
  const blobs = new Map<string, Blob>();
  const metaOverrides = new Map<
    string,
    {title: string; artist: string; album: string; coverUrl: string; lrc: string; duration: number}
  >();
  const audioFiles: ScanFileEntry[] = [];
  const lyricMap = new Map<string, File | FileSystemFileHandle>();

  const root: ScanTreeNode = {
    path: '',
    name: '我的音乐示例库',
    type: 'folder',
    size: 0,
    children: [],
  };

  const folderMap = new Map<string, ScanTreeNode>();
  folderMap.set('', root);

  const ensureFolder = (folderPath: string): ScanTreeNode => {
    if (!folderPath) return root;
    const ex = folderMap.get(folderPath);
    if (ex) return ex;
    const parts = folderPath.split('/');
    let cur = '';
    let parent = root;
    for (const part of parts) {
      cur = cur ? `${cur}/${part}` : part;
      let node = folderMap.get(cur);
      if (!node) {
        node = {path: cur, name: part, type: 'folder', size: 0, children: []};
        folderMap.set(cur, node);
        parent.children!.push(node);
      }
      parent = node;
    }
    return parent;
  };

  for (const spec of DEMO_SPECS) {
    const wavBlob = synthesizeAmbientWav(spec.chords, 24);
    blobs.set(spec.relativePath, wavBlob);
    metaOverrides.set(spec.relativePath, {
      title: spec.title,
      artist: spec.artist,
      album: spec.album,
      coverUrl: spec.coverUrl,
      lrc: spec.lrc,
      duration: 24,
    });

    const lyricPath = spec.relativePath.replace(/\.[^.]+$/, '.lrc');
    const lrcFile = new File([spec.lrc], lyricPath.split('/').pop() || 'lyric.lrc', {
      type: 'text/plain',
    });
    lyricMap.set(lyricPath, lrcFile);

    const entry: ScanFileEntry = {
      relativePath: spec.relativePath,
      folderPath: spec.folderPath,
      fileName: spec.fileName,
      size: wavBlob.size,
      lastModified: Date.now(),
      format: spec.format,
      lyricPath,
    };
    audioFiles.push(entry);

    const parent = ensureFolder(spec.folderPath);
    parent.children!.push({
      path: spec.relativePath,
      name: spec.fileName,
      type: 'file',
      size: wavBlob.size,
      format: spec.format,
      hasLrc: true,
      fileEntry: entry,
    });
  }

  const calcSize = (node: ScanTreeNode): number => {
    if (node.type === 'file') return node.size;
    node.size = (node.children || []).reduce((sum, c) => sum + calcSize(c), 0);
    return node.size;
  };
  calcSize(root);

  return {
    scanResult: {
      rootName: '我的音乐示例库',
      tree: root,
      audioFiles,
      lyricMap,
      sourceKind: 'demo',
    },
    blobs,
    metaOverrides,
  };
}
