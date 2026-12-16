import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FolderSync,
  Minus,
  Music2,
  Search,
  X,
} from 'lucide-react';
import {ScanResult, ScanTreeNode} from '../types/music';
import {formatFileSize} from '../utils/audioMetadata';
import {DuplicateDetectionReport} from '../utils/duplicateDetector';

interface ImportConfirmModalProps {
  scanResult: ScanResult;
  isAppending?: boolean;
  duplicateReport?: DuplicateDetectionReport | null;
  onRelinkDuplicatesOnly?: () => void;
  onConfirm: (includedPaths: Set<string>, excludedPaths: string[]) => void;
  onCancel: () => void;
}

function collectAllFilePaths(node: ScanTreeNode): string[] {
  if (node.type === 'file') return [node.path];
  const res: string[] = [];
  for (const child of node.children || []) {
    res.push(...collectAllFilePaths(child));
  }
  return res;
}

function collectAllFolderPaths(node: ScanTreeNode): string[] {
  if (node.type !== 'folder') return [];
  const res = [node.path];
  for (const child of node.children || []) {
    if (child.type === 'folder') {
      res.push(...collectAllFolderPaths(child));
    }
  }
  return res;
}

function filterTreeByQuery(node: ScanTreeNode, query: string): ScanTreeNode | null {
  if (!query) return node;
  const q = query.toLowerCase();
  if (node.type === 'file') {
    return node.name.toLowerCase().includes(q) || node.path.toLowerCase().includes(q)
      ? node
      : null;
  }
  if (node.name.toLowerCase().includes(q) && node.path !== '') {
    return node;
  }
  const matchedChildren = (node.children || [])
    .map((c) => filterTreeByQuery(c, query))
    .filter((c): c is ScanTreeNode => c !== null);
  if (matchedChildren.length > 0 || node.path === '') {
    return {...node, children: matchedChildren};
  }
  return null;
}

function computeMinimalExcludedPaths(
  node: ScanTreeNode,
  included: Set<string>,
  out: string[]
) {
  if (node.type === 'file') {
    if (!included.has(node.path)) out.push(node.path);
    return;
  }
  const files = collectAllFilePaths(node);
  if (files.length === 0) return;
  const selectedCount = files.filter((p) => included.has(p)).length;
  if (selectedCount === 0 && node.path !== '') {
    out.push(`${node.path}/`);
    return;
  }
  if (selectedCount < files.length) {
    for (const child of node.children || []) {
      computeMinimalExcludedPaths(child, included, out);
    }
  }
}

interface TreeCheckRowProps {
  node: ScanTreeNode;
  depth: number;
  included: Set<string>;
  expanded: Set<string>;
  duplicatePaths?: Set<string>;
  onToggleExpand: (path: string) => void;
  onToggleNode: (node: ScanTreeNode, nextChecked: boolean) => void;
}

