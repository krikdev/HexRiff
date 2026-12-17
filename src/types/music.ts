export type AudioFormat = 'MP3' | 'FLAC' | 'WAV' | 'M4A' | 'AAC' | 'OGG' | 'OPUS' | 'ALAC' | 'AUDIO';

export type PlayMode = 'repeat-all' | 'shuffle' | 'repeat-one';

export type SoundEffectId =
  | 'flat'
  | 'heavy-metal'
  | 'industrial-metal'
  | 'pop'
  | 'classical'
  | 'concert'
  | 'reverb-space'
  | 'bass-boost'
  | 'vocal'
  | 'electronic'
  | 'custom';

export interface CustomEqSettings {
  gains: [number, number, number, number, number, number];
  reverbWet: number;
}

export type SleepTimerMode = 'off' | 'end-of-track' | '15' | '30' | '45' | '60';

export type TrackSortField = 'default' | 'title' | 'artist' | 'format' | 'size' | 'duration';
export type SortDirection = 'asc' | 'desc';

export interface TrackMeta {
  /** Stable identifier derived from normalized relative path */
  id: string;
  /** Relative path from imported root, e.g. "华语/经典/晴天.flac" */
  relativePath: string;
  /** Parent folder relative path, "" for root */
  folderPath: string;
  fileName: string;
  title: string;
  artist: string;
  album: string;
  format: AudioFormat;
  size: number;
  duration: number;
  /** Relative path to matched .lrc file in same folder if found */
  lyricPath?: string;
  /** Native absolute path on iOS / macOS Tauri runtime for zero-relink persistent playback */
  nativePath?: string;
  /** Native absolute path to matched .lrc file on iOS / macOS Tauri runtime */
  nativeLyricPath?: string;
  /** Embedded or manually attached raw LRC/text lyrics */
  inlineLyrics?: string;
  /** Per-track lyric timing offset in seconds (+ advances lyrics, - delays lyrics) */
  lyricOffsetSec?: number;
  /** Static artwork URL (e.g. demo covers); local cover blobs are cached in memory */
  staticCoverUrl?: string;
  lastModified?: number;
}

export interface FolderNode {
  path: string;
  name: string;
  parentPath: string | null;
  children: FolderNode[];
  trackIds: string[];
  totalTrackCount: number;
  totalSize: number;
}

export interface Playlist {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  /** Track IDs (= relativePath), stable across macOS & iPhone sync */
  trackIds: string[];
}

export interface LibraryIndex {
  schemaVersion: 1;
  appName: 'HexRiff' | 'HexRif' | 'Folio';
  rootName: string;
  importedAt: string;
  updatedAt: string;
  /** Excluded relative paths (folders or files) kept for transparency & re-sync */
  excludedPaths: string[];
  /** Preserved folder paths so deleting individual tracks never deletes their parent folder */
  folderPaths?: string[];
  tracks: TrackMeta[];
  playlists: Playlist[];
}

export interface ScanFileEntry {
  relativePath: string;
  folderPath: string;
  fileName: string;
  size: number;
  lastModified: number;
  format: AudioFormat;
  file?: File;
  fileHandle?: FileSystemFileHandle;
  nativePath?: string;
  lyricPath?: string;
  nativeLyricPath?: string;
}

export interface ScanTreeNode {
  path: string;
  name: string;
  type: 'folder' | 'file';
  size: number;
  format?: AudioFormat;
  hasLrc?: boolean;
  children?: ScanTreeNode[];
  fileEntry?: ScanFileEntry;
}

export interface ScanResult {
  rootName: string;
  rootHandle?: FileSystemDirectoryHandle;
  tree: ScanTreeNode;
  audioFiles: ScanFileEntry[];
  lyricMap: Map<string, File | FileSystemFileHandle | string>;
  sourceKind: 'fs-access' | 'file-input' | 'demo' | 'tauri-native';
}

export interface LyricLine {
  time: number;
  texts: string[];
}

export interface ParsedLyrics {
  lines: LyricLine[];
  isSynced: boolean;
  sourceLabel: string;
  rawText: string;
}

export type RuntimeAudioSource =
  | { kind: 'file'; file: File }
  | { kind: 'handle'; handle: FileSystemFileHandle }
  | { kind: 'demo-blob'; blob: Blob }
  | { kind: 'native-path'; path: string };
