import {lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Folder,
  FolderPlus,
  FolderSync,
  ListMusic,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Upload,
} from 'lucide-react';
import {BrandIcon} from './components/BrandIcon';
import {ColorThemePicker} from './components/ColorThemePicker';
import {FolderTreeNav} from './components/FolderTreeNav';
import {LyricsPanel} from './components/LyricsPanel';
import {PlayerBar} from './components/PlayerBar';
import {PlaylistCover} from './components/PlaylistCover';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {QueuePanel} from './components/QueuePanel';
import {TrackListView} from './components/TrackListView';
import {useMusicPlayer} from './hooks/useMusicPlayer';

const GlobalSearchModal = lazy(() =>
  import('./components/GlobalSearchModal').then((m) => ({default: m.GlobalSearchModal}))
);
const ImportConfirmModal = lazy(() =>
  import('./components/ImportConfirmModal').then((m) => ({default: m.ImportConfirmModal}))
);
const PlaylistModal = lazy(() =>
  import('./components/PlaylistModal').then((m) => ({default: m.PlaylistModal}))
);
const SyncLibraryPanel = lazy(() =>
  import('./components/SyncLibraryPanel').then((m) => ({default: m.SyncLibraryPanel}))
);
const TauriDesktopLyricsView = lazy(() =>
  import('./components/TauriDesktopLyricsView').then((m) => ({default: m.TauriDesktopLyricsView}))
);
import {extractCoverGlowRgb} from './utils/coverColor';
import {findFolderNode, supportsDirectoryPicker} from './utils/directoryScanner';
import {isTauriDesktop, isTauriIOS} from './utils/tauriBridge';

type ActiveView =
  | {type: 'folder'; path: string}
  | {type: 'playlist'; id: string}
  | {type: 'playlists-hub'}
  | {type: 'sync'};

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export default function App() {
  // Tauri v2 secondary transparent frameless lyrics window route
  if (typeof window !== 'undefined' && window.location.hash === '#/desktop-lyrics') {
    return (
      <Suspense fallback={null}>
        <TauriDesktopLyricsView />
      </Suspense>
    );
  }

  return <HexRiffMainApp />;
}

