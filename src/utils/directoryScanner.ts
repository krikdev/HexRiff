import {
  FolderNode,
  ScanFileEntry,
  ScanResult,
  ScanTreeNode,
  TrackMeta,
} from '../types/music';
import {
  detectAudioFormat,
  isLyricFile,
  isSupportedAudioFile,
  stripExtension,
} from './audioMetadata';
import {NativeAudioEntry} from './tauriBridge';

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: {
    id?: string;
    mode?: 'read' | 'readwrite';
  }) => Promise<FileSystemDirectoryHandle>;
}

export function supportsDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof (window as DirectoryPickerWindow).showDirectoryPicker !== 'function') return false;
  // Browsers throw SecurityError for showDirectoryPicker inside cross-origin iframes (e.g. preview frames)
  try {
    if (window.self !== window.top) return false;
  } catch {
    return false;
  }
  return true;
}

export function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/+/g, '/');
}

function getFolderAndFileName(relativePath: string): {folderPath: string; fileName: string} {
  const norm = normalizePath(relativePath);
  const lastSlash = norm.lastIndexOf('/');
  if (lastSlash === -1) {
    return {folderPath: '', fileName: norm};
  }
  return {
    folderPath: norm.slice(0, lastSlash),
    fileName: norm.slice(lastSlash + 1),
  };
}

function lyricLookupKey(folderPath: string, fileName: string): string {
  const base = stripExtension(fileName).toLowerCase();
  return folderPath ? `${folderPath.toLowerCase()}/${base}` : base;
}

function sortScanTree(node: ScanTreeNode): ScanTreeNode {
  if (node.children) {
    node.children.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN', {numeric: true});
    });
    for (const child of node.children) {
      sortScanTree(child);
    }
    node.size = node.children.reduce((acc, c) => acc + c.size, 0);
  }
  return node;
}

function buildScanTreeFromEntries(rootName: string, entries: ScanFileEntry[]): ScanTreeNode {
  const root: ScanTreeNode = {
    path: '',
    name: rootName,
    type: 'folder',
    size: 0,
    children: [],
  };

  const folderMap = new Map<string, ScanTreeNode>();
  folderMap.set('', root);

  const ensureFolder = (folderPath: string): ScanTreeNode => {
    if (!folderPath) return root;
    const existing = folderMap.get(folderPath);
    if (existing) return existing;

    const parts = folderPath.split('/');
    let currentPath = '';
    let parent = root;

    for (const part of parts) {
      currentPath = currentPath ? `${currentPath}/${part}` : part;
      let next = folderMap.get(currentPath);
      if (!next) {
        next = {
          path: currentPath,
          name: part,
          type: 'folder',
          size: 0,
          children: [],
        };
        folderMap.set(currentPath, next);
        parent.children!.push(next);
      }
      parent = next;
    }

    return parent;
  };

  for (const entry of entries) {
    const parent = ensureFolder(entry.folderPath);
    parent.children!.push({
      path: entry.relativePath,
      name: entry.fileName,
      type: 'file',
      size: entry.size,
      format: entry.format,
      hasLrc: Boolean(entry.lyricPath),
      fileEntry: entry,
    });
  }

  return sortScanTree(root);
}

/**
 * Recursively scan a FileSystemDirectoryHandle (macOS Chrome/Edge/Arc).
 * Does NOT move or copy any files; only inspects directory structure and keeps handles.
 */
