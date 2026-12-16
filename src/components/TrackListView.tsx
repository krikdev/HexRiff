import React, {useEffect, useMemo, useState} from 'react';
import {
  Check,
  ChevronRight,
  CornerDownRight,
  Folder,
  ListMinus,
  ListPlus,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {FolderNode, Playlist, TrackMeta} from '../types/music';
import {formatDuration, formatFileSize} from '../utils/audioMetadata';
import {collectFolderTrackIds} from '../utils/directoryScanner';
import {CoverArt} from './CoverArt';

interface TrackListViewProps {
  viewKind: 'folder' | 'playlist';
  folderNode: FolderNode | null;
  rootName: string;
  playlist: Playlist | null;
  trackMap: Map<string, TrackMeta>;
  currentTrackId: string | null;
  isPlaying: boolean;
  isTrackPlayable: (relativePath: string) => boolean;
  getTrackCoverUrl: (track: TrackMeta) => string | null;
  onNavigateFolder: (folderPath: string) => void;
  onPlayTracks: (trackIds: string[], startTrackId?: string, sourceLabel?: string) => void;
  onPlaySingleTrack: (trackId: string) => void;
  onEnqueueTracks: (trackIds: string[]) => void;
  onEnqueueFolders: (folderPaths: string[]) => void;
  onRemoveFoldersFromQueue: (folderPaths: string[]) => void;
  onOpenAddToPlaylist: (trackIds: string[]) => void;
  onRenamePlaylist: (playlistId: string, nextName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRemoveFromPlaylist: (playlistId: string, trackId: string) => void;
  onRemoveManyFromPlaylist: (playlistId: string, trackIds: string[]) => void;
  onDeleteTracks: (trackIds: string[]) => void;
  onDeleteFolders: (folderPaths: string[]) => void;
}

export const TrackListView: React.FC<TrackListViewProps> = ({
  viewKind,
  folderNode,
  rootName,
  playlist,
  trackMap,
  currentTrackId,
  isPlaying,
  isTrackPlayable,
  getTrackCoverUrl,
  onNavigateFolder,
  onPlayTracks,
  onPlaySingleTrack,
  onEnqueueTracks,
  onEnqueueFolders,
  onRemoveFoldersFromQueue,
  onOpenAddToPlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRemoveFromPlaylist,
  onRemoveManyFromPlaylist,
  onDeleteTracks,
  onDeleteFolders,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedFolderPaths, setSelectedFolderPaths] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteFolderPath, setConfirmDeleteFolderPath] = useState<string | null>(null);

  // Clear stale selections when switching folders or playlists
  useEffect(() => {
    setSelectedIds(new Set());
    setSelectedFolderPaths(new Set());
    setFocusedId(null);
    setConfirmDeleteFolderPath(null);
  }, [viewKind, folderNode?.path, playlist?.id]);

  // Auto-reset folder delete confirmation after 4 seconds
  useEffect(() => {
    if (!confirmDeleteFolderPath) return;
    const timer = window.setTimeout(() => setConfirmDeleteFolderPath(null), 4000);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteFolderPath]);

  // Breadcrumbs for folder mode
  const breadcrumbs = useMemo(() => {
    if (viewKind !== 'folder' || !folderNode) return [];
    const items: Array<{label: string; path: string}> = [{label: rootName, path: ''}];
    if (!folderNode.path) return items;
    const segments = folderNode.path.split('/').filter(Boolean);
    let acc = '';
    for (const seg of segments) {
      acc = acc ? `${acc}/${seg}` : seg;
      items.push({label: seg, path: acc});
    }
    return items;
  }, [viewKind, folderNode, rootName]);

  // Direct tracks for current view
  const rawTrackIds = useMemo(() => {
    if (viewKind === 'folder' && folderNode) {
      return folderNode.trackIds;
    }
    if (viewKind === 'playlist' && playlist) {
      return playlist.trackIds;
    }
    return [];
  }, [viewKind, folderNode, playlist]);

  const recursiveFolderTrackIds = useMemo(() => {
    if (viewKind !== 'folder' || !folderNode) return [];
    return collectFolderTrackIds(folderNode, true);
  }, [viewKind, folderNode]);

  const directTracks = useMemo(() => {
    return rawTrackIds
      .map((id) => trackMap.get(id))
      .filter((t): t is TrackMeta => Boolean(t));
  }, [rawTrackIds, trackMap]);

  const filteredSubfolders = useMemo(() => {
    if (viewKind !== 'folder' || !folderNode) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return folderNode.children;
    return folderNode.children.filter((c) => c.name.toLowerCase().includes(q));
  }, [viewKind, folderNode, searchQuery]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return directTracks;
    const pool =
      viewKind === 'folder' && folderNode
        ? recursiveFolderTrackIds
            .map((id) => trackMap.get(id))
            .filter((t): t is TrackMeta => Boolean(t))
        : directTracks;

    return pool.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.fileName.toLowerCase().includes(q)
    );
  }, [directTracks, searchQuery, viewKind, folderNode, recursiveFolderTrackIds, trackMap]);

  const toggleSelectTrack = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectFolder = (path: string) => {
    setSelectedFolderPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const allSubfoldersSelected =
    filteredSubfolders.length > 0 &&
    filteredSubfolders.every((sub) => selectedFolderPaths.has(sub.path));

  const toggleSelectAllSubfolders = () => {
    if (allSubfoldersSelected) {
      setSelectedFolderPaths(new Set());
    } else {
      setSelectedFolderPaths(new Set(filteredSubfolders.map((sub) => sub.path)));
    }
  };

  const allVisibleSelected =
    filteredTracks.length > 0 && filteredTracks.every((t) => selectedIds.has(t.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredTracks.map((t) => t.id)));
    }
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const contextTitle =
    viewKind === 'folder' ? folderNode?.name || rootName : playlist?.name || '歌单';

  const hasSubfolders = viewKind === 'folder' && (folderNode?.children.length ?? 0) > 0;

  return (
    <div className="relative flex flex-col h-full min-h-0">
      {/* Contextual Header & Actions */}
      <div className="px-4 sm:px-6 pt-3.5 pb-3 border-b border-black/[0.08] dark:border-white/[0.08] shrink-0 space-y-2.5">
        {viewKind === 'folder' && folderNode ? (
          <>
            {/* Row 1: Dedicated full-width Breadcrumbs */}
            {breadcrumbs.length > 0 && (
              <nav
                aria-label="目录路径"
                className="flex items-center gap-1 text-sm text-neutral-500 dark:text-neutral-400 overflow-x-auto w-full py-0.5"
              >
                {breadcrumbs.map((bc, idx) => (
                  <React.Fragment key={bc.path || '__root__'}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />}
                    <button
                      type="button"
                      onClick={() => {
                        clearSelection();
                        onNavigateFolder(bc.path);
                      }}
                      className={`whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white ${
                        idx === breadcrumbs.length - 1
                          ? 'font-semibold text-[#111318] dark:text-white'
                          : ''
                      }`}
                    >
                      {bc.label}
                    </button>
                  </React.Fragment>
                ))}
              </nav>
            )}

            {/* Row 2: Search Box (left) + Primary Actions (right) */}
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1 min-w-0 sm:max-w-md">
                <Search className="w-4 h-4 text-neutral-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索曲目..."
                  className="w-full h-9 pl-8 sm:pl-9 pr-7 sm:pr-8 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] text-xs sm:text-sm text-[#111318] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#D94A2B] dark:focus:border-[#E85D3F]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="清空搜索"
                    className="absolute right-1.5 sm:right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {recursiveFolderTrackIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlayTracks(recursiveFolderTrackIds, recursiveFolderTrackIds[0], folderNode.name)
                    }
                    title="追加当前目录及子目录全部歌曲到播放队列并播放"
                    className="h-9 px-3 sm:px-3.5 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current shrink-0" />
                    <span>播放全部</span>
                  </button>
                )}
                {folderNode.path !== '' &&
                  (confirmDeleteFolderPath === folderNode.path ? (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteFolderPath(null);
                          onDeleteFolders([folderNode.path]);
                        }}
                        className="h-9 px-2.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition-colors whitespace-nowrap"
                      >
                        确认
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFolderPath(null)}
                        className="h-9 px-2 rounded-lg border border-black/10 dark:border-white/10 text-xs text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] whitespace-nowrap"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteFolderPath(folderNode.path)}
                      title={`从曲库移除目录「${folderNode.name}」（本地原文件不受影响）`}
                      className="h-9 px-2.5 rounded-lg border border-black/10 dark:border-white/10 inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-red-500 hover:border-red-500/40 transition-colors whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>移除目录</span>
                    </button>
                  ))}
              </div>
            </div>
          </>
        ) : (
          /* Playlist Header */
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                {playlist && isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (renameDraft.trim()) {
                        onRenamePlaylist(playlist.id, renameDraft.trim());
                      }
                      setIsRenaming(false);
                    }}
                    className="flex items-center gap-2 max-w-md"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="h-9 px-3 rounded-lg bg-black/[0.04] dark:bg-[#0B0C0F] border border-[#D94A2B] dark:border-[#E85D3F] text-base font-semibold text-[#111318] dark:text-white flex-1 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-xs font-medium whitespace-nowrap"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRenaming(false)}
                      className="h-9 px-2.5 rounded-lg text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                    >
                      取消
                    </button>
                  </form>
                ) : (
                  <h1 className="text-xl sm:text-2xl font-semibold text-[#111318] dark:text-white tracking-tight truncate">
                    {contextTitle}
                  </h1>
                )}
                <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 font-mono-num">
                  <span>本地歌单</span>
                  <span aria-hidden="true">·</span>
                  <span>{directTracks.length} 首曲目</span>
                </div>
              </div>

              {playlist && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={directTracks.length === 0}
                    onClick={() =>
                      onPlayTracks(
                        directTracks.map((t) => t.id),
                        directTracks[0]?.id,
                        playlist.name
                      )
                    }
                    className="h-9 px-3.5 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>播放全部</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenameDraft(playlist.name);
                      setIsRenaming(true);
                    }}
                    aria-label="重命名歌单"
                    className="h-9 w-9 rounded-lg border border-black/10 dark:border-white/10 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeletePlaylist(playlist.id)}
                    aria-label="删除歌单"
                    className="h-9 w-9 rounded-lg border border-black/10 dark:border-white/10 flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:text-red-500 hover:border-red-500/40 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {/* Playlist Search Bar */}
            <div className="flex items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜索歌单内曲目..."
                  className="w-full h-9 pl-9 pr-8 rounded-lg bg-black/[0.03] dark:bg-white/[0.04] border border-black/[0.08] dark:border-white/[0.08] text-sm text-[#111318] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#D94A2B] dark:focus:border-[#E85D3F]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="清空搜索"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <span className="hidden sm:inline text-xs text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                双击单曲仅追加并播放该曲
              </span>
            </div>
          </>
        )}
      </div>

      {/* Scrollable Content: Subfolders + Track Table */}
      <div className="flex-1 overflow-y-auto px-2 sm:px-5 pb-36">
        {/* Subfolder entries with batch select & queue/delete actions (clean wide rows, no right action buttons) */}
        {viewKind === 'folder' && filteredSubfolders.length > 0 && (
          <div className="pt-3 mb-4">
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 shrink-0">
                <button
                  type="button"
                  onClick={toggleSelectAllSubfolders}
                  className="inline-flex items-center gap-2 hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap"
                >
                  <span
                    className={`w-[16px] h-[16px] rounded-[4px] border flex items-center justify-center transition-colors ${
                      allSubfoldersSelected
                        ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                        : 'border-neutral-400 dark:border-neutral-600'
                    }`}
                  >
                    {allSubfoldersSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span className="font-medium">
                    {allSubfoldersSelected ? '取消' : `子目录 (${filteredSubfolders.length})`}
                  </span>
                </button>
              </div>

              {selectedFolderPaths.size > 0 && (
                <div className="flex items-center gap-1.5 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onEnqueueFolders(Array.from(selectedFolderPaths));
                      setSelectedFolderPaths(new Set());
                    }}
                    title="批量将已选目录下的歌曲追加到播放队列（不打断当前播放）"
                    className="h-7 px-2.5 rounded-md bg-[#D94A2B] dark:bg-[#E85D3F] text-white font-medium inline-flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    <span>入队</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveFoldersFromQueue(Array.from(selectedFolderPaths));
                      setSelectedFolderPaths(new Set());
                    }}
                    title="批量从当前播放队列移除已选目录下的歌曲"
                    className="h-7 px-2.5 rounded-md bg-black/[0.06] dark:bg-white/[0.08] text-[#111318] dark:text-neutral-100 font-medium inline-flex items-center gap-1 hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors whitespace-nowrap"
                  >
                    <ListMinus className="w-3.5 h-3.5" />
                    <span>出队</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteFolders(Array.from(selectedFolderPaths));
                      setSelectedFolderPaths(new Set());
                    }}
                    title="从曲库批量移除已选目录（本地原文件不受影响）"
                    className="h-7 px-2.5 rounded-md bg-red-600 text-white font-medium inline-flex items-center gap-1 hover:bg-red-700 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>删除</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedFolderPaths(new Set())}
                    aria-label="取消选择目录"
                    className="w-6 h-6 flex items-center justify-center rounded text-neutral-400 hover:text-[#111318] dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 2xl:grid-cols-2 gap-2">
              {filteredSubfolders.map((sub) => {
                const isFolderChecked = selectedFolderPaths.has(sub.path);
                return (
                  <div
                    key={sub.path}
                    className={`group flex items-center gap-2 px-2.5 py-2.5 rounded-xl border transition-colors min-h-[52px] ${
                      isFolderChecked
                        ? 'border-[#D94A2B]/50 dark:border-[#E85D3F]/50 bg-[#D94A2B]/[0.04] dark:bg-[#E85D3F]/[0.07]'
                        : 'border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#13151B] hover:border-black/15 dark:hover:border-white/15'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectFolder(sub.path);
                      }}
                      aria-label={`选择子目录 ${sub.name}`}
                      className="w-8 h-8 flex items-center justify-center shrink-0"
                    >
                      <span
                        className={`w-[16px] h-[16px] rounded-[4px] border flex items-center justify-center transition-colors ${
                          isFolderChecked
                            ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                            : 'border-neutral-400/80 dark:border-neutral-600 hover:border-neutral-600 dark:hover:border-neutral-400'
                        }`}
                      >
                        {isFolderChecked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        clearSelection();
                        onNavigateFolder(sub.path);
                      }}
                      className="flex items-center justify-between gap-3 flex-1 min-w-0 text-left pr-1"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Folder className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#111318] dark:text-neutral-100 truncate">
                            {sub.name}
                          </p>
                          <p className="sm:hidden text-xs text-neutral-500 dark:text-neutral-400 font-mono-num">
                            {sub.totalTrackCount} 首 · {formatFileSize(sub.totalSize)}
                          </p>
                        </div>
                      </div>
                      <span className="hidden sm:inline text-xs text-neutral-500 dark:text-neutral-400 font-mono-num whitespace-nowrap shrink-0">
                        {sub.totalTrackCount} 首 · {formatFileSize(sub.totalSize)}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tracks section (checkboxes always visible by default) */}
        {filteredTracks.length > 0 ? (
          <div>
            {/* Flush sticky header bar (no top gap, single-row compact actions) */}
            <div className="sticky top-0 z-10 -mx-2 sm:-mx-5 px-4 sm:px-8 py-2.5 mb-1 border-b border-black/[0.06] dark:border-white/[0.06] bg-[#F7F7F8] dark:bg-[#0B0C0F] flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <button
                type="button"
                onClick={toggleSelectAll}
                className="inline-flex items-center gap-2 py-0.5 hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                <span
                  className={`w-[17px] h-[17px] rounded-[4px] border flex items-center justify-center transition-colors shrink-0 ${
                    allVisibleSelected
                      ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                      : 'border-neutral-400 dark:border-neutral-600'
                  }`}
                >
                  {allVisibleSelected && <Check className="w-3 h-3 stroke-[2.8]" />}
                </span>
                <span>
                  {allVisibleSelected
                    ? '取消'
                    : selectedIds.size > 0
                    ? `已选 ${selectedIds.size}`
                    : `全选 (${filteredTracks.length})`}
                </span>
              </button>

              {selectedIds.size > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAddToPlaylist(Array.from(selectedIds));
                      clearSelection();
                    }}
                    title="将已选歌曲加入歌单"
                    className="h-7 px-2.5 rounded-md bg-[#D94A2B] dark:bg-[#E85D3F] hover:opacity-90 text-white text-xs font-medium inline-flex items-center gap-1 transition-opacity whitespace-nowrap"
                  >
                    <ListPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>入单</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onEnqueueTracks(Array.from(selectedIds));
                      clearSelection();
                    }}
                    title="将已选歌曲追加到播放队列"
                    className="h-7 px-2.5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.1] dark:hover:bg-white/[0.15] text-[#111318] dark:text-neutral-100 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                    <span>入队</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const ids = Array.from(selectedIds);
                      if (viewKind === 'playlist' && playlist) {
                        onRemoveManyFromPlaylist(playlist.id, ids);
                      } else {
                        onDeleteTracks(ids);
                      }
                      clearSelection();
                    }}
                    title={
                      viewKind === 'playlist'
                        ? '批量从当前歌单移除所选曲目'
                        : '从曲库批量移除所选曲目（本地原文件不受影响）'
                    }
                    className="h-7 px-2.5 rounded-md bg-red-600/90 hover:bg-red-600 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3 h-3 shrink-0" />
                    <span>{viewKind === 'playlist' ? '移出' : '删除'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={clearSelection}
                    aria-label="取消选择"
                    className="w-6 h-6 flex items-center justify-center rounded-md text-neutral-400 hover:text-[#111318] dark:hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
              {filteredTracks.map((track, index) => {
                const isCurrent = track.id === currentTrackId;
                const playable = isTrackPlayable(track.relativePath);
                const isSelected = selectedIds.has(track.id);
                const isFocused = focusedId === track.id;
                const coverUrl = getTrackCoverUrl(track);

                return (
                  <div
                    key={track.id}
                    onClick={() => setFocusedId(track.id)}
                    onDoubleClick={() => onPlaySingleTrack(track.id)}
                    title="双击追加并播放此曲"
                    className={`group flex items-center gap-2.5 sm:gap-3 px-2 sm:px-3 py-2 rounded-lg transition-colors min-h-[58px] select-none cursor-default ${
                      isCurrent
                        ? 'bg-[#D94A2B]/8 dark:bg-[#E85D3F]/12'
                        : isSelected || isFocused
                        ? 'bg-black/[0.04] dark:bg-white/[0.05]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {/* Permanent default checkbox on the left of every song */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelectTrack(track.id);
                      }}
                      onDoubleClick={(e) => e.stopPropagation()}
                      aria-label={`选择 ${track.title}`}
                      className="w-8 h-8 flex items-center justify-center shrink-0"
                    >
                      <span
                        className={`w-[17px] h-[17px] rounded-[4px] border flex items-center justify-center transition-colors ${
                          isSelected
                            ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                            : 'border-neutral-400/80 dark:border-neutral-600 hover:border-neutral-600 dark:hover:border-neutral-400'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[2.8]" />}
                      </span>
                    </button>

                    {/* Track number / playing indicator (desktop) */}
                    <span className="w-6 text-center text-xs font-mono-num text-neutral-400 shrink-0 hidden sm:flex items-center justify-center">
                      {isCurrent && isPlaying ? (
                        <Play className="w-3.5 h-3.5 fill-[#D94A2B] text-[#D94A2B] dark:fill-[#E85D3F] dark:text-[#E85D3F]" />
                      ) : (
                        <span>{String(index + 1).padStart(2, '0')}</span>
                      )}
                    </span>

                    {/* Cover + Title / Metadata */}
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <CoverArt
                        src={coverUrl}
                        alt={track.title}
                        sizeClass="w-10 h-10"
                        roundedClass="rounded-md"
                      />
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-medium truncate ${
                            isCurrent
                              ? 'text-[#D94A2B] dark:text-[#E85D3F]'
                              : playable
                              ? 'text-[#111318] dark:text-[#F3F4F6]'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          {track.title}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                          <span className="truncate">{track.artist}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num shrink-0">{track.format}</span>
                          {(track.lyricPath || track.inlineLyrics) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="shrink-0">词</span>
                            </>
                          )}
                          {!playable && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-600 dark:text-amber-400 shrink-0">
                                待关联本地文件
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Size & Duration */}
                    <div className="hidden md:flex items-center gap-4 text-xs font-mono-num text-neutral-400 dark:text-neutral-500 shrink-0">
                      <span className="w-16 text-right">{formatFileSize(track.size)}</span>
                      <span className="w-11 text-right">{formatDuration(track.duration)}</span>
                    </div>

                    {/* Row quick actions */}
                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onDoubleClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlaySingleTrack(track.id);
                        }}
                        title="追加并播放此曲"
                        aria-label={`追加并播放 ${track.title}`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenAddToPlaylist([track.id]);
                        }}
                        title="加入歌单"
                        aria-label={`将 ${track.title} 加入歌单`}
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEnqueueTracks([track.id]);
                        }}
                        title="追加到播放队列"
                        aria-label={`将 ${track.title} 追加到播放队列`}
                        className="hidden sm:flex w-9 h-9 rounded-lg items-center justify-center text-neutral-400 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                      >
                        <CornerDownRight className="w-4 h-4" />
                      </button>
                      {viewKind === 'playlist' && playlist ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveFromPlaylist(playlist.id, track.id);
                          }}
                          title="从歌单移除"
                          aria-label={`从歌单移除 ${track.title}`}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTracks([track.id]);
                          }}
                          title="从曲库删除（不删本地原文件）"
                          aria-label={`从曲库删除 ${track.title}`}
                          className="w-9 h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          !hasSubfolders && (
            <div className="py-16 text-center px-6">
              <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                {searchQuery
                  ? '没有匹配该关键词的曲目'
                  : viewKind === 'playlist'
                  ? '此歌单还没有添加歌曲'
                  : '当前目录下暂无直属音频文件'}
              </p>
              <p className="mt-1.5 text-xs text-neutral-500">
                {viewKind === 'playlist'
                  ? '前往任意文件夹，勾选歌曲或点击右侧「+」即可单个或批量加入歌单。'
                  : '可以切换左侧目录树或搜索其他文件夹。'}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
};
