import {LibraryIndex, ScanFileEntry, ScanResult, TrackMeta} from '../types/music';

export type DuplicateKind =
  | 'none'
  | 'same-root'
  | 'existing-subfolder'
  | 'contains-existing'
  | 'partial-files';

export interface DuplicateDetectionReport {
  kind: DuplicateKind;
  /** Matched existing folder path in library (e.g. "华语/周杰伦") when folder-level duplicate detected */
  matchedExistingPath: string | null;
  /** Paths (entry.relativePath in scanResult) that duplicate existing library tracks */
  duplicateEntryPaths: Set<string>;
  /** Human-readable Chinese summary */
  summary: string;
  /** Disambiguated root folder name if same name as existing top-level folder but DIFFERENT real directory */
  effectiveRootName: string;
  /** Whether all scanned audio files already exist in library */
  isFullyDuplicate: boolean;
}

function fileFingerprint(fileName: string, size: number, lastModified?: number): string {
  const name = fileName.toLowerCase();
  if (lastModified && lastModified > 0) {
    return `${name}::${size}::${lastModified}`;
  }
  return `${name}::${size}`;
}

function looseFingerprint(fileName: string, size: number): string {
  return `${fileName.toLowerCase()}::${size}`;
}

function getTopLevelFolder(relativePath: string): string {
  const idx = relativePath.indexOf('/');
  return idx > 0 ? relativePath.slice(0, idx) : '';
}

function getAllExistingFolders(tracks: TrackMeta[]): Map<string, TrackMeta[]> {
  const map = new Map<string, TrackMeta[]>();
  for (const t of tracks) {
    if (!t.folderPath) continue;
    const parts = t.folderPath.split('/').filter(Boolean);
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      const list = map.get(acc);
      if (list) list.push(t);
      else map.set(acc, [t]);
    }
  }
  return map;
}

/**
 * Checks whether two track sets share genuine path+file identity (not just folder name).
 * Matches each incoming entry against an existing folder by relative sub-path AND file size/mtime.
 */
function findPathMatchedEntries(
  incomingEntries: ScanFileEntry[],
  existingFolderPath: string,
  existingFolderTracks: TrackMeta[]
): Set<string> {
  const matched = new Set<string>();
  const prefix = existingFolderPath ? `${existingFolderPath}/` : '';

  // Map existing track sub-path (relative to existingFolderPath) -> TrackMeta
  const existingBySubPath = new Map<string, TrackMeta>();
  for (const t of existingFolderTracks) {
    const sub = prefix && t.relativePath.startsWith(prefix)
      ? t.relativePath.slice(prefix.length)
      : t.relativePath;
    existingBySubPath.set(sub.toLowerCase(), t);
  }

  for (const entry of incomingEntries) {
    const candidate = existingBySubPath.get(entry.relativePath.toLowerCase());
    if (!candidate) continue;
    // Verify genuine file identity: size matches (and lastModified if both exist)
    const sizeMatches = candidate.size === entry.size;
    const mtimeMatches =
      !candidate.lastModified ||
      !entry.lastModified ||
      Math.abs(candidate.lastModified - entry.lastModified) < 2000;
    if (sizeMatches && mtimeMatches) {
      matched.add(entry.relativePath);
    }
  }
  return matched;
}

/**
 * Detects path-level duplicates between a newly scanned directory and the existing library:
 * - Same top-level directory re-imported (path + files match)
 * - Subdirectory of an already-imported directory (path + files match an existing subfolder path)
 * - Parent directory containing an already-imported directory (existing top-level folder sits inside incoming tree)
 * - Same folder name at a DIFFERENT real path (NOT a duplicate -> disambiguates top-level name so both coexist!)
 */