export async function scanDirectoryHandle(
  rootHandle: FileSystemDirectoryHandle,
  onProgress?: (scannedCount: number) => void
): Promise<ScanResult> {
  const audioFiles: ScanFileEntry[] = [];
  const lyricByKey = new Map<string, {path: string; handle: FileSystemFileHandle}>();
  const lyricMap = new Map<string, File | FileSystemFileHandle>();
  let scanned = 0;

  async function walk(dirHandle: FileSystemDirectoryHandle, prefix: string) {
    const entriesIterable = (
      dirHandle as unknown as {
        values: () => AsyncIterable<FileSystemHandle>;
      }
    ).values();

    try {
      for await (const handle of entriesIterable) {
        if (handle.name.startsWith('.')) continue;
        const relPath = prefix ? `${prefix}/${handle.name}` : handle.name;

        if (handle.kind === 'directory') {
          await walk(handle as FileSystemDirectoryHandle, relPath);
        } else if (handle.kind === 'file') {
          const fileHandle = handle as FileSystemFileHandle;
          if (isSupportedAudioFile(handle.name)) {
            try {
              const file = await fileHandle.getFile();
              audioFiles.push({
                relativePath: relPath,
                folderPath: prefix,
                fileName: handle.name,
                size: file.size,
                lastModified: file.lastModified,
                format: detectAudioFormat(handle.name),
                fileHandle,
              });
              scanned++;
              if (onProgress && scanned % 20 === 0) onProgress(scanned);
            } catch {
              // Skip unreadable or locked file without aborting the entire directory scan
            }
          } else if (isLyricFile(handle.name)) {
            lyricMap.set(relPath, fileHandle);
            lyricByKey.set(lyricLookupKey(prefix, handle.name), {
              path: relPath,
              handle: fileHandle,
            });
          }
        }
      }
    } catch {
      // Skip unreadable system subfolder without aborting the rest of the library
    }
  }

  await walk(rootHandle, '');
  if (onProgress) onProgress(scanned);

  // Pair matching same-folder .lrc files
  for (const entry of audioFiles) {
    const key = lyricLookupKey(entry.folderPath, entry.fileName);
    const matchedLrc = lyricByKey.get(key);
    if (matchedLrc) {
      entry.lyricPath = matchedLrc.path;
    }
  }

  const tree = buildScanTreeFromEntries(rootHandle.name, audioFiles);
  return {
    rootName: rootHandle.name,
    rootHandle,
    tree,
    audioFiles,
    lyricMap,
    sourceKind: 'fs-access',
  };
}

export async function pickAndScanDirectory(
  onProgress?: (scannedCount: number) => void
): Promise<ScanResult | null> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
  if (!picker) return null;
  const rootHandle = await picker({id: 'folio-music-root', mode: 'read'});
  return scanDirectoryHandle(rootHandle, onProgress);
}

/**
 * Scan FileList from <input type="file" webkitdirectory /> or multi-file picker (macOS Safari & iPhone).
 */
export function scanFromFileList(fileList: FileList | File[]): ScanResult {
  const files = Array.from(fileList);
  const rawPaths = files.map((f) => {
    const webkitPath = (f as File & {webkitRelativePath?: string}).webkitRelativePath;
    return normalizePath(webkitPath && webkitPath.length > 0 ? webkitPath : f.name);
  });

  // Detect shared root directory name if all files came from a folder selection
  let rootName = '本地音乐目录';
  let stripPrefix = '';
  const firstSlash = rawPaths[0]?.indexOf('/') ?? -1;
  if (firstSlash > 0) {
    const candidate = rawPaths[0].slice(0, firstSlash);
    const allShare = rawPaths.every((p) => p.startsWith(`${candidate}/`));
    if (allShare) {
      rootName = candidate;
      stripPrefix = `${candidate}/`;
    }
  }

  const audioFiles: ScanFileEntry[] = [];
  const lyricByKey = new Map<string, string>();
  const lyricMap = new Map<string, File | FileSystemFileHandle>();

  files.forEach((file, idx) => {
    const fullRel = rawPaths[idx];
    const relPath = stripPrefix ? fullRel.slice(stripPrefix.length) : fullRel;
    const {folderPath, fileName} = getFolderAndFileName(relPath);

    if (isSupportedAudioFile(fileName)) {
      audioFiles.push({
        relativePath: relPath,
        folderPath,
        fileName,
        size: file.size,
        lastModified: file.lastModified,
        format: detectAudioFormat(fileName),
        file,
      });
    } else if (isLyricFile(fileName)) {
      lyricMap.set(relPath, file);
      lyricByKey.set(lyricLookupKey(folderPath, fileName), relPath);
    }
  });

  for (const entry of audioFiles) {
    const matched = lyricByKey.get(lyricLookupKey(entry.folderPath, entry.fileName));
    if (matched) {
      entry.lyricPath = matched;
    }
  }

  const tree = buildScanTreeFromEntries(rootName, audioFiles);
  return {
    rootName,
    tree,
    audioFiles,
    lyricMap,
    sourceKind: 'file-input',
  };
}

