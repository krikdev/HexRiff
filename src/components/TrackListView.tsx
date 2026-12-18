import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {useVirtualizer} from '@tanstack/react-virtual';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  ChevronRight,
  CornerDownRight,
  Folder,
  LayoutGrid,
  List,
  ListEnd,
  ListMinus,
  ListPlus,
  Pencil,
  Play,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  FolderNode,
  Playlist,
  SortDirection,
  TrackMeta,
  TrackSortField,
} from '../types/music';
import {formatDuration, formatFileSize} from '../utils/audioMetadata';
import {collectFolderTrackIds} from '../utils/directoryScanner';
import {CoverArt} from './CoverArt';
import {PlaylistCover} from './PlaylistCover';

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
  onPlayNextTracks: (trackIds: string[]) => void;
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

const SORT_OPTIONS: Array<{field: TrackSortField; label: string}> = [
  {field: 'default', label: '默认顺序'},
  {field: 'title', label: '歌名'},
  {field: 'artist', label: '歌手'},
  {field: 'format', label: '格式'},
  {field: 'size', label: '体积'},
  {field: 'duration', label: '时长'},
];

const ROW_ESTIMATE_PX = 60;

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
  onPlayNextTracks,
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
  const [sortField, setSortField] = useState<TrackSortField>('default');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [subfolderViewMode, setSubfolderViewMode] = useState<'list' | 'grid'>(() => {
    try {
      return window.localStorage.getItem('hexriff_subfolder_view') === 'grid' ? 'grid' : 'list';
    } catch {
      return 'list';
    }
  });

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const trackListAnchorRef = useRef<HTMLDivElement | null>(null);
  const [scrollMargin, setScrollMargin] = useState(0);

  // Persist subfolder view mode
  useEffect(() => {
    try {
      window.localStorage.setItem('hexriff_subfolder_view', subfolderViewMode);
    } catch {
      // ignore storage errors
    }
  }, [subfolderViewMode]);

  // Clear stale selections and scroll to top when switching folders or playlists
  useEffect(() => {
    setSelectedIds(new Set());
    setSelectedFolderPaths(new Set());
    setFocusedId(null);
    setConfirmDeleteFolderPath(null);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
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

  // Map each subfolder path to its representative cover URL for the Album Cover Wall grid
  const subfolderCoverMap = useMemo(() => {
    const map = new Map<string, string | null>();
    if (subfolderViewMode !== 'grid') return map;
    for (const sub of filteredSubfolders) {
      const ids = collectFolderTrackIds(sub, true);
      let found: string | null = null;
      const limit = Math.min(ids.length, 24);
      for (let i = 0; i < limit; i++) {
        const track = trackMap.get(ids[i]);
        if (!track) continue;
        const url = getTrackCoverUrl(track);
        if (url) {
          found = url;
          break;
        }
      }
      map.set(sub.path, found);
    }
    return map;
  }, [filteredSubfolders, subfolderViewMode, trackMap, getTrackCoverUrl]);

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list: TrackMeta[];
    if (!q) {
      list = directTracks;
    } else {
      const pool =
        viewKind === 'folder' && folderNode
          ? recursiveFolderTrackIds
              .map((id) => trackMap.get(id))
              .filter((t): t is TrackMeta => Boolean(t))
          : directTracks;

      list = pool.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.album.toLowerCase().includes(q) ||
          t.fileName.toLowerCase().includes(q)
      );
    }

    if (sortField === 'default') {
      return sortDir === 'asc' ? list : [...list].reverse();
    }

    const dir = sortDir === 'asc' ? 1 : -1;
    const sorted = [...list].sort((a, b) => {
      switch (sortField) {
        case 'title':
          return a.title.localeCompare(b.title, 'zh-Hans-CN', {numeric: true}) * dir;
        case 'artist':
          return a.artist.localeCompare(b.artist, 'zh-Hans-CN', {numeric: true}) * dir;
        case 'format':
          return a.format.localeCompare(b.format) * dir;
        case 'size':
          return (a.size - b.size) * dir;
        case 'duration':
          return ((a.duration || 0) - (b.duration || 0)) * dir;
        default:
          return 0;
      }
    });
    return sorted;
  }, [
    directTracks,
    searchQuery,
    viewKind,
    folderNode,
    recursiveFolderTrackIds,
    trackMap,
    sortField,
    sortDir,
  ]);

  // Measure offsetTop of virtualized track list relative to scrollContainerRef whenever subfolders or layout changes
  useLayoutEffect(() => {
    const updateMargin = () => {
      const el = trackListAnchorRef.current;
      if (el) {
        setScrollMargin(el.offsetTop);
      }
    };
    updateMargin();
    const container = scrollContainerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(updateMargin);
    ro.observe(container);
    return () => ro.disconnect();
  }, [filteredSubfolders.length, subfolderViewMode, selectedFolderPaths.size, viewKind]);

  const rowVirtualizer = useVirtualizer({
    count: filteredTracks.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => ROW_ESTIMATE_PX,
    overscan: 10,
    scrollMargin,
  });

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
          /* Playlist Header with 4-tile Mosaic Cover */
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0 flex-1">
                {playlist && (
                  <PlaylistCover
                    playlist={playlist}
                    trackMap={trackMap}
                    getTrackCoverUrl={getTrackCoverUrl}
                    sizeClass="w-12 h-12 sm:w-14 sm:h-14"
                    roundedClass="rounded-xl"
                  />
                )}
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

      {/* Scrollable Content: Subfolders + Virtualized Track Table */}
      <div ref={scrollContainerRef} className="relative flex-1 overflow-y-auto px-2 sm:px-5 pb-36">
        {/* Subfolder entries with batch select & list/album-wall toggle */}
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

              <div className="flex items-center gap-1.5 text-xs shrink-0">
                {selectedFolderPaths.size > 0 ? (
                  <>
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
                  </>
                ) : (
                  <div
                    role="group"
                    aria-label="子目录视图模式"
                    className="inline-flex items-center p-0.5 rounded-lg bg-black/[0.04] dark:bg-white/[0.06]"
                  >
                    <button
                      type="button"
                      onClick={() => setSubfolderViewMode('list')}
                      title="紧凑列表视图"
                      aria-label="紧凑列表视图"
                      className={`h-6 px-2 rounded-md inline-flex items-center gap-1 transition-colors ${
                        subfolderViewMode === 'list'
                          ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">列表</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubfolderViewMode('grid')}
                      title="专辑封面墙视图"
                      aria-label="专辑封面墙视图"
                      className={`h-6 px-2 rounded-md inline-flex items-center gap-1 transition-colors ${
                        subfolderViewMode === 'grid'
                          ? 'bg-white dark:bg-[#1E222E] text-[#111318] dark:text-white shadow-sm'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">封面墙</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            {subfolderViewMode === 'list' ? (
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
            ) : (
              /* Album Cover Wall Grid View */
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 px-1">
                {filteredSubfolders.map((sub) => {
                  const isFolderChecked = selectedFolderPaths.has(sub.path);
                  const coverUrl = subfolderCoverMap.get(sub.path) ?? null;
                  return (
                    <div
                      key={sub.path}
                      className={`group relative rounded-xl border p-2.5 transition-colors flex flex-col ${
                        isFolderChecked
                          ? 'border-[#D94A2B]/60 dark:border-[#E85D3F]/60 bg-[#D94A2B]/[0.05] dark:bg-[#E85D3F]/[0.08]'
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
                        className="absolute top-3.5 left-3.5 z-10 w-6 h-6 rounded-md bg-black/45 backdrop-blur-sm flex items-center justify-center"
                      >
                        <span
                          className={`w-[15px] h-[15px] rounded-[3px] border flex items-center justify-center transition-colors ${
                            isFolderChecked
                              ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                              : 'border-white/80'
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
                        className="text-left flex flex-col min-w-0"
                      >
                        <CoverArt
                          src={coverUrl}
                          alt={sub.name}
                          sizeClass="w-full aspect-square"
                          roundedClass="rounded-lg"
                        />
                        <p className="mt-2.5 text-xs sm:text-sm font-medium text-[#111318] dark:text-neutral-100 truncate">
                          {sub.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400 font-mono-num truncate">
                          {sub.totalTrackCount} 首 · {formatFileSize(sub.totalSize)}
                        </p>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tracks section (virtualized for 5,000+ tracks) */}
        {filteredTracks.length > 0 ? (
          <div>
            {/* Flush sticky header bar (select all + batch actions OR sort selector) */}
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

              {selectedIds.size > 0 ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onPlayNextTracks(Array.from(selectedIds));
                      clearSelection();
                    }}
                    title="将已选歌曲插队到当前曲之后播放"
                    className="h-7 px-2 sm:px-2.5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.1] dark:hover:bg-white/[0.15] text-[#111318] dark:text-neutral-100 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
                    <span>下首</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onEnqueueTracks(Array.from(selectedIds));
                      clearSelection();
                    }}
                    title="将已选歌曲追加到播放队列"
                    className="h-7 px-2 sm:px-2.5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] hover:bg-black/[0.1] dark:hover:bg-white/[0.15] text-[#111318] dark:text-neutral-100 text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <ListEnd className="w-3.5 h-3.5 shrink-0" />
                    <span>入队</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenAddToPlaylist(Array.from(selectedIds));
                      clearSelection();
                    }}
                    title="将已选歌曲加入歌单"
                    className="h-7 px-2 sm:px-2.5 rounded-md bg-[#D94A2B] dark:bg-[#E85D3F] hover:opacity-90 text-white text-xs font-medium inline-flex items-center gap-1 transition-opacity whitespace-nowrap"
                  >
                    <ListPlus className="w-3.5 h-3.5 shrink-0" />
                    <span>入单</span>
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
                    className="h-7 px-2 sm:px-2.5 rounded-md bg-red-600/90 hover:bg-red-600 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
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
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <label className="sr-only" htmlFor="hexriff-track-sort">
                    歌曲排序方式
                  </label>
                  <select
                    id="hexriff-track-sort"
                    value={sortField}
                    onChange={(e) => setSortField(e.target.value as TrackSortField)}
                    className="h-7 px-2 rounded-md bg-black/[0.04] dark:bg-white/[0.06] border border-transparent hover:border-black/10 dark:hover:border-white/10 text-xs text-neutral-700 dark:text-neutral-300 focus:outline-none focus:border-[#D94A2B]"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.field} value={opt.field} className="bg-white dark:bg-[#141720]">
                        排序：{opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    title={sortDir === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
                    aria-label={sortDir === 'asc' ? '切换为降序' : '切换为升序'}
                    className="h-7 w-7 rounded-md bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.08] dark:hover:bg-white/[0.1] flex items-center justify-center text-neutral-600 dark:text-neutral-300 transition-colors"
                  >
                    {sortDir === 'asc' ? (
                      <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                    ) : (
                      <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Virtualized track list container */}
            <div
              ref={trackListAnchorRef}
              style={{
                height: `${rowVirtualizer.getTotalSize()}px`,
                width: '100%',
                position: 'relative',
              }}
            >
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const index = virtualRow.index;
                const track = filteredTracks[index];
                if (!track) return null;

                const isCurrent = track.id === currentTrackId;
                const playable = isTrackPlayable(track.relativePath);
                const isSelected = selectedIds.has(track.id);
                const isFocused = focusedId === track.id;
                const coverUrl = getTrackCoverUrl(track);

                return (
                  <div
                    key={track.id}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: `${virtualRow.size}px`,
                      transform: `translateY(${virtualRow.start - rowVirtualizer.options.scrollMargin}px)`,
                    }}
                    className="border-b border-black/[0.045] dark:border-white/[0.045]"
                  >
                    <div
                      onClick={() => setFocusedId(track.id)}
                      onDoubleClick={() => onPlaySingleTrack(track.id)}
                      title="双击追加并播放此曲"
                      className={`group flex items-center gap-2.5 sm:gap-3 px-2 sm:px-3 h-full rounded-lg transition-colors select-none cursor-default ${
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

                      {/* Track number / playing indicator (desktop, auto-sized by total digit count) */}
                      <span
                        style={{
                          minWidth: `${Math.max(2, String(filteredTracks.length).length)}ch`,
                        }}
                        className="text-right pr-0.5 text-xs font-mono-num tabular-nums whitespace-nowrap text-neutral-400 shrink-0 hidden sm:inline-flex items-center justify-end"
                      >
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
                          className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onPlayNextTracks([track.id]);
                          }}
                          title="下一首播放（插队到当前曲后）"
                          aria-label={`下一首播放 ${track.title}`}
                          className="hidden sm:flex w-8 h-8 sm:w-9 sm:h-9 rounded-lg items-center justify-center text-neutral-400 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <CornerDownRight className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEnqueueTracks([track.id]);
                          }}
                          title="追加到播放队列末尾"
                          aria-label={`将 ${track.title} 追加到播放队列`}
                          className="hidden sm:flex w-8 h-8 sm:w-9 sm:h-9 rounded-lg items-center justify-center text-neutral-400 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <ListEnd className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenAddToPlaylist([track.id]);
                          }}
                          title="加入歌单"
                          aria-label={`将 ${track.title} 加入歌单`}
                          className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                        >
                          <ListPlus className="w-4 h-4" />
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
                            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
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
                            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-neutral-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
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
