import React, {useMemo, useState} from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  ListMinus,
  ListPlus,
  Minus,
  Trash2,
  X,
} from 'lucide-react';
import {FolderNode} from '../types/music';

interface FolderTreeNavProps {
  root: FolderNode;
  selectedPath: string;
  isFolderViewActive: boolean;
  onSelectFolder: (path: string) => void;
  onEnqueueFolders: (folderPaths: string[]) => void;
  onRemoveFoldersFromQueue: (folderPaths: string[]) => void;
  onDeleteFolders: (folderPaths: string[]) => void;
}

function collectFolderPaths(node: FolderNode): string[] {
  const paths: string[] = [];
  if (node.path) paths.push(node.path);
  for (const child of node.children) {
    paths.push(...collectFolderPaths(child));
  }
  return paths;
}

function getMinimalSelectedPaths(selected: Set<string>): string[] {
  const list = Array.from(selected).filter(Boolean).sort((a, b) => a.length - b.length);
  const minimal: string[] = [];
  for (const path of list) {
    const coveredByParent = minimal.some((p) => path === p || path.startsWith(`${p}/`));
    if (!coveredByParent) minimal.push(path);
  }
  return minimal;
}

export const FolderTreeNav: React.FC<FolderTreeNavProps> = ({
  root,
  selectedPath,
  isFolderViewActive,
  onSelectFolder,
  onEnqueueFolders,
  onRemoveFoldersFromQueue,
  onDeleteFolders,
}) => {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    const init = new Set<string>(['']);
    for (const c of root.children) init.add(c.path);
    return init;
  });
  const [checkedFolders, setCheckedFolders] = useState<Set<string>>(new Set());
  const [confirmPath, setConfirmPath] = useState<string | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);

  React.useEffect(() => {
    if (!confirmPath) return;
    const t = window.setTimeout(() => setConfirmPath(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmPath]);

  React.useEffect(() => {
    if (!confirmBatchDelete) return;
    const t = window.setTimeout(() => setConfirmBatchDelete(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmBatchDelete]);

  const existingPaths = useMemo(() => new Set(collectFolderPaths(root)), [root]);

  const activeChecked = useMemo(() => {
    const valid = new Set<string>();
    checkedFolders.forEach((p) => {
      if (existingPaths.has(p)) valid.add(p);
    });
    return valid;
  }, [checkedFolders, existingPaths]);

  const minimalSelected = useMemo(() => getMinimalSelectedPaths(activeChecked), [activeChecked]);

  const toggleExpand = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const toggleCheckNode = (node: FolderNode, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!node.path) return;
    const subtreePaths = collectFolderPaths(node);
    const allChecked = subtreePaths.every((p) => activeChecked.has(p));

    setCheckedFolders((prev) => {
      const next = new Set<string>();
      prev.forEach((p) => {
        if (existingPaths.has(p)) next.add(p);
      });
      for (const p of subtreePaths) {
        if (allChecked) next.delete(p);
        else next.add(p);
      }
      return next;
    });
  };

  const handleBatchEnqueue = () => {
    if (minimalSelected.length === 0) return;
    onEnqueueFolders(minimalSelected);
    setCheckedFolders(new Set());
  };

  const handleBatchRemoveFromQueue = () => {
    if (minimalSelected.length === 0) return;
    onRemoveFoldersFromQueue(minimalSelected);
    setCheckedFolders(new Set());
  };

  React.useEffect(() => {
    setConfirmBatchDelete(false);
  }, [minimalSelected.length]);

  const handleBatchDelete = () => {
    if (minimalSelected.length === 0) return;
    if (!confirmBatchDelete) {
      setConfirmBatchDelete(true);
      return;
    }
    setConfirmBatchDelete(false);
    onDeleteFolders(minimalSelected);
    setCheckedFolders(new Set());
  };

  const handleSingleDelete = (folderPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConfirmPath(null);
    onDeleteFolders([folderPath]);
    setCheckedFolders((prev) => {
      const next = new Set(prev);
      prev.forEach((p) => {
        if (p === folderPath || p.startsWith(`${folderPath}/`)) next.delete(p);
      });
      return next;
    });
  };

  const renderNode = (node: FolderNode, depth: number) => {
    const hasChildren = node.children.length > 0;
    const isExpanded = expanded.has(node.path);
    const isSelected = isFolderViewActive && selectedPath === node.path;
    const isRoot = node.path === '';

    const subtreePaths = isRoot ? [] : collectFolderPaths(node);
    const checkedCount = isRoot
      ? 0
      : subtreePaths.reduce((acc, p) => acc + (activeChecked.has(p) ? 1 : 0), 0);
    const isChecked = !isRoot && subtreePaths.length > 0 && checkedCount === subtreePaths.length;
    const isIndeterminate = !isRoot && checkedCount > 0 && checkedCount < subtreePaths.length;

    return (
      <div key={node.path || '__root__'}>
        <div
          onClick={() => onSelectFolder(node.path)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectFolder(node.path);
            }
          }}
          className={`group flex items-center gap-1 py-1.5 pr-1.5 rounded-lg cursor-pointer transition-colors min-h-[36px] ${
            isSelected
              ? 'bg-accent/10 dark:bg-accent/15 text-accent font-medium'
              : isChecked
              ? 'bg-black/[0.04] dark:bg-white/[0.06] text-[#111318] dark:text-white'
              : 'text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
          }`}
          style={{paddingLeft: `${4 + depth * 12}px`}}
        >
          {hasChildren ? (
            <button
              type="button"
              onClick={(e) => toggleExpand(node.path, e)}
              aria-label={isExpanded ? '收起子目录' : '展开子目录'}
              className="w-5 h-5 flex items-center justify-center rounded text-neutral-400 hover:text-neutral-800 dark:hover:text-white shrink-0"
            >
              {isExpanded ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}

          {!isRoot && (
            <button
              type="button"
              onClick={(e) => toggleCheckNode(node, e)}
              aria-label={`选择目录 ${node.name}`}
              className="w-5 h-5 flex items-center justify-center shrink-0"
            >
              <span
                className={`w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center transition-colors ${
                  isChecked || isIndeterminate
                    ? 'bg-accent border-accent text-white'
                    : 'border-neutral-400/80 dark:border-neutral-600 hover:border-neutral-600 dark:hover:border-neutral-400'
                }`}
              >
                {isChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                {isIndeterminate && <Minus className="w-2.5 h-2.5 stroke-[3]" />}
              </span>
            </button>
          )}

          {isSelected || (isExpanded && hasChildren) ? (
            <FolderOpen className="w-4 h-4 shrink-0 opacity-85 ml-0.5" />
          ) : (
            <Folder className="w-4 h-4 shrink-0 opacity-70 ml-0.5" />
          )}

          <span className="text-sm truncate flex-1 ml-0.5">{node.name}</span>

          {!isRoot && confirmPath === node.path ? (
            <button
              type="button"
              onClick={(e) => handleSingleDelete(node.path, e)}
              className="h-6 px-1.5 rounded bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 transition-colors shrink-0 whitespace-nowrap"
            >
              确认删目录
            </button>
          ) : (
            <>
              <span className="text-xs font-mono-num text-neutral-400 dark:text-neutral-500 shrink-0 group-hover:hidden">
                {node.totalTrackCount}
              </span>

              {!isRoot ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmPath(node.path);
                  }}
                  title={`从曲库移除目录「${node.name}」（不删原文件）`}
                  aria-label={`移除目录 ${node.name}`}
                  className="hidden group-hover:flex w-6 h-6 items-center justify-center rounded text-neutral-400 hover:text-red-500 hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ) : (
                <span className="hidden group-hover:inline text-xs font-mono-num text-neutral-400 dark:text-neutral-500 shrink-0">
                  {node.totalTrackCount}
                </span>
              )}
            </>
          )}
        </div>

        {hasChildren && isExpanded && (
          <div>{node.children.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-1">
      {minimalSelected.length > 0 && (
        <div className="px-2 py-2 mb-1.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] text-xs space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-mono-num font-medium text-accent truncate">
              已选 {minimalSelected.length} 个目录
            </span>
            <button
              type="button"
              onClick={() => setCheckedFolders(new Set())}
              aria-label="取消选择目录"
              className="w-5 h-5 flex items-center justify-center rounded text-neutral-500 hover:text-neutral-900 dark:hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={handleBatchEnqueue}
              title="批量将已选目录下的歌曲追加到播放队列末尾（不打断当前播放）"
              className="h-7 px-1.5 rounded-md bg-accent text-white font-medium inline-flex items-center justify-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <ListPlus className="w-3 h-3 shrink-0" />
              <span>入队</span>
            </button>
            <button
              type="button"
              onClick={handleBatchRemoveFromQueue}
              title="批量从当前播放队列中移除已选目录下的歌曲"
              className="h-7 px-1.5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] text-[#111318] dark:text-neutral-100 font-medium inline-flex items-center justify-center gap-1 hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors whitespace-nowrap"
            >
              <ListMinus className="w-3 h-3 shrink-0" />
              <span>出队</span>
            </button>
            <button
              type="button"
              onClick={handleBatchDelete}
              title={
                confirmBatchDelete
                  ? '再次点击确认从曲库移除所选目录（不删除本地原文件）'
                  : '从曲库批量移除已选目录（不删除本地原文件）'
              }
              className={`h-7 px-1.5 rounded-md text-white font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                confirmBatchDelete
                  ? 'bg-red-700 ring-1 ring-red-400/70'
                  : 'bg-red-600/90 hover:bg-red-600'
              }`}
            >
              <Trash2 className="w-3 h-3 shrink-0" />
              <span>{confirmBatchDelete ? '确认删除' : '删除'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="space-y-0.5">{renderNode(root, 0)}</div>
    </div>
  );
};