/**
 * Convert native Rust directory entries (e.g. iOS Files App -> On My iPhone -> HexRiff)
 * into a standard ScanResult preserving full folder hierarchy and native absolute paths.
 */
export function scanFromNativeEntries(
  rootName: string,
  entries: NativeAudioEntry[]
): ScanResult {
  const audioFiles: ScanFileEntry[] = [];
  const lyricByKey = new Map<string, {relPath: string; absPath: string}>();
  const lyricMap = new Map<string, File | FileSystemFileHandle | string>();

  for (const item of entries) {
    const relPath = normalizePath(item.relativePath);
    const {folderPath, fileName} = getFolderAndFileName(relPath);
    if (item.isLyric || isLyricFile(fileName)) {
      lyricMap.set(relPath, item.absolutePath);
      lyricByKey.set(lyricLookupKey(folderPath, fileName), {
        relPath,
        absPath: item.absolutePath,
      });
    } else if (isSupportedAudioFile(fileName)) {
      audioFiles.push({
        relativePath: relPath,
        folderPath,
        fileName,
        size: item.size,
        lastModified: item.lastModified,
        format: detectAudioFormat(fileName),
        nativePath: item.absolutePath,
      });
    }
  }

  for (const entry of audioFiles) {
    const key = lyricLookupKey(entry.folderPath, entry.fileName);
    const matched = lyricByKey.get(key);
    if (matched) {
      entry.lyricPath = matched.relPath;
      entry.nativeLyricPath = matched.absPath;
    }
  }

  const tree = buildScanTreeFromEntries(rootName, audioFiles);
  return {
    rootName,
    tree,
    audioFiles,
    lyricMap,
    sourceKind: 'tauri-native',
  };
}

/**
 * Reconstruct a browsable FolderNode tree from stored TrackMeta[].
 */
export function buildFolderTreeFromTracks(
  rootName: string,
  tracks: TrackMeta[],
  explicitFolderPaths: string[] = []
): FolderNode {
  const root: FolderNode = {
    path: '',
    name: rootName || '本地曲库',
    parentPath: null,
    children: [],
    trackIds: [],
    totalTrackCount: 0,
    totalSize: 0,
  };

  const map = new Map<string, FolderNode>();
  map.set('', root);

  const ensureFolder = (folderPath: string): FolderNode => {
    if (!folderPath) return root;
    const existing = map.get(folderPath);
    if (existing) return existing;

    const segments = folderPath.split('/').filter(Boolean);
    let current = '';
    let parent = root;
    for (const seg of segments) {
      const parentPath = current;
      current = current ? `${current}/${seg}` : seg;
      let node = map.get(current);
      if (!node) {
        node = {
          path: current,
          name: seg,
          parentPath,
          children: [],
          trackIds: [],
          totalTrackCount: 0,
          totalSize: 0,
        };
        map.set(current, node);
        parent.children.push(node);
      }
      parent = node;
    }
    return parent;
  };

  for (const fp of explicitFolderPaths) {
    if (fp) ensureFolder(fp);
  }

  const trackSizeMap = new Map<string, number>();
  for (const track of tracks) {
    const folder = ensureFolder(track.folderPath);
    folder.trackIds.push(track.id);
    trackSizeMap.set(track.id, track.size || 0);
  }

  function finalize(node: FolderNode): {count: number; size: number} {
    node.children.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', {numeric: true}));
    let count = node.trackIds.length;
    let size = node.trackIds.reduce((sum, id) => sum + (trackSizeMap.get(id) || 0), 0);

    for (const child of node.children) {
      const sub = finalize(child);
      count += sub.count;
      size += sub.size;
    }
    node.totalTrackCount = count;
    node.totalSize = size;
    return {count, size};
  }

  finalize(root);
  return root;
}

export function findFolderNode(root: FolderNode, targetPath: string): FolderNode | null {
  if (root.path === targetPath) return root;
  for (const child of root.children) {
    const found = findFolderNode(child, targetPath);
    if (found) return found;
  }
  return null;
}

export function collectFolderTrackIds(node: FolderNode, recursive: boolean): string[] {
  if (!recursive) return [...node.trackIds];
  const ids = [...node.trackIds];
  for (const child of node.children) {
    ids.push(...collectFolderTrackIds(child, true));
  }
  return ids;
}