function HexRiffMainApp() {
  const player = useMusicPlayer();
  const isTauriDesktopApp = isTauriDesktop();
  const isTauriIosApp = isTauriIOS();
  const [activeView, setActiveView] = useState<ActiveView>({type: 'folder', path: ''});
  const [desktopSideTab, setDesktopSideTab] = useState<'lyrics' | 'queue' | null>('lyrics');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [ambientRgb, setAmbientRgb] = useState<string | null>(null);
  const [playlistModalState, setPlaylistModalState] = useState<{
    open: boolean;
    mode: 'add-tracks' | 'create-only';
    trackIds: string[];
  }>({open: false, mode: 'create-only', trackIds: []});

  const currentCoverUrl = player.getTrackCoverUrl(player.currentTrack);

  // Extract subtle cover dominant RGB for dark-mode ambient glow
  useEffect(() => {
    let cancelled = false;
    if (!currentCoverUrl) {
      setAmbientRgb(null);
      return;
    }
    void extractCoverGlowRgb(currentCoverUrl).then((rgb) => {
      if (!cancelled) setAmbientRgb(rgb);
    });
    return () => {
      cancelled = true;
    };
  }, [currentCoverUrl]);

  // Global Desktop Keyboard Shortcuts (Space, ←/→ ±5s, ⌘/Ctrl+←/→ prev/next, ↑/↓ vol, M mute, ⌘/Ctrl+K search)
  const playerRef = useRef(player);
  playerRef.current = player;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      // Cmd/Ctrl + K -> Global Library Search (works anywhere)
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((open) => !open);
        return;
      }

      if (globalSearchOpen || isEditableElement(e.target)) return;
      const p = playerRef.current;

      if (e.code === 'Space' && !mod && !e.altKey) {
        if (!p.currentTrack) return;
        e.preventDefault();
        void p.togglePlayPause();
        return;
      }

      if (e.key === 'ArrowLeft') {
        if (!p.currentTrack) return;
        e.preventDefault();
        if (mod) {
          p.playPrev();
        } else {
          p.seekTo(Math.max(0, p.getCurrentTime() - 5));
        }
        return;
      }

      if (e.key === 'ArrowRight') {
        if (!p.currentTrack) return;
        e.preventDefault();
        if (mod) {
          p.playNext(false);
        } else {
          const cur = p.getCurrentTime();
          const maxDur = p.duration > 0 ? p.duration : p.currentTrack.duration || 0;
          p.seekTo(maxDur > 0 ? Math.min(maxDur, cur + 5) : cur + 5);
        }
        return;
      }

      if (e.key === 'ArrowUp' && !mod && !e.altKey) {
        e.preventDefault();
        p.updateVolume(Math.min(1, Number((p.volume + 0.06).toFixed(2))));
        return;
      }

      if (e.key === 'ArrowDown' && !mod && !e.altKey) {
        e.preventDefault();
        p.updateVolume(Math.max(0, Number((p.volume - 0.06).toFixed(2))));
        return;
      }

      if (e.key.toLowerCase() === 'm' && !mod && !e.altKey) {
        e.preventDefault();
        p.toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [globalSearchOpen]);

  // Resizable 3-column desktop widths + left sidebar vertical split ratio (persisted locally)
  const DEFAULT_LEFT_WIDTH = 264;
  const DEFAULT_RIGHT_WIDTH = 340;
  const DEFAULT_FOLDER_PANE_RATIO = 58;
  const [leftSidebarWidth, setLeftSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('folio_left_width'));
      return Number.isFinite(saved) && saved >= 190 && saved <= 480 ? saved : DEFAULT_LEFT_WIDTH;
    } catch {
      return DEFAULT_LEFT_WIDTH;
    }
  });
  const [rightSidebarWidth, setRightSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('folio_right_width'));
      return Number.isFinite(saved) && saved >= 240 && saved <= 580 ? saved : DEFAULT_RIGHT_WIDTH;
    } catch {
      return DEFAULT_RIGHT_WIDTH;
    }
  });
  const [folderPaneRatio, setFolderPaneRatio] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem('folio_folder_pane_ratio'));
      return Number.isFinite(saved) && saved >= 18 && saved <= 82
        ? saved
        : DEFAULT_FOLDER_PANE_RATIO;
    } catch {
      return DEFAULT_FOLDER_PANE_RATIO;
    }
  });
  const [resizingPane, setResizingPane] = useState<'left' | 'right' | 'sidebar-v' | null>(null);
  const dragStartRef = useRef<{startX: number; startWidth: number}>({startX: 0, startWidth: 0});
  const leftSplitContainerRef = useRef<HTMLDivElement | null>(null);
  const leftSidebarWidthRef = useRef(leftSidebarWidth);
  leftSidebarWidthRef.current = leftSidebarWidth;
  const rightSidebarWidthRef = useRef(rightSidebarWidth);
  rightSidebarWidthRef.current = rightSidebarWidth;
  const folderPaneRatioRef = useRef(folderPaneRatio);
  folderPaneRatioRef.current = folderPaneRatio;

  const persistPaneLayout = useCallback(() => {
    try {
      window.localStorage.setItem('folio_left_width', String(Math.round(leftSidebarWidthRef.current)));
      window.localStorage.setItem('folio_right_width', String(Math.round(rightSidebarWidthRef.current)));
      window.localStorage.setItem(
        'folio_folder_pane_ratio',
        String(Number(folderPaneRatioRef.current.toFixed(1)))
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!resizingPane) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = resizingPane === 'sidebar-v' ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMove = (e: PointerEvent) => {
      if (resizingPane === 'sidebar-v') {
        const container = leftSplitContainerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        if (rect.height <= 0) return;
        const minPx = 88;
        const clampedY = Math.max(minPx, Math.min(rect.height - minPx, e.clientY - rect.top));
        const pct = Math.max(18, Math.min(82, (clampedY / rect.height) * 100));
        folderPaneRatioRef.current = pct;
        setFolderPaneRatio(pct);
        return;
      }

      const minCenter = 320;
      const totalWidth = window.innerWidth;
      if (resizingPane === 'left') {
        const rightOccupied = desktopSideTab ? rightSidebarWidthRef.current : 0;
        const maxLeft = Math.min(480, Math.max(200, totalWidth - rightOccupied - minCenter));
        const next = Math.max(
          190,
          Math.min(maxLeft, dragStartRef.current.startWidth + (e.clientX - dragStartRef.current.startX))
        );
        leftSidebarWidthRef.current = next;
        setLeftSidebarWidth(next);
      } else {
        const maxRight = Math.min(580, Math.max(240, totalWidth - leftSidebarWidthRef.current - minCenter));
        const next = Math.max(
          240,
          Math.min(maxRight, dragStartRef.current.startWidth - (e.clientX - dragStartRef.current.startX))
        );
        rightSidebarWidthRef.current = next;
        setRightSidebarWidth(next);
      }
    };

    const handleUp = () => {
      persistPaneLayout();
      setResizingPane(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [resizingPane, desktopSideTab, persistPaneLayout]);

  // Hidden file inputs for macOS Safari, iframe preview & iPhone Safari compatibility
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const relinkFolderInputRef = useRef<HTMLInputElement | null>(null);
  const indexImportInputRef = useRef<HTMLInputElement | null>(null);

  const canUseFsApi = supportsDirectoryPicker();

  const currentFolderNode = useMemo(() => {
    if (!player.folderTree) return null;
    if (activeView.type !== 'folder') return player.folderTree;
    return findFolderNode(player.folderTree, activeView.path) ?? player.folderTree;
  }, [player.folderTree, activeView]);

  const currentPlaylist = useMemo(() => {
    if (!player.library || activeView.type !== 'playlist') return null;
    return player.library.playlists.find((p) => p.id === activeView.id) ?? null;
  }, [player.library, activeView]);

  const handleTriggerPrimaryImport = () => {
    if (isTauriIosApp) {
      void player.startIosNativeLibraryScan(false);
    } else if (canUseFsApi) {
      void player.startDirectoryPickerImport(() => folderInputRef.current?.click());
    } else {
      folderInputRef.current?.click();
    }
  };

  const handleTriggerRelink = () => {
    if (isTauriIosApp) {
      void player.startIosNativeLibraryScan(true);
    } else if (player.savedDirHandle) {
      void player.restoreSavedDirectoryAccess();
    } else if (canUseFsApi) {
      void player.relinkWithDirectoryPicker(() => relinkFolderInputRef.current?.click());
    } else {
      relinkFolderInputRef.current?.click();
    }
  };

  const handleDeleteFolders = (folderPaths: string[]) => {
    player.deleteFolders(folderPaths);
    if (
      activeView.type === 'folder' &&
      activeView.path &&
      folderPaths.some((fp) => activeView.path === fp || activeView.path.startsWith(`${fp}/`))
    ) {
      setActiveView({type: 'folder', path: ''});
    }
  };

  const handleToggleDesktopSideTab = (tab: 'lyrics' | 'queue') => {
    setDesktopSideTab((prev) => (prev === tab ? null : tab));
  };

  const needsReconnect =
    Boolean(player.library) &&
    player.library!.tracks.length > 0 &&
    player.playableCount < player.library!.tracks.length;

  return (
    <div className="h-dvh flex flex-col bg-canvas text-[#111318] dark:text-[#F3F4F6] overflow-hidden">
      <OfflineIndicator />

      {/* macOS Native Tauri Titlebar Clearance & Full-Width Draggable Window Header (Desktop only) */}
      {isTauriDesktopApp && (
        <div
          data-tauri-drag-region
          className="hidden lg:flex h-7 w-full shrink-0 bg-chrome border-b border-black/[0.06] dark:border-white/[0.06] select-none items-center justify-center"
        >
          <span
            data-tauri-drag-region
            className="text-[11px] font-medium tracking-wide text-neutral-400 dark:text-neutral-500 pointer-events-none"
          >
            HexRiff
          </span>
        </div>
      )}

      {/* Hidden inputs for cross-platform local access */}
      <input
        ref={folderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={(e) => {
          player.startFileListImport(e.target.files, false);
          e.target.value = '';
        }}
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.lrc"
        className="hidden"
        onChange={(e) => {
          player.startFileListImport(e.target.files, false);
          e.target.value = '';
        }}
      />
      <input
        ref={relinkFolderInputRef}
        type="file"
        webkitdirectory=""
        multiple
        className="hidden"
        onChange={(e) => {
          player.startFileListImport(e.target.files, true);
          e.target.value = '';
        }}
      />
      <input
        ref={indexImportInputRef}
        type="file"
        accept=".xml,.json,application/xml,text/xml,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void player.importLibraryIndexFile(f);
          e.target.value = '';
        }}
      />

      {/* MOBILE TOP APP BAR (< lg, respects iPhone Dynamic Island & Notch safe-area-inset-top) */}
      <header className="lg:hidden border-b border-black/[0.08] dark:border-white/[0.08] bg-chrome/90 backdrop-blur-md shrink-0 z-20 pt-safe">
        <div className="flex items-center justify-between gap-3 px-4 h-[52px]">
          <button
            type="button"
            onClick={() => setActiveView({type: 'folder', path: ''})}
            className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-[#111318] dark:text-white whitespace-nowrap shrink-0"
          >
            <BrandIcon className="w-7 h-7" roundedClass="rounded-lg" />
            <span>HexRiff</span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {player.library && player.library.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                aria-label="全局搜索曲库"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
            <PWAInstallButton compact />
            <ColorThemePicker
              colorTheme={player.colorTheme}
              onChangeColorTheme={player.setColorTheme}
              mode={player.theme}
              onChangeMode={player.setTheme}
              align="right"
              compact
            />
            <button
              type="button"
              onClick={() => player.setTheme(player.theme === 'dark' ? 'light' : 'dark')}
              aria-label={player.theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.06]"
            >
              {player.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* DESKTOP LEFT SIDEBAR (resizable) */}
        <aside
          style={{width: `${leftSidebarWidth}px`}}
          className="hidden lg:flex flex-col bg-chrome shrink-0"
        >
          {/* Sidebar Brand & Theme */}
          <div className="flex items-center justify-between px-5 h-16 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
            <button
              type="button"
              onClick={() => setActiveView({type: 'folder', path: ''})}
              className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#111318] dark:text-white whitespace-nowrap shrink-0"
            >
              <BrandIcon className="w-8 h-8" roundedClass="rounded-lg" />
              <span>HexRiff</span>
            </button>
            {isTauriDesktopApp && <div data-tauri-drag-region className="flex-1 h-full" />}
            <div className="flex items-center gap-1 shrink-0">
              <ColorThemePicker
                colorTheme={player.colorTheme}
                onChangeColorTheme={player.setColorTheme}
                mode={player.theme}
                onChangeMode={player.setTheme}
                align="left"
              />
              <button
                type="button"
                onClick={() => player.setTheme(player.theme === 'dark' ? 'light' : 'dark')}
                aria-label={player.theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-neutral-500 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors"
              >
                {player.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Primary Import & Global Search Actions */}
          <div className="p-3.5 space-y-2 shrink-0">
            <button
              type="button"
              onClick={handleTriggerPrimaryImport}
              className="w-full h-10 px-3.5 rounded-lg bg-accent text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              <span>导入本地目录</span>
            </button>

            {player.library && player.library.tracks.length > 0 && (
              <button
                type="button"
                onClick={() => setGlobalSearchOpen(true)}
                className="w-full h-9 px-3 rounded-lg bg-black/[0.035] dark:bg-white/[0.045] border border-black/[0.07] dark:border-white/[0.07] hover:border-black/15 dark:hover:border-white/15 flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400 transition-colors"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <Search className="w-3.5 h-3.5 shrink-0" />
                  <span>全局搜索曲库...</span>
                </span>
                <kbd className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.08] text-neutral-500 dark:text-neutral-400 shrink-0">
                  ⌘K
                </kbd>
              </button>
            )}
          </div>

          {/* Vertically Resizable Split: Directory Tree (Top) <-> Playlists (Bottom) */}
          <div
            ref={leftSplitContainerRef}
            className="flex-1 flex flex-col min-h-0 overflow-hidden"
          >
            {/* Top Pane: Folder Tree Section */}
            <div
              style={{flexBasis: `${folderPaneRatio}%`}}
              className="flex flex-col min-h-[88px] shrink-0 overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 pb-1.5 pt-0.5 shrink-0">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  目录结构
                </span>
                <div className="flex items-center gap-1.5">
                  {player.library && player.savedDirHandle && (
                    <button
                      type="button"
                      onClick={() => void player.refreshMountedFolders()}
                      title="增量刷新已挂载本地目录（检测新增歌曲与新歌词）"
                      aria-label="增量刷新本地目录"
                      className="w-5 h-5 rounded flex items-center justify-center text-neutral-400 hover:text-accent hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                  {player.library && (
                    <span className="text-xs font-mono-num text-neutral-400 dark:text-neutral-500">
                      {player.library.tracks.length} 首
                    </span>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-2">
                {player.folderTree ? (
                  <FolderTreeNav
                    root={player.folderTree}
                    selectedPath={activeView.type === 'folder' ? activeView.path : ''}
                    isFolderViewActive={activeView.type === 'folder'}
                    onSelectFolder={(path) => setActiveView({type: 'folder', path})}
                    onEnqueueFolders={player.enqueueFolders}
                    onRemoveFoldersFromQueue={player.removeFoldersFromQueue}
                    onDeleteFolders={handleDeleteFolders}
                  />
                ) : (
                  <p className="px-2.5 py-2 text-xs text-neutral-400 dark:text-neutral-500">
                    尚未导入本地目录
                  </p>
                )}
              </div>
            </div>

            {/* HORIZONTAL DRAG RESIZE BAR (Directory Tree <-> Playlists) */}
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="上下拖动调整目录结构与我的歌单空间比例（双击恢复默认）"
              title="上下拖动调整空间比例，双击恢复默认"
              onPointerDown={(e) => {
                e.preventDefault();
                setResizingPane('sidebar-v');
              }}
              onDoubleClick={() => {
                folderPaneRatioRef.current = DEFAULT_FOLDER_PANE_RATIO;
                setFolderPaneRatio(DEFAULT_FOLDER_PANE_RATIO);
                persistPaneLayout();
              }}
              className="h-3 px-3 cursor-row-resize flex items-center justify-center group select-none touch-none shrink-0"
            >
              <div className="relative w-full flex items-center justify-center">
                <span
                  className={`w-full transition-colors ${
                    resizingPane === 'sidebar-v'
                      ? 'h-[2px] bg-accent'
                      : 'h-[1px] bg-black/[0.08] dark:bg-white/[0.08] group-hover:h-[2px] group-hover:bg-accent/75'
                  }`}
                />
                <span
                  aria-hidden="true"
                  className={`absolute w-8 h-1 rounded-full transition-opacity ${
                    resizingPane === 'sidebar-v'
                      ? 'bg-accent opacity-100'
                      : 'bg-neutral-400/70 dark:bg-neutral-500/70 opacity-0 group-hover:opacity-100'
                  }`}
                />
              </div>
            </div>

            {/* Bottom Pane: Playlists Section with 4-tile Mosaic Covers */}
            <div className="flex-1 flex flex-col min-h-[88px] overflow-hidden">
              <div className="flex items-center justify-between px-5 pb-1.5 pt-0.5 shrink-0">
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  我的歌单
                </span>
                {player.library && (
                  <button
                    type="button"
                    onClick={() =>
                      setPlaylistModalState({open: true, mode: 'create-only', trackIds: []})
                    }
                    aria-label="新建歌单"
                    className="w-6 h-6 rounded flex items-center justify-center text-neutral-400 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.07]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-3 pb-3">
                {player.library && player.library.playlists.length > 0 ? (
                  <div className="space-y-0.5">
                    {player.library.playlists.map((pl) => {
                      const isActive = activeView.type === 'playlist' && activeView.id === pl.id;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => setActiveView({type: 'playlist', id: pl.id})}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition-colors min-h-[42px] ${
                            isActive
                              ? 'bg-accent/10 dark:bg-accent/15 text-accent font-medium'
                              : 'text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <PlaylistCover
                              playlist={pl}
                              trackMap={player.trackMap}
                              getTrackCoverUrl={player.getTrackCoverUrl}
                              sizeClass="w-7 h-7"
                              roundedClass="rounded-md"
                            />
                            <span className="text-sm truncate">{pl.name}</span>
                          </span>
                          <span className="text-xs font-mono-num text-neutral-400 shrink-0">
                            {pl.trackIds.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="px-2.5 py-2 text-xs text-neutral-400 dark:text-neutral-500">
                    {player.library ? '点击右上角「+」创建歌单' : '导入曲库后可创建歌单'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Sidebar Footer: Sync & PWA Install */}
          <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.06] space-y-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView({type: 'sync'})}
              className={`w-full h-9 px-3 rounded-lg flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap ${
                activeView.type === 'sync'
                  ? 'bg-accent/10 dark:bg-accent/15 text-accent'
                  : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              <FolderSync className="w-4 h-4 shrink-0" />
              <span>曲库索引与双端同步</span>
            </button>
            <div className="flex items-center">
              <PWAInstallButton />
            </div>
          </div>
        </aside>

        {/* LEFT <-> CENTER DRAG RESIZE HANDLE */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调整左侧目录栏宽度（双击恢复默认）"
          title="左右拖动调整宽度，双击恢复默认"
          onPointerDown={(e) => {
            e.preventDefault();
            dragStartRef.current = {startX: e.clientX, startWidth: leftSidebarWidth};
            setResizingPane('left');
          }}
          onDoubleClick={() => {
            leftSidebarWidthRef.current = DEFAULT_LEFT_WIDTH;
            setLeftSidebarWidth(DEFAULT_LEFT_WIDTH);
            persistPaneLayout();
          }}
          className="hidden lg:flex w-1.5 -mx-[2px] cursor-col-resize relative z-20 items-stretch justify-center group select-none touch-none shrink-0"
        >
          <span
            className={`w-[1px] h-full transition-colors ${
              resizingPane === 'left'
                ? 'w-[2px] bg-accent'
                : 'bg-black/[0.08] dark:bg-white/[0.08] group-hover:w-[2px] group-hover:bg-accent/75'
            }`}
          />
        </div>

        {/* CENTER MAIN VIEWPORT */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-canvas">
          {/* Scanning / Tagging Progress Strip */}
          {(player.isScanning || player.isEnrichingTags) && (
            <div className="px-4 sm:px-6 py-2 bg-accent/10 dark:bg-accent/15 border-b border-accent/20 text-xs text-accent flex items-center justify-between shrink-0">
              <span>
                {player.isScanning
                  ? `正在扫描本地目录结构与音频文件…（已发现 ${player.scanProgress} 首）`
                  : '正在后台读取音频内嵌封面与标签信息…'}
              </span>
            </div>
          )}

          {/* Reconnect Banner when local file handles are missing */}
          {needsReconnect && activeView.type !== 'sync' && (
            <div className="px-4 sm:px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
              <span className="text-amber-800 dark:text-amber-300">
                已加载本地索引（{player.playableCount}/{player.library!.tracks.length} 首已就绪）。
                {player.savedDirHandle
                  ? ` 点击恢复「${player.savedDirHandle.name}」读取权限即可播放。`
                  : ' 请关联本地同步的音频目录以激活播放。'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {player.savedDirHandle ? (
                  <button
                    type="button"
                    onClick={() => void player.restoreSavedDirectoryAccess()}
                    className="h-8 px-3 rounded-md bg-amber-600 text-white font-medium inline-flex items-center gap-1.5 hover:bg-amber-700 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>恢复目录授权</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleTriggerRelink}
                    className="h-8 px-3 rounded-md bg-amber-600 text-white font-medium inline-flex items-center gap-1.5 hover:bg-amber-700 whitespace-nowrap"
                  >
                    <FolderSync className="w-3.5 h-3.5" />
                    <span>关联本地音频</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Playback Error Strip with 1-click Relink Action */}
          {player.playbackError && (
            <div className="px-4 sm:px-6 py-2 bg-red-500/10 border-b border-red-500/20 text-xs text-red-600 dark:text-red-400 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span>{player.playbackError}</span>
              {needsReconnect && (
                <button
                  type="button"
                  onClick={handleTriggerRelink}
                  className="h-7 px-3 rounded-md bg-red-600 text-white font-medium inline-flex items-center gap-1.5 hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  <span>{player.savedDirHandle ? '恢复目录授权' : '立即关联本地音频'}</span>
                </button>
              )}
            </div>
          )}

          {/* View Switcher */}
          <div className="flex-1 min-h-0 overflow-hidden">
            {activeView.type === 'sync' ? (
              <div className="h-full overflow-y-auto pb-32 lg:pb-8">
                <Suspense fallback={null}>
                  <SyncLibraryPanel
                    library={player.library}
                    playableCount={player.playableCount}
                    hasSavedDirHandle={Boolean(player.savedDirHandle)}
                    onExport={player.exportLibraryFile}
                    onImportIndexFile={(f) => void player.importLibraryIndexFile(f)}
                    onPickDirectory={() =>
                      void player.startDirectoryPickerImport(() => folderInputRef.current?.click())
                    }
                    onPickFolderInput={() => folderInputRef.current?.click()}
                    onPickFilesInput={() => filesInputRef.current?.click()}
                    onScanIosDocuments={() => void player.startIosNativeLibraryScan(false)}
                    onRelinkIosDocuments={() => void player.startIosNativeLibraryScan(true)}
                    onRelinkDirectory={() =>
                      void player.relinkWithDirectoryPicker(() =>
                        relinkFolderInputRef.current?.click()
                      )
                    }
                    onRelinkFilesInput={() => relinkFolderInputRef.current?.click()}
                    onRestoreHandle={() => void player.restoreSavedDirectoryAccess()}
                    onRefreshFolders={() => void player.refreshMountedFolders()}
                    onLoadDemo={player.startDemoImport}
                    onResetLibrary={() => {
                      void player.resetLibrary();
                      setActiveView({type: 'folder', path: ''});
                    }}
                  />
                </Suspense>
              </div>
            ) : !player.library ? (
              /* Clean Zero-State Local Directory Onboarding */
              <div className="h-full overflow-y-auto flex flex-col items-center justify-center px-6 py-12 text-center max-w-xl mx-auto pb-24">
                <BrandIcon
                  className="w-20 h-20 mb-6 shadow-xl"
                  roundedClass="rounded-2xl"
                />

                <h1 className="text-2xl sm:text-3xl font-semibold text-[#111318] dark:text-white tracking-tight text-balance">
                  按原有目录结构，聆听你的本地音乐
                </h1>
                <p className="mt-3 text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-md">
                  {isTauriIosApp
                    ? '将专辑文件夹放入 iPhone「文件」App → 我的 iPhone → HexRiff，即可按原目录结构直接扫描播放，重启免重新授权并支持后台锁屏播控。'
                    : '选择本地音乐根目录，自由排除不需要的子目录或文件。仅保存轻量路径索引，原音频文件不移动、不复制，支持 MP3、FLAC、WAV、M4A 与同名 .lrc 同步歌词。'}
                </p>

                <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleTriggerPrimaryImport}
                    className="w-full sm:w-auto h-11 px-6 rounded-xl bg-accent text-white text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap"
                  >
                    <FolderPlus className="w-4 h-4" />
                    <span>{isTauriIosApp ? '扫描本机 HexRiff 目录' : '选择本地音乐目录'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => filesInputRef.current?.click()}
                    className="w-full sm:w-auto h-11 px-5 rounded-xl border border-black/12 dark:border-white/12 text-sm font-medium text-[#111318] dark:text-neutral-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Upload className="w-4 h-4" />
                    <span>{isTauriIosApp ? '从「文件」临时选取音频' : '从文件选取（iPhone）'}</span>
                  </button>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400">
                  <button
                    type="button"
                    onClick={() => indexImportInputRef.current?.click()}
                    className="hover:text-[#111318] dark:hover:text-white underline underline-offset-4 transition-colors"
                  >
                    导入已同步的 XML / JSON 索引
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={player.startDemoImport}
                    className="hover:text-[#111318] dark:hover:text-white underline underline-offset-4 transition-colors"
                  >
                    加载内置演示目录先体验
                  </button>
                </div>
              </div>
            ) : activeView.type === 'playlists-hub' ? (
              /* Mobile Playlists Hub with 4-tile Mosaic Covers */
              <div className="h-full overflow-y-auto px-4 py-5 pb-36 space-y-4">
                <div className="flex items-center justify-between">
                  <h1 className="text-xl font-semibold text-[#111318] dark:text-white">我的歌单</h1>
                  <button
                    type="button"
                    onClick={() =>
                      setPlaylistModalState({open: true, mode: 'create-only', trackIds: []})
                    }
                    className="h-9 px-3.5 rounded-lg bg-accent text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>新建歌单</span>
                  </button>
                </div>

                {player.library.playlists.length === 0 ? (
                  <div className="py-16 text-center">
                    <ListMusic className="w-8 h-8 mx-auto text-neutral-400 mb-3" />
                    <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                      还没有创建任何歌单
                    </p>
                    <p className="mt-1 text-xs text-neutral-500">
                      新建歌单后，可在文件夹页面单选或批量将歌曲加入歌单。
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06] rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-surface">
                    {player.library.playlists.map((pl) => (
                      <button
                        key={pl.id}
                        type="button"
                        onClick={() => setActiveView({type: 'playlist', id: pl.id})}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left min-h-[64px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <PlaylistCover
                            playlist={pl}
                            trackMap={player.trackMap}
                            getTrackCoverUrl={player.getTrackCoverUrl}
                            sizeClass="w-11 h-11"
                            roundedClass="rounded-lg"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#111318] dark:text-white truncate">
                              {pl.name}
                            </p>
                            <p className="text-xs text-neutral-500 font-mono-num">
                              {pl.trackIds.length} 首曲目
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* Folder or Playlist TrackListView (virtualized) */
              <TrackListView
                viewKind={activeView.type === 'playlist' ? 'playlist' : 'folder'}
                folderNode={currentFolderNode}
                rootName={player.library.rootName}
                playlist={currentPlaylist}
                trackMap={player.trackMap}
                currentTrackId={player.currentTrackId}
                isPlaying={player.isPlaying}
                isTrackPlayable={player.isTrackPlayable}
                getTrackCoverUrl={player.getTrackCoverUrl}
                onNavigateFolder={(path) => setActiveView({type: 'folder', path})}
                onPlayTracks={player.playContextTracks}
                onPlaySingleTrack={player.playSingleTrackAppend}
                onPlayNextTracks={player.playNextTracks}
                onEnqueueTracks={player.enqueueTracks}
                onEnqueueFolders={player.enqueueFolders}
                onRemoveFoldersFromQueue={player.removeFoldersFromQueue}
                onOpenAddToPlaylist={(trackIds) =>
                  setPlaylistModalState({open: true, mode: 'add-tracks', trackIds})
                }
                onRenamePlaylist={player.renamePlaylist}
                onDeletePlaylist={(id) => {
                  player.deletePlaylist(id);
                  setActiveView({type: 'folder', path: ''});
                }}
                onRemoveFromPlaylist={player.removeTrackFromPlaylist}
                onRemoveManyFromPlaylist={player.removeManyFromPlaylist}
                onDeleteTracks={player.deleteTracksFromLibrary}
                onDeleteFolders={handleDeleteFolders}
              />
            )}
          </div>
        </main>

        {/* CENTER <-> RIGHT DRAG RESIZE HANDLE + DESKTOP RIGHT SIDEBAR (resizable) */}
        {desktopSideTab && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="拖动调整右侧歌词队列栏宽度（双击恢复默认）"
              title="左右拖动调整宽度，双击恢复默认"
              onPointerDown={(e) => {
                e.preventDefault();
                dragStartRef.current = {startX: e.clientX, startWidth: rightSidebarWidth};
                setResizingPane('right');
              }}
              onDoubleClick={() => {
                rightSidebarWidthRef.current = DEFAULT_RIGHT_WIDTH;
                setRightSidebarWidth(DEFAULT_RIGHT_WIDTH);
                persistPaneLayout();
              }}
              className="hidden lg:flex w-1.5 -mx-[2px] cursor-col-resize relative z-20 items-stretch justify-center group select-none touch-none shrink-0"
            >
              <span
                className={`w-[1px] h-full transition-colors ${
                  resizingPane === 'right'
                    ? 'w-[2px] bg-accent'
                    : 'bg-black/[0.08] dark:bg-white/[0.08] group-hover:w-[2px] group-hover:bg-accent/75'
                }`}
              />
            </div>

            <aside
              style={{width: `${rightSidebarWidth}px`}}
              className="hidden lg:flex flex-col bg-chrome shrink-0"
            >
              <div className="flex items-center gap-1 p-2.5 border-b border-black/[0.06] dark:border-white/[0.06] shrink-0">
                <button
                  type="button"
                  onClick={() => setDesktopSideTab('lyrics')}
                  className={`flex-1 h-9 rounded-lg text-xs font-medium transition-colors ${
                    desktopSideTab === 'lyrics'
                      ? 'bg-black/[0.06] dark:bg-white/[0.08] text-[#111318] dark:text-white'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  同步歌词
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopSideTab('queue')}
                  className={`flex-1 h-9 rounded-lg text-xs font-medium transition-colors ${
                    desktopSideTab === 'queue'
                      ? 'bg-black/[0.06] dark:bg-white/[0.08] text-[#111318] dark:text-white'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  播放队列 ({player.activeOrderedQueue.length})
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                {desktopSideTab === 'lyrics' ? (
                  <LyricsPanel
                    track={player.currentTrack}
                    parsedLyrics={player.parsedLyrics}
                    lyricOffsetSec={player.currentTrack?.lyricOffsetSec ?? 0}
                    showBilingualLyrics={player.showBilingualLyrics}
                    ambientRgb={ambientRgb}
                    onSeek={player.seekTo}
                    onAttachLrc={(id, f) => void player.attachLyricFile(id, f)}
                    onAdjustLyricOffset={player.adjustTrackLyricOffset}
                    onToggleBilingualLyrics={player.toggleBilingualLyrics}
                  />
                ) : (
                  <QueuePanel
                    orderedTrackIds={player.activeOrderedQueue}
                    trackMap={player.trackMap}
                    currentTrackId={player.currentTrackId}
                    isPlaying={player.isPlaying}
                    sourceLabel={player.queueSourceLabel}
                    onSelectTrack={(id) => void player.loadAndPlayTrack(id, true)}
                    onAddToPlaylist={(trackIds) =>
                      setPlaylistModalState({open: true, mode: 'add-tracks', trackIds})
                    }
                    onReorderQueue={player.reorderQueue}
                    onRemoveTrack={player.removeFromQueue}
                    onRemoveManyTracks={player.removeManyFromQueue}
                    onClearQueue={player.clearQueue}
                  />
                )}
              </div>
            </aside>
          </>
        )}
      </div>

      {/* DESKTOP & MOBILE PLAYER CONTROLS */}
      <PlayerBar
        currentTrack={player.currentTrack}
        coverUrl={currentCoverUrl}
        ambientRgb={ambientRgb}
        isPlaying={player.isPlaying}
        duration={player.duration}
        playMode={player.playMode}
        soundEffect={player.soundEffect}
        onChangeSoundEffect={player.changeSoundEffect}
        customEq={player.customEq}
        onChangeCustomEq={player.updateCustomEq}
        showSpectrum={player.showSpectrum}
        onToggleSpectrum={player.toggleSpectrum}
        getFrequencyData={player.getFrequencyData}
        sleepTimerMode={player.sleepTimerMode}
        sleepTimerRemainingSec={player.sleepTimerRemainingSec}
        onSelectSleepTimer={player.selectSleepTimer}
        showBilingualLyrics={player.showBilingualLyrics}
        onToggleBilingualLyrics={player.toggleBilingualLyrics}
        onAdjustLyricOffset={player.adjustTrackLyricOffset}
        volume={player.volume}
        isMuted={player.isMuted}
        parsedLyrics={player.parsedLyrics}
        activeOrderedQueue={player.activeOrderedQueue}
        trackMap={player.trackMap}
        queueSourceLabel={player.queueSourceLabel}
        desktopSideTab={desktopSideTab}
        onToggleDesktopSideTab={handleToggleDesktopSideTab}
        onTogglePlay={() => void player.togglePlayPause()}
        onNext={() => player.playNext(false)}
        onPrev={player.playPrev}
        onSeek={player.seekTo}
        onCyclePlayMode={player.cyclePlayMode}
        onVolumeChange={player.updateVolume}
        onToggleMute={player.toggleMute}
        onAttachLrc={(id, f) => void player.attachLyricFile(id, f)}
        onSelectQueueTrack={(id) => void player.loadAndPlayTrack(id, true)}
        onReorderQueue={player.reorderQueue}
        onRemoveQueueTrack={player.removeFromQueue}
        onRemoveManyQueueTracks={player.removeManyFromQueue}
        onClearQueue={player.clearQueue}
        onAddCurrentToPlaylist={(trackId) =>
          setPlaylistModalState({open: true, mode: 'add-tracks', trackIds: [trackId]})
        }
        onAddTracksToPlaylist={(trackIds) =>
          setPlaylistModalState({open: true, mode: 'add-tracks', trackIds})
        }
        onNotify={player.showToast}
      />

      {/* MOBILE BOTTOM TAB BAR (< lg, thumb-zone 56px + safe area) */}
      <nav
        aria-label="主导航"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-chrome/95 backdrop-blur-md border-t border-black/[0.08] dark:border-white/[0.08] pb-safe"
      >
        <div className="grid grid-cols-3 h-[54px] items-center">
          <button
            type="button"
            onClick={() => setActiveView({type: 'folder', path: ''})}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeView.type === 'folder'
                ? 'text-accent'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <Folder className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">文件夹</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView({type: 'playlists-hub'})}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeView.type === 'playlists-hub' || activeView.type === 'playlist'
                ? 'text-accent'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <ListMusic className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">歌单</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView({type: 'sync'})}
            className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
              activeView.type === 'sync'
                ? 'text-accent'
                : 'text-neutral-500 dark:text-neutral-400'
            }`}
          >
            <FolderSync className="w-5 h-5" />
            <span className="text-[10px] font-medium mt-0.5">导入与同步</span>
          </button>
        </div>
      </nav>

      {/* GLOBAL LIBRARY SEARCH MODAL (Cmd/Ctrl + K) */}
      {globalSearchOpen && (
        <Suspense fallback={null}>
          <GlobalSearchModal
            open={globalSearchOpen}
            tracks={player.library?.tracks ?? []}
            folderTree={player.folderTree}
            getTrackCoverUrl={player.getTrackCoverUrl}
            onClose={() => setGlobalSearchOpen(false)}
            onPlayTrack={player.playSingleTrackAppend}
            onPlayNext={player.playNextTracks}
            onEnqueueTracks={player.enqueueTracks}
            onNavigateFolder={(path) => setActiveView({type: 'folder', path})}
          />
        </Suspense>
      )}

      {/* DIRECTORY IMPORT TREE CONFIRMATION MODAL */}
      {player.pendingScan && (
        <Suspense fallback={null}>
          <ImportConfirmModal
            scanResult={player.pendingScan}
            isAppending={Boolean(player.library && player.library.tracks.length > 0)}
            duplicateReport={player.pendingDuplicateReport}
            onRelinkDuplicatesOnly={player.relinkFromPendingScan}
            onConfirm={(included, excluded) => {
              player.confirmPendingImport(included, excluded);
              if (!player.library) {
                setActiveView({type: 'folder', path: ''});
              }
            }}
            onCancel={player.cancelPendingImport}
          />
        </Suspense>
      )}

      {/* PLAYLIST CREATE / ADD TRACKS MODAL */}
      {playlistModalState.open && (
        <Suspense fallback={null}>
          <PlaylistModal
            playlists={player.library?.playlists ?? []}
            trackIdsToAdd={playlistModalState.trackIds}
            mode={playlistModalState.mode}
            onAddToPlaylist={player.addTracksToPlaylist}
            onRemoveFromPlaylist={player.removeManyFromPlaylist}
            onCreatePlaylist={(name, ids) => {
              player.createPlaylist(name, ids);
            }}
            onClose={() => setPlaylistModalState((s) => ({...s, open: false}))}
          />
        </Suspense>
      )}

      {/* NON-INTRUSIVE TOAST FEEDBACK */}
      {player.toast && (
        <div
          key={player.toast.id}
          role="status"
          className="fixed top-4 right-4 z-50 max-w-sm px-4 py-2.5 rounded-xl bg-[#181B24] text-white border border-white/12 shadow-2xl text-xs font-medium"
        >
          {player.toast.text}
        </div>
      )}
    </div>
  );
}
