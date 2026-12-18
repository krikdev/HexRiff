import {RuntimeAudioSource, ScanResult, TrackMeta} from '../types/music';

interface PermissionableDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission?: (desc: {mode: 'read'}) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc: {mode: 'read'}) => Promise<'granted' | 'denied' | 'prompt'>;
}

export async function queryDirectoryReadPermission(
  handle: FileSystemDirectoryHandle
): Promise<'granted' | 'denied' | 'prompt' | null> {
  const fn = (handle as PermissionableDirectoryHandle).queryPermission;
  if (!fn) return null;
  return fn.call(handle, {mode: 'read'});
}

export async function requestDirectoryReadPermission(
  handle: FileSystemDirectoryHandle
): Promise<'granted' | 'denied' | 'prompt' | null> {
  const fn = (handle as PermissionableDirectoryHandle).requestPermission;
  if (!fn) return null;
  return fn.call(handle, {mode: 'read'});
}

/**
 * Collects every folder path (and all ancestor prefixes) present in tracks + preserved folderPaths.
 */
export function collectAllFolderPathsFromLibrary(
  tracks: TrackMeta[],
  existingFolderPaths: string[] = []
): string[] {
  const set = new Set<string>();
  const addWithAncestors = (fp: string) => {
    const segs = fp.split('/').filter(Boolean);
    let acc = '';
    for (const seg of segs) {
      acc = acc ? `${acc}/${seg}` : seg;
      set.add(acc);
    }
  };
  for (const fp of existingFolderPaths) addWithAncestors(fp);
  for (const t of tracks) {
    if (t.folderPath) addWithAncestors(t.folderPath);
  }
  return Array.from(set);
}

/**
 * Registers scanned file handles & lyrics under both unprefixed and rootKey-prefixed paths,
 * plus fileName::size fingerprint fallback.
 */
export function registerScannedHandlesIntoMaps(
  scanned: ScanResult,
  rootKey: string,
  audioMap: Map<string, RuntimeAudioSource>,
  fpMap: Map<string, RuntimeAudioSource>,
  lyricMap: Map<string, File | FileSystemFileHandle | string>
): void {
  const prefix = rootKey ? `${rootKey}/` : '';
  for (const entry of scanned.audioFiles) {
    if (entry.fileHandle) {
      const src: RuntimeAudioSource = {kind: 'handle', handle: entry.fileHandle};
      audioMap.set(entry.relativePath, src);
      if (prefix) audioMap.set(`${prefix}${entry.relativePath}`, src);
      if (entry.size > 0) {
        fpMap.set(`${entry.fileName.toLowerCase()}::${entry.size}`, src);
      }
    }
  }
  scanned.lyricMap.forEach((f, path) => {
    lyricMap.set(path, f);
    if (prefix) lyricMap.set(`${prefix}${path}`, f);
  });
}

/**
 * Smart runtime audio source resolver: checks exact path, id, stripped top-folder path,
 * and fileName::size fingerprint fallback.
 */
export function resolveAudioSourceFromMaps(
  track: TrackMeta,
  audioMap: Map<string, RuntimeAudioSource>,
  fpMap: Map<string, RuntimeAudioSource>
): RuntimeAudioSource | undefined {
  const exact = audioMap.get(track.relativePath) ?? audioMap.get(track.id);
  if (exact) return exact;
  const slashIdx = track.relativePath.indexOf('/');
  if (slashIdx > 0) {
    const stripped = track.relativePath.slice(slashIdx + 1);
    const byStripped = audioMap.get(stripped);
    if (byStripped) return byStripped;
  }
  if (track.size > 0) {
    const byFp = fpMap.get(`${track.fileName.toLowerCase()}::${track.size}`);
    if (byFp) return byFp;
  }
  return undefined;
}

export function fisherYatesShuffle(ids: string[], anchorId?: string): string[] {
  const pool = anchorId ? ids.filter((id) => id !== anchorId) : [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return anchorId ? [anchorId, ...pool] : pool;
}