export async function detectDirectoryDuplicates(
  scanResult: ScanResult,
  existingLibrary: LibraryIndex | null,
  existingHandles: Record<string, FileSystemDirectoryHandle>
): Promise<DuplicateDetectionReport> {
  const defaultRoot = scanResult.rootName || '本地目录';

  if (!existingLibrary || existingLibrary.tracks.length === 0) {
    return {
      kind: 'none',
      matchedExistingPath: null,
      duplicateEntryPaths: new Set(),
      summary: '',
      effectiveRootName: defaultRoot,
      isFullyDuplicate: false,
    };
  }

  const existingFolderMap = getAllExistingFolders(existingLibrary.tracks);
  const existingTopLevels = new Set<string>();
  for (const t of existingLibrary.tracks) {
    const top = getTopLevelFolder(t.relativePath);
    if (top) existingTopLevels.add(top);
  }

  // 1. OS-level FileSystemDirectoryHandle identity & containment check (standalone Chromium)
  if (scanResult.rootHandle) {
    for (const [rootKey, savedHandle] of Object.entries(existingHandles)) {
      try {
        if (await savedHandle.isSameEntry(scanResult.rootHandle)) {
          const existingTracks = existingFolderMap.get(rootKey) ?? [];
          const dupPaths = findPathMatchedEntries(scanResult.audioFiles, rootKey, existingTracks);
          return {
            kind: 'same-root',
            matchedExistingPath: rootKey,
            duplicateEntryPaths: dupPaths,
            summary: `检测到该目录与已导入的顶级目录「${rootKey}」为同一本地路径（${dupPaths.size}/${scanResult.audioFiles.length} 首已存在）。`,
            effectiveRootName: rootKey,
            isFullyDuplicate: dupPaths.size === scanResult.audioFiles.length && scanResult.audioFiles.length > 0,
          };
        }
        // Is new directory a subdirectory inside an already-imported rootHandle?
        const subSegments = await savedHandle.resolve(scanResult.rootHandle);
        if (subSegments && subSegments.length > 0) {
          const matchedSubPath = `${rootKey}/${subSegments.join('/')}`;
          const existingTracks = existingFolderMap.get(matchedSubPath) ?? [];
          const dupPaths = findPathMatchedEntries(
            scanResult.audioFiles,
            matchedSubPath,
            existingTracks
          );
          return {
            kind: 'existing-subfolder',
            matchedExistingPath: matchedSubPath,
            duplicateEntryPaths: dupPaths,
            summary: `检测到该目录已是曲库中的子目录「${matchedSubPath}」（${dupPaths.size}/${scanResult.audioFiles.length} 首已存在），已默认取消勾选重复文件。`,
            effectiveRootName: defaultRoot,
            isFullyDuplicate: dupPaths.size === scanResult.audioFiles.length && scanResult.audioFiles.length > 0,
          };
        }
        // Does new directory contain an already-imported rootHandle as a subdirectory?
        const parentSegments = await scanResult.rootHandle.resolve(savedHandle);
        if (parentSegments && parentSegments.length > 0) {
          const nestedPrefix = `${parentSegments.join('/')}/`;
          const existingTracks = existingFolderMap.get(rootKey) ?? [];
          const existingSubs = new Map<string, TrackMeta>();
          for (const t of existingTracks) {
            const sub = t.relativePath.startsWith(`${rootKey}/`)
              ? t.relativePath.slice(rootKey.length + 1)
              : t.relativePath;
            existingSubs.set(sub.toLowerCase(), t);
          }
          const dupPaths = new Set<string>();
          for (const entry of scanResult.audioFiles) {
            if (entry.relativePath.startsWith(nestedPrefix)) {
              const sub = entry.relativePath.slice(nestedPrefix.length).toLowerCase();
              const candidate = existingSubs.get(sub);
              if (candidate && candidate.size === entry.size) {
                dupPaths.add(entry.relativePath);
              }
            }
          }
          return {
            kind: 'contains-existing',
            matchedExistingPath: rootKey,
            duplicateEntryPaths: dupPaths,
            summary: `检测到新目录包含了已导入的目录「${rootKey}」（位于 ${parentSegments.join('/')}，共 ${dupPaths.size} 首重复），已默认取消勾选重复项。`,
            effectiveRootName: defaultRoot,
            isFullyDuplicate: dupPaths.size === scanResult.audioFiles.length && scanResult.audioFiles.length > 0,
          };
        }
      } catch {
        // Handle permission might not be granted yet; fall back to path+fingerprint check below
      }
    }
  }

  // 2. Path + File Fingerprint structural check (works across iframe webkitdirectory, Safari & iPhone!)
  // Check against EVERY existing folder (both top-level folders AND nested subfolders!)
  let bestFolderMatch: {
    folderPath: string;
    isTopLevel: boolean;
    matchedPaths: Set<string>;
  } | null = null;

  for (const [folderPath, folderTracks] of existingFolderMap.entries()) {
    const folderBaseName = folderPath.split('/').pop() || folderPath;
    // Folder name must match the incoming rootName to be the same directory path node
    if (folderBaseName.toLowerCase() !== defaultRoot.toLowerCase()) continue;

    const matchedPaths = findPathMatchedEntries(scanResult.audioFiles, folderPath, folderTracks);
    if (matchedPaths.size > 0) {
      if (!bestFolderMatch || matchedPaths.size > bestFolderMatch.matchedPaths.size) {
        bestFolderMatch = {
          folderPath,
          isTopLevel: !folderPath.includes('/'),
          matchedPaths,
        };
      }
    }
  }

  if (bestFolderMatch && bestFolderMatch.matchedPaths.size > 0) {
    const total = scanResult.audioFiles.length;
    const dupCount = bestFolderMatch.matchedPaths.size;
    const isFully = dupCount === total && total > 0;
    const kind: DuplicateKind = bestFolderMatch.isTopLevel ? 'same-root' : 'existing-subfolder';
    const label = bestFolderMatch.isTopLevel ? '顶级目录' : '子目录';

    return {
      kind,
      matchedExistingPath: bestFolderMatch.folderPath,
      duplicateEntryPaths: bestFolderMatch.matchedPaths,
      summary: isFully
        ? `检测到与已有${label}「${bestFolderMatch.folderPath}」路径及文件完全重复（共 ${dupCount} 首）。无需重复导入，可直接更新本地文件关联。`
        : `检测到与已有${label}「${bestFolderMatch.folderPath}」路径部分重复（${dupCount}/${total} 首已存在），已自动取消勾选重复曲目。`,
      effectiveRootName: bestFolderMatch.isTopLevel ? bestFolderMatch.folderPath : defaultRoot,
      isFullyDuplicate: isFully,
    };
  }

  // 3. Check if incoming directory is a PARENT directory containing an already-imported top-level folder
  const parentMatchedDupPaths = new Set<string>();
  const containedExistingRoots: string[] = [];

  for (const topFolder of existingTopLevels) {
    const existingTracks = existingFolderMap.get(topFolder) ?? [];
    if (existingTracks.length === 0) continue;

    // Look for any folder segment in incoming entries matching topFolder
    const candidateSubPrefixes = new Set<string>();
    for (const entry of scanResult.audioFiles) {
      const segs = entry.folderPath.split('/').filter(Boolean);
      const idx = segs.findIndex((s) => s.toLowerCase() === topFolder.toLowerCase());
      if (idx >= 0) {
        candidateSubPrefixes.add(segs.slice(0, idx + 1).join('/'));
      }
    }

    for (const subPrefix of candidateSubPrefixes) {
      const existingBySub = new Map<string, TrackMeta>();
      for (const t of existingTracks) {
        const sub = t.relativePath.startsWith(`${topFolder}/`)
          ? t.relativePath.slice(topFolder.length + 1)
          : t.relativePath;
        existingBySub.set(sub.toLowerCase(), t);
      }

      let hits = 0;
      const localMatches: string[] = [];
      for (const entry of scanResult.audioFiles) {
        if (!entry.relativePath.startsWith(`${subPrefix}/`)) continue;
        const sub = entry.relativePath.slice(subPrefix.length + 1).toLowerCase();
        const candidate = existingBySub.get(sub);
        if (candidate && candidate.size === entry.size) {
          hits++;
          localMatches.push(entry.relativePath);
        }
      }

      if (hits > 0) {
        containedExistingRoots.push(topFolder);
        for (const p of localMatches) parentMatchedDupPaths.add(p);
      }
    }
  }

  if (parentMatchedDupPaths.size > 0) {
    const isFully =
      parentMatchedDupPaths.size === scanResult.audioFiles.length &&
      scanResult.audioFiles.length > 0;
    return {
      kind: 'contains-existing',
      matchedExistingPath: containedExistingRoots[0] || null,
      duplicateEntryPaths: parentMatchedDupPaths,
      summary: `检测到该目录包含已导入的子目录「${containedExistingRoots.join('、')}」（共 ${parentMatchedDupPaths.size} 首重复），已默认取消勾选重复文件。`,
      effectiveRootName: defaultRoot,
      isFullyDuplicate: isFully,
    };
  }

  // 4. Individual file fingerprint overlap check (e.g. files copied/re-selected)
  const existingExactFp = new Set<string>();
  const existingLooseFp = new Set<string>();
  for (const t of existingLibrary.tracks) {
    existingExactFp.add(fileFingerprint(t.fileName, t.size, t.lastModified));
    existingLooseFp.add(looseFingerprint(t.fileName, t.size));
  }

  const partialDupPaths = new Set<string>();
  for (const entry of scanResult.audioFiles) {
    const exact = fileFingerprint(entry.fileName, entry.size, entry.lastModified);
    const loose = looseFingerprint(entry.fileName, entry.size);
    if (existingExactFp.has(exact) || (entry.size > 0 && existingLooseFp.has(loose))) {
      partialDupPaths.add(entry.relativePath);
    }
  }

  // Disambiguate top-level folder name ONLY for single-root imports that collide with an existing
  // top-level folder whose contents/path are DIFFERENT (skip synthetic multi-folder container name)
  const isMultiFolderSelection =
    !scanResult.rootHandle &&
    (scanResult.rootName === '本地音乐目录' || scanResult.sourceKind === 'tauri-native') &&
    scanResult.audioFiles.some((e) => Boolean(e.folderPath));
  let effectiveRootName = defaultRoot;
  if (!isMultiFolderSelection && existingTopLevels.has(effectiveRootName)) {
    let suffix = 2;
    while (existingTopLevels.has(`${defaultRoot} (${suffix})`)) {
      suffix++;
    }
    effectiveRootName = `${defaultRoot} (${suffix})`;
  }

  if (partialDupPaths.size > 0) {
    return {
      kind: 'partial-files',
      matchedExistingPath: null,
      duplicateEntryPaths: partialDupPaths,
      summary: `检测到其中有 ${partialDupPaths.size} 首音频与曲库已有文件重复，已默认取消勾选（你可手动重新勾选）。`,
      effectiveRootName,
      isFullyDuplicate:
        partialDupPaths.size === scanResult.audioFiles.length && scanResult.audioFiles.length > 0,
    };
  }

  return {
    kind: 'none',
    matchedExistingPath: null,
    duplicateEntryPaths: new Set(),
    summary:
      effectiveRootName !== defaultRoot
        ? `检测到已有同名但内容不同的目录「${defaultRoot}」，新目录将自动命名为「${effectiveRootName}」以保留两者。`
        : '',
    effectiveRootName,
    isFullyDuplicate: false,
  };
}