const TreeCheckRow: React.FC<TreeCheckRowProps> = ({
  node,
  depth,
  included,
  expanded,
  duplicatePaths,
  onToggleExpand,
  onToggleNode,
}) => {
  const checkboxRef = useRef<HTMLInputElement | null>(null);

  const filePaths = useMemo(() => collectAllFilePaths(node), [node]);
  const selectedCount = useMemo(
    () => filePaths.reduce((acc, p) => acc + (included.has(p) ? 1 : 0), 0),
    [filePaths, included]
  );
  const dupCountInNode = useMemo(() => {
    if (!duplicatePaths || duplicatePaths.size === 0) return 0;
    return filePaths.reduce((acc, p) => acc + (duplicatePaths.has(p) ? 1 : 0), 0);
  }, [filePaths, duplicatePaths]);

  const isFolder = node.type === 'folder';
  const isAllChecked = filePaths.length > 0 && selectedCount === filePaths.length;
  const isIndeterminate = selectedCount > 0 && selectedCount < filePaths.length;
  const isExpanded = expanded.has(node.path);
  const isDuplicateFile = !isFolder && Boolean(duplicatePaths?.has(node.path));
  const isAllDuplicateFolder = isFolder && filePaths.length > 0 && dupCountInNode === filePaths.length;

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = isIndeterminate;
    }
  }, [isIndeterminate]);

  return (
    <div>
      <div
        className={`group flex items-center gap-2 py-2 pr-3 rounded-lg transition-colors ${
          selectedCount === 0
            ? 'opacity-55 hover:opacity-85 hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
        }`}
        style={{paddingLeft: `${12 + depth * 20}px`}}
      >
        {isFolder ? (
          <button
            type="button"
            onClick={() => onToggleExpand(node.path)}
            aria-label={isExpanded ? '折叠目录' : '展开目录'}
            className="w-7 h-7 flex items-center justify-center rounded-md text-neutral-500 hover:text-neutral-900 dark:hover:text-white shrink-0"
          >
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        ) : (
          <span className="w-7 shrink-0" />
        )}

        <label className="relative flex items-center justify-center w-6 h-6 cursor-pointer shrink-0">
          <input
            ref={checkboxRef}
            type="checkbox"
            checked={isAllChecked}
            onChange={() => onToggleNode(node, !isAllChecked)}
            className="sr-only"
          />
          <span
            className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors ${
              isAllChecked || isIndeterminate
                ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                : 'border-neutral-400 dark:border-neutral-600 bg-transparent'
            }`}
          >
            {isAllChecked && <Check className="w-3 h-3 stroke-[2.8]" />}
            {isIndeterminate && <Minus className="w-3 h-3 stroke-[2.8]" />}
          </span>
        </label>

        {isFolder ? (
          <button
            type="button"
            onClick={() => onToggleExpand(node.path)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            {isExpanded ? (
              <FolderOpen className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
            ) : (
              <Folder className="w-4 h-4 text-neutral-500 dark:text-neutral-400 shrink-0" />
            )}
            <span className="text-sm font-medium text-[#111318] dark:text-[#F3F4F6] truncate">
              {node.name}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onToggleNode(node, !isAllChecked)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <Music2 className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0" />
            <span className="text-sm text-[#111318] dark:text-neutral-200 truncate">
              {node.name}
            </span>
          </button>
        )}

        <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 font-mono-num shrink-0">
          {isFolder ? (
            <>
              {isAllDuplicateFolder && (
                <>
                  <span className="text-amber-600 dark:text-amber-400">目录已存在</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>
                {selectedCount}/{filePaths.length} 首
              </span>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">{formatFileSize(node.size)}</span>
            </>
          ) : (
            <>
              {isDuplicateFile && (
                <>
                  <span className="text-amber-600 dark:text-amber-400">已存在</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              {node.hasLrc && (
                <>
                  <span className="text-[#D94A2B] dark:text-[#E85D3F]">LRC</span>
                  <span aria-hidden="true">·</span>
                </>
              )}
              <span>{node.format}</span>
              <span aria-hidden="true">·</span>
              <span className="hidden sm:inline">{formatFileSize(node.size)}</span>
            </>
          )}
        </div>
      </div>

      {isFolder && isExpanded && node.children && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <TreeCheckRow
              key={child.path || child.name}
              node={child}
              depth={depth + 1}
              included={included}
              expanded={expanded}
              duplicatePaths={duplicatePaths}
              onToggleExpand={onToggleExpand}
              onToggleNode={onToggleNode}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export const ImportConfirmModal: React.FC<ImportConfirmModalProps> = ({
  scanResult,
  isAppending = false,
  duplicateReport,
  onRelinkDuplicatesOnly,
  onConfirm,
  onCancel,
}) => {
  const allFilePaths = useMemo(
    () => scanResult.audioFiles.map((f) => f.relativePath),
    [scanResult]
  );
  const allFolderPaths = useMemo(() => collectAllFolderPaths(scanResult.tree), [scanResult]);
  const duplicatePaths = duplicateReport?.duplicateEntryPaths;

  // Auto-uncheck detected path-level duplicates by default
  const [included, setIncluded] = useState<Set<string>>(() => {
    if (duplicatePaths && duplicatePaths.size > 0) {
      return new Set(allFilePaths.filter((p) => !duplicatePaths.has(p)));
    }
    return new Set(allFilePaths);
  });

  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const initial = new Set<string>(['']);
    for (const child of scanResult.tree.children || []) {
      if (child.type === 'folder') initial.add(child.path);
    }
    return initial;
  });
  const [query, setQuery] = useState('');

  const filteredTree = useMemo(
    () => filterTreeByQuery(scanResult.tree, query.trim()) ?? scanResult.tree,
    [scanResult.tree, query]
  );

  const handleToggleExpand = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleToggleNode = (node: ScanTreeNode, nextChecked: boolean) => {
    const targets = collectAllFilePaths(node);
    setIncluded((prev) => {
      const next = new Set(prev);
      for (const p of targets) {
        if (nextChecked) next.add(p);
        else next.delete(p);
      }
      return next;
    });
  };

  const handleConfirm = () => {
    const excluded: string[] = [];
    computeMinimalExcludedPaths(scanResult.tree, included, excluded);
    onConfirm(included, excluded);
  };

  const selectedCount = included.size;
  const totalCount = allFilePaths.length;
  const excludedCount = totalCount - selectedCount;
  const duplicateCount = duplicatePaths?.size ?? 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm sm:p-6">
      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#13151B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 pt-5 pb-4 border-b border-black/[0.08] dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#111318] dark:text-white tracking-tight">
              {isAppending ? `追加目录「${scanResult.rootName}」` : '确认导入目录结构'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
              {isAppending
                ? '取消勾选可排除不需要的子目录或音频；确认后将追加到现有曲库，不会清空已导入目录与当前播放队列。'
                : '取消勾选即可排除不需要的子目录或音频文件；仅记录相对路径与元信息，原音频文件不移动不复制。'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="取消导入"
            className="min-w-[40px] min-h-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Path Duplicate Detection Notice */}
        {duplicateReport && duplicateReport.summary && (
          <div
            className={`px-5 sm:px-6 py-3 border-b text-xs space-y-2 ${
              duplicateCount > 0
                ? 'bg-amber-500/10 border-amber-500/20 text-amber-800 dark:text-amber-200'
                : 'bg-black/[0.03] dark:bg-white/[0.04] border-black/[0.06] dark:border-white/[0.06] text-neutral-700 dark:text-neutral-300'
            }`}
          >
            <div className="flex items-start gap-2">
              {duplicateCount > 0 && (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              )}
              <p className="leading-relaxed flex-1">{duplicateReport.summary}</p>
            </div>

            {duplicateCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {onRelinkDuplicatesOnly && (
                  <button
                    type="button"
                    onClick={onRelinkDuplicatesOnly}
                    className="h-7 px-3 rounded-md bg-amber-600 text-white font-medium inline-flex items-center gap-1.5 hover:bg-amber-700 transition-colors whitespace-nowrap"
                  >
                    <FolderSync className="w-3.5 h-3.5" />
                    <span>仅更新本地文件关联（不重复导入）</span>
                  </button>
                )}
                {!duplicateReport.isFullyDuplicate && (
                  <button
                    type="button"
                    onClick={() =>
                      setIncluded(new Set(allFilePaths.filter((p) => !duplicatePaths?.has(p))))
                    }
                    className="h-7 px-2.5 rounded-md border border-amber-600/30 text-amber-800 dark:text-amber-200 hover:bg-amber-500/15 transition-colors whitespace-nowrap"
                  >
                    仅保留未导入项 ({totalCount - duplicateCount})
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Filter & bulk controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-3 bg-black/[0.02] dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="按目录名或文件名筛选..."
              className="w-full h-9 pl-9 pr-3 rounded-lg bg-white dark:bg-[#0B0C0F] border border-black/10 dark:border-white/10 text-sm text-[#111318] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#D94A2B] dark:focus:border-[#E85D3F]"
            />
          </div>

          <div className="flex items-center gap-3 text-xs font-medium">
            <button
              type="button"
              onClick={() => setIncluded(new Set(allFilePaths))}
              className="text-neutral-600 dark:text-neutral-300 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors whitespace-nowrap py-1"
            >
              全选
            </button>
            <span className="text-neutral-300 dark:text-neutral-700">/</span>
            <button
              type="button"
              onClick={() => setIncluded(new Set())}
              className="text-neutral-600 dark:text-neutral-300 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors whitespace-nowrap py-1"
            >
              全部排除
            </button>
            <span className="text-neutral-300 dark:text-neutral-700">/</span>
            <button
              type="button"
              onClick={() =>
                setExpanded(
                  expanded.size >= allFolderPaths.length
                    ? new Set([''])
                    : new Set(allFolderPaths)
                )
              }
              className="text-neutral-600 dark:text-neutral-300 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] transition-colors whitespace-nowrap py-1"
            >
              {expanded.size >= allFolderPaths.length ? '收起目录' : '展开全部'}
            </button>
          </div>
        </div>

        {/* Directory tree preview */}
        <div className="flex-1 overflow-y-auto px-2 sm:px-3 py-3 min-h-[260px]">
          <TreeCheckRow
            node={filteredTree}
            depth={0}
            included={included}
            expanded={expanded}
            duplicatePaths={duplicatePaths}
            onToggleExpand={handleToggleExpand}
            onToggleNode={handleToggleNode}
          />
        </div>

        {/* Footer summary & confirm */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-black/[0.08] dark:border-white/[0.08] bg-black/[0.02] dark:bg-white/[0.02] pb-safe">
          <div className="text-xs text-neutral-600 dark:text-neutral-400 font-mono-num">
            <span>已保留 {selectedCount} / {totalCount} 首曲目</span>
            {duplicateCount > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-amber-600 dark:text-amber-400">
                  重复 {duplicateCount} 首
                </span>
              </>
            )}
            {excludedCount > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-[#D94A2B] dark:text-[#E85D3F]">已排除 {excludedCount} 项</span>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onCancel}
              className="h-10 px-4 rounded-lg border border-black/10 dark:border-white/10 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
            >
              取消
            </button>
            {selectedCount === 0 && duplicateCount > 0 && onRelinkDuplicatesOnly ? (
              <button
                type="button"
                onClick={onRelinkDuplicatesOnly}
                className="h-10 px-5 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                更新本地文件关联
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={handleConfirm}
                className="h-10 px-5 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-opacity whitespace-nowrap"
              >
                确认导入 ({selectedCount})
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
