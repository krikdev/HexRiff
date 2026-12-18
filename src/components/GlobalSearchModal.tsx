import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  CornerDownRight,
  Folder,
  ListEnd,
  Play,
  Search,
  X,
} from 'lucide-react';
import {FolderNode, TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';
import {searchGlobalLibrary, tokenizeSearchQuery} from '../utils/trackFilterSort';
import {CoverArt} from './CoverArt';

interface GlobalSearchModalProps {
  open: boolean;
  tracks: TrackMeta[];
  folderTree: FolderNode | null;
  getTrackCoverUrl: (track: TrackMeta) => string | null;
  onClose: () => void;
  onPlayTrack: (trackId: string) => void;
  onPlayNext: (trackIds: string[]) => void;
  onEnqueueTracks: (trackIds: string[]) => void;
  onNavigateFolder: (folderPath: string) => void;
}

function collectAllFolders(node: FolderNode | null): FolderNode[] {
  if (!node) return [];
  const res: FolderNode[] = [];
  const walk = (n: FolderNode) => {
    if (n.path) res.push(n);
    for (const c of n.children) walk(c);
  };
  walk(node);
  return res;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function HighlightText({text, terms}: {text: string; terms: string[]}) {
  if (!text || terms.length === 0) return <>{text}</>;
  const unique = Array.from(new Set(terms)).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'gi');
  const parts = text.split(re);
  if (parts.length <= 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="bg-transparent text-accent font-semibold">
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  tracks,
  folderTree,
  getTrackCoverUrl,
  onClose,
  onPlayTrack,
  onPlayNext,
  onEnqueueTracks,
  onNavigateFolder,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  const allFolders = useMemo(() => collectAllFolders(folderTree), [folderTree]);

  const searchTerms = useMemo(() => tokenizeSearchQuery(query).terms, [query]);

  const {matchedFolders, matchedTracks, totalTrackMatches} = useMemo(
    () => searchGlobalLibrary(tracks, allFolders, query),
    [query, allFolders, tracks]
  );

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (matchedTracks.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(matchedTracks.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = matchedTracks[activeIdx];
      if (target) {
        onPlayTrack(target.id);
        onClose();
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[8vh] sm:pt-[12vh] px-3 sm:px-4 bg-black/55 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="全局曲库搜索"
        onKeyDown={handleKeyDown}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-surface border border-black/10 dark:border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-black/[0.08] dark:border-white/[0.08] shrink-0">
          <Search className="w-4 h-4 text-accent shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`全局搜索 ${tracks.length} 首歌曲、歌手、专辑或目录...`}
            className="flex-1 bg-transparent text-sm sm:text-base text-[#111318] dark:text-white placeholder:text-neutral-400 focus:outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="清空"
              className="p-1.5 rounded-md text-neutral-400 hover:text-[#111318] dark:hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="hidden sm:inline-flex items-center px-2 py-1 rounded text-[11px] font-mono-num text-neutral-400 border border-black/10 dark:border-white/10"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* Matched Folders */}
          {matchedFolders.length > 0 && (
            <div>
              <div className="px-2 pb-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                {query.trim() ? `匹配目录 (${matchedFolders.length})` : '快速进入目录'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {matchedFolders.map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => {
                      onNavigateFolder(f.path);
                      onClose();
                    }}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left bg-black/[0.025] dark:bg-white/[0.03] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder className="w-4 h-4 text-accent shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#111318] dark:text-white truncate">
                          <HighlightText text={f.name} terms={searchTerms} />
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate">{f.path}</p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono-num text-neutral-400 shrink-0">
                      {f.totalTrackCount} 首
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Matched Tracks */}
          <div>
            <div className="px-2 pb-1.5 flex items-center justify-between text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
              <span>
                {query.trim()
                  ? `匹配曲目 (${totalTrackMatches}${totalTrackMatches > 60 ? '，展示前 60 首' : ''})`
                  : '曲库曲目预览'}
              </span>
              <span className="hidden sm:inline">↑↓ 选择 · Enter 立即播放</span>
            </div>

            {matchedTracks.length === 0 ? (
              <div className="py-10 text-center text-xs text-neutral-400">
                未找到包含「{query.trim()}」的曲目或目录
              </div>
            ) : (
              <div className="divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                {matchedTracks.map((track, idx) => {
                  const isHighlighted = idx === activeIdx;
                  return (
                    <div
                      key={track.id}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors ${
                        isHighlighted
                          ? 'bg-accent/8 dark:bg-accent/14'
                          : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onPlayTrack(track.id);
                          onClose();
                        }}
                        className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                      >
                        <CoverArt
                          src={getTrackCoverUrl(track)}
                          alt={track.title}
                          sizeClass="w-9 h-9"
                          roundedClass="rounded-md"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-[#111318] dark:text-white truncate">
                            <HighlightText text={track.title} terms={searchTerms} />
                          </p>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                            <HighlightText text={track.artist} terms={searchTerms} />
                            {track.album && track.album !== '未知专辑' && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <HighlightText text={track.album} terms={searchTerms} />
                              </>
                            )}
                            {track.folderPath && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span>{track.folderPath}</span>
                              </>
                            )}
                          </p>
                        </div>
                      </button>

                      <span className="hidden sm:inline text-xs font-mono-num text-neutral-400 shrink-0">
                        {formatDuration(track.duration)}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onPlayTrack(track.id);
                            onClose();
                          }}
                          title="立即播放"
                          aria-label={`播放 ${track.title}`}
                          className="w-8 h-8 rounded-md flex items-center justify-center text-accent hover:bg-accent/12"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPlayNext([track.id])}
                          title="下一首播放（插队）"
                          aria-label={`下一首播放 ${track.title}`}
                          className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        >
                          <CornerDownRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEnqueueTracks([track.id])}
                          title="追加到队列末尾"
                          aria-label={`入队 ${track.title}`}
                          className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-500 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                        >
                          <ListEnd className="w-3.5 h-3.5" />
                        </button>
                        {track.folderPath && (
                          <button
                            type="button"
                            onClick={() => {
                              onNavigateFolder(track.folderPath);
                              onClose();
                            }}
                            title={`定位到目录：${track.folderPath}`}
                            aria-label={`定位目录 ${track.folderPath}`}
                            className="w-8 h-8 rounded-md flex items-center justify-center text-neutral-400 hover:text-[#111318] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
                          >
                            <Folder className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
