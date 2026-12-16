import React, {useState} from 'react';
import {ListMusic, Plus, X} from 'lucide-react';
import {Playlist} from '../types/music';

interface PlaylistModalProps {
  playlists: Playlist[];
  trackIdsToAdd: string[];
  mode: 'add-tracks' | 'create-only';
  onAddToPlaylist: (playlistId: string, trackIds: string[]) => void;
  onCreatePlaylist: (name: string, trackIds: string[]) => void;
  onClose: () => void;
}

export const PlaylistModal: React.FC<PlaylistModalProps> = ({
  playlists,
  trackIdsToAdd,
  mode,
  onAddToPlaylist,
  onCreatePlaylist,
  onClose,
}) => {
  const [newName, setNewName] = useState('');

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed, trackIdsToAdd);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#13151B] border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.08] dark:border-white/[0.08]">
          <div>
            <h3 className="text-base font-semibold text-[#111318] dark:text-white">
              {mode === 'create-only' ? '新建歌单' : `加入歌单 (${trackIdsToAdd.length} 首)`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center rounded-lg text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Quick create new playlist */}
          <form onSubmit={handleCreate} className="space-y-2.5">
            <label className="block text-xs font-medium text-neutral-500 dark:text-neutral-400">
              {mode === 'create-only' ? '歌单名称' : '新建歌单并直接加入'}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如：深夜车内、无损精选、工作白噪音..."
                className="flex-1 h-10 px-3 rounded-lg bg-black/[0.03] dark:bg-[#0B0C0F] border border-black/10 dark:border-white/10 text-sm text-[#111318] dark:text-white placeholder:text-neutral-400 focus:outline-none focus:border-[#D94A2B] dark:focus:border-[#E85D3F]"
              />
              <button
                type="submit"
                disabled={!newName.trim()}
                className="h-10 px-4 rounded-lg bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>创建</span>
              </button>
            </div>
          </form>

          {/* Existing playlists list */}
          {mode === 'add-tracks' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                添加到已有歌单
              </p>
              {playlists.length === 0 ? (
                <p className="text-xs text-neutral-500 py-4 text-center border border-dashed border-black/10 dark:border-white/10 rounded-lg">
                  还没有歌单，可在上方直接创建一个新歌单
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.06] border border-black/[0.08] dark:border-white/[0.08] rounded-xl">
                  {playlists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        onAddToPlaylist(pl.id, trackIdsToAdd);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors min-h-[48px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ListMusic className="w-4 h-4 text-[#D94A2B] dark:text-[#E85D3F] shrink-0" />
                        <span className="text-sm font-medium text-[#111318] dark:text-neutral-100 truncate">
                          {pl.name}
                        </span>
                      </div>
                      <span className="text-xs text-neutral-500 font-mono-num shrink-0">
                        {pl.trackIds.length} 首
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
