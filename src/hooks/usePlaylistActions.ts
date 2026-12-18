import {useCallback} from 'react';
import {LibraryIndex, Playlist} from '../types/music';
import {ToastMessage} from './useToast';

interface UsePlaylistActionsParams {
  library: LibraryIndex | null;
  commitLibrary: (next: LibraryIndex) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function usePlaylistActions({
  library,
  commitLibrary,
  showToast,
}: UsePlaylistActionsParams) {
  const createPlaylist = useCallback(
    (name: string, initialTrackIds: string[] = []): Playlist | null => {
      if (!library) return null;
      const trimmed = name.trim();
      if (!trimmed) return null;
      const now = new Date().toISOString();
      const uniqueIds = Array.from(new Set(initialTrackIds));
      const newPl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: trimmed,
        createdAt: now,
        updatedAt: now,
        trackIds: uniqueIds,
      };
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: [...library.playlists, newPl],
      });
      showToast(
        uniqueIds.length > 0
          ? `已创建歌单「${trimmed}」并加入 ${uniqueIds.length} 首曲目`
          : `已创建歌单「${trimmed}」`,
        'success'
      );
      return newPl;
    },
    [library, commitLibrary, showToast]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, nextName: string) => {
      if (!library) return;
      const trimmed = nextName.trim();
      if (!trimmed) return;
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId ? {...pl, name: trimmed, updatedAt: now} : pl
        ),
      });
      showToast(`歌单已重命名为「${trimmed}」`, 'success');
    },
    [library, commitLibrary, showToast]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      if (!library) return;
      const target = library.playlists.find((p) => p.id === playlistId);
      commitLibrary({
        ...library,
        updatedAt: new Date().toISOString(),
        playlists: library.playlists.filter((p) => p.id !== playlistId),
      });
      if (target) showToast(`已删除歌单「${target.name}」`);
    },
    [library, commitLibrary, showToast]
  );

  const addTracksToPlaylist = useCallback(
    (playlistId: string, trackIds: string[]) => {
      if (!library || trackIds.length === 0) return;
      const target = library.playlists.find((p) => p.id === playlistId);
      if (!target) return;

      const existing = new Set(target.trackIds);
      const additions = trackIds.filter((id) => !existing.has(id));
      if (additions.length === 0) {
        showToast(`所选曲目均已在「${target.name}」中`);
        return;
      }

      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: [...pl.trackIds, ...additions], updatedAt: now}
            : pl
        ),
      });
      showToast(`已将 ${additions.length} 首曲目加入「${target.name}」`, 'success');
    },
    [library, commitLibrary, showToast]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      if (!library) return;
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: pl.trackIds.filter((id) => id !== trackId), updatedAt: now}
            : pl
        ),
      });
      showToast('已从歌单移除曲目');
    },
    [library, commitLibrary, showToast]
  );

  const removeManyFromPlaylist = useCallback(
    (playlistId: string, trackIds: string[]) => {
      if (!library || trackIds.length === 0) return;
      const removeSet = new Set(trackIds);
      const now = new Date().toISOString();
      commitLibrary({
        ...library,
        updatedAt: now,
        playlists: library.playlists.map((pl) =>
          pl.id === playlistId
            ? {...pl, trackIds: pl.trackIds.filter((id) => !removeSet.has(id)), updatedAt: now}
            : pl
        ),
      });
      showToast(`已从歌单移除 ${trackIds.length} 首曲目`);
    },
    [library, commitLibrary, showToast]
  );

  return {
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    removeManyFromPlaylist,
  };
}
