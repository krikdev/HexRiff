import {Dispatch, SetStateAction, useCallback, useMemo, useState} from 'react';
import {FolderNode, PlayMode, TrackMeta} from '../types/music';
import {collectFolderTrackIds, findFolderNode} from '../utils/directoryScanner';
import {fisherYatesShuffle} from '../utils/libraryHelpers';
import {ToastMessage} from './useToast';

interface UsePlaybackQueueParams {
  folderTree: FolderNode | null;
  trackMap: Map<string, TrackMeta>;
  playMode: PlayMode;
  setPlayMode: Dispatch<SetStateAction<PlayMode>>;
  currentTrackId: string | null;
  loadAndPlayTrack: (trackId: string, autoPlay?: boolean) => Promise<void>;
  stopCurrentPlayback: (clearLyrics?: boolean) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function usePlaybackQueue({
  folderTree,
  trackMap,
  playMode,
  setPlayMode,
  currentTrackId,
  loadAndPlayTrack,
  stopCurrentPlayback,
  showToast,
}: UsePlaybackQueueParams) {
  const [queueTrackIds, setQueueTrackIds] = useState<string[]>([]);
  const [shuffledIds, setShuffledIds] = useState<string[]>([]);
  const [queueSourceLabel, setQueueSourceLabel] = useState<string>('');

  const activeOrderedQueue = useMemo(() => {
    if (playMode === 'shuffle') {
      return shuffledIds.length > 0 ? shuffledIds : queueTrackIds;
    }
    return queueTrackIds;
  }, [playMode, shuffledIds, queueTrackIds]);

  // Append a directory or playlist to the existing queue (never clears existing queue!) and start playing
  const playContextTracks = useCallback(
    (trackIds: string[], startTrackId?: string, sourceLabel = '当前列表') => {
      if (trackIds.length === 0) {
        showToast('当前列表没有可播放的曲目', 'warning');
        return;
      }
      const targetId = startTrackId && trackIds.includes(startTrackId) ? startTrackId : trackIds[0];
      const existing = new Set(queueTrackIds);
      const additions = trackIds.filter((id) => !existing.has(id));

      if (additions.length > 0) {
        const nextQueue = [...queueTrackIds, ...additions];
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          prevShuf.length === 0
            ? fisherYatesShuffle(nextQueue, targetId)
            : [...prevShuf, ...fisherYatesShuffle(additions)]
        );
        showToast(`已追加 ${additions.length} 首曲目到播放队列并开始播放`, 'success');
      }
      setQueueSourceLabel(sourceLabel);
      void loadAndPlayTrack(targetId, true);
    },
    [queueTrackIds, loadAndPlayTrack, showToast]
  );

  // Double-clicking a single track appends ONLY that track to queue (without clearing) and plays it
  const playSingleTrackAppend = useCallback(
    (trackId: string) => {
      const alreadyInQueue = queueTrackIds.includes(trackId);
      if (!alreadyInQueue) {
        setQueueTrackIds((prev) => (prev.includes(trackId) ? prev : [...prev, trackId]));
        setShuffledIds((prevShuf) =>
          prevShuf.includes(trackId)
            ? prevShuf
            : prevShuf.length === 0
            ? [trackId]
            : [...prevShuf, trackId]
        );
        const title = trackMap.get(trackId)?.title;
        if (title) showToast(`已追加并播放：${title}`);
      }
      void loadAndPlayTrack(trackId, true);
    },
    [queueTrackIds, loadAndPlayTrack, trackMap, showToast]
  );

  const enqueueTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const existing = new Set(queueTrackIds);
      const additions = trackIds.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        setQueueTrackIds((prev) => [...prev, ...additions]);
        setShuffledIds((prevShuf) => [...prevShuf, ...additions]);
        showToast(`已追加 ${additions.length} 首曲目到播放队列`, 'success');
      } else {
        showToast('所选曲目已在播放队列中');
      }
    },
    [queueTrackIds, showToast]
  );

  // Insert one or more tracks right after the currently playing track (Play Next / 插队)
  const playNextTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const deduped = Array.from(new Set(trackIds)).filter((id) => id !== currentTrackId);
      if (deduped.length === 0) {
        showToast('该曲目正在播放中');
        return;
      }
      const insertSet = new Set(deduped);

      const insertAfterCurrent = (list: string[]): string[] => {
        const cleaned = list.filter((id) => !insertSet.has(id));
        if (!currentTrackId) return [...deduped, ...cleaned];
        const idx = cleaned.indexOf(currentTrackId);
        if (idx < 0) return [...deduped, ...cleaned];
        return [...cleaned.slice(0, idx + 1), ...deduped, ...cleaned.slice(idx + 1)];
      };

      setQueueTrackIds((prev) => insertAfterCurrent(prev));
      setShuffledIds((prev) => (prev.length > 0 ? insertAfterCurrent(prev) : prev));

      if (deduped.length === 1) {
        const title = trackMap.get(deduped[0])?.title || '所选曲目';
        showToast(`已设为下一首播放：${title}`, 'success');
      } else {
        showToast(`已将 ${deduped.length} 首曲目设为下一首播放`, 'success');
      }
    },
    [currentTrackId, trackMap, showToast]
  );

  // Pointer drag reorder within the active visible queue
  const reorderQueue = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
      const move = (list: string[]): string[] => {
        if (fromIndex >= list.length || toIndex >= list.length) return list;
        const copy = [...list];
        const [item] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, item);
        return copy;
      };
      if (playMode === 'shuffle') {
        setShuffledIds((prev) => move(prev.length > 0 ? prev : queueTrackIds));
      } else {
        setQueueTrackIds((prev) => move(prev));
      }
    },
    [playMode, queueTrackIds]
  );

  const collectTrackIdsForFolders = useCallback(
    (folderPaths: string[]): string[] => {
      if (!folderTree || folderPaths.length === 0) return [];
      const seen = new Set<string>();
      const ordered: string[] = [];
      for (const fp of folderPaths) {
        const node = findFolderNode(folderTree, fp);
        if (!node) continue;
        const ids = collectFolderTrackIds(node, true);
        for (const id of ids) {
          if (!seen.has(id)) {
            seen.add(id);
            ordered.push(id);
          }
        }
      }
      return ordered;
    },
    [folderTree]
  );

  const enqueueFolders = useCallback(
    (folderPaths: string[]) => {
      if (folderPaths.length === 0) return;
      const ids = collectTrackIdsForFolders(folderPaths);
      if (ids.length === 0) {
        showToast('所选目录下没有可加入的曲目', 'warning');
        return;
      }
      const existing = new Set(queueTrackIds);
      const additions = ids.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        setQueueTrackIds((prev) => [...prev, ...additions]);
        setShuffledIds((prevShuf) => [...prevShuf, ...additions]);
        showToast(
          `已将 ${folderPaths.length} 个目录下的 ${additions.length} 首曲目加入播放队列`,
          'success'
        );
      } else {
        showToast('所选目录下的曲目已在播放队列中');
      }
    },
    [collectTrackIdsForFolders, queueTrackIds, showToast]
  );

  const removeFromQueue = useCallback((trackId: string) => {
    setQueueTrackIds((prev) => prev.filter((id) => id !== trackId));
    setShuffledIds((prev) => prev.filter((id) => id !== trackId));
  }, []);

  const removeManyFromQueue = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const toRemove = new Set(trackIds);
      setQueueTrackIds((prev) => prev.filter((id) => !toRemove.has(id)));
      setShuffledIds((prev) => prev.filter((id) => !toRemove.has(id)));
      if (currentTrackId && toRemove.has(currentTrackId)) {
        stopCurrentPlayback(false);
      }
      showToast(`已从播放队列移除 ${trackIds.length} 首曲目`);
    },
    [currentTrackId, stopCurrentPlayback, showToast]
  );

  const removeFoldersFromQueue = useCallback(
    (folderPaths: string[]) => {
      if (folderPaths.length === 0) return;
      const ids = collectTrackIdsForFolders(folderPaths);
      const idSet = new Set(ids);
      const present = queueTrackIds.filter((id) => idSet.has(id));
      if (present.length === 0) {
        showToast('所选目录下暂无歌曲在播放队列中');
        return;
      }
      removeManyFromQueue(present);
    },
    [collectTrackIdsForFolders, queueTrackIds, removeManyFromQueue, showToast]
  );

  const clearQueue = useCallback(() => {
    stopCurrentPlayback(true);
    setQueueTrackIds([]);
    setShuffledIds([]);
    setQueueSourceLabel('');
    showToast('已清空播放队列');
  }, [stopCurrentPlayback, showToast]);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => {
      const next: PlayMode =
        prev === 'repeat-all' ? 'shuffle' : prev === 'shuffle' ? 'repeat-one' : 'repeat-all';
      if (next === 'shuffle' && queueTrackIds.length > 0) {
        setShuffledIds(fisherYatesShuffle(queueTrackIds, currentTrackId ?? undefined));
      }
      const label =
        next === 'repeat-all' ? '列表循环' : next === 'shuffle' ? '随机播放' : '单曲循环';
      showToast(`播放模式：${label}`);
      return next;
    });
  }, [setPlayMode, queueTrackIds, currentTrackId, showToast]);

  const pruneQueueTrackIds = useCallback((removeSet: Set<string>) => {
    if (removeSet.size === 0) return;
    setQueueTrackIds((prev) => prev.filter((id) => !removeSet.has(id)));
    setShuffledIds((prev) => prev.filter((id) => !removeSet.has(id)));
  }, []);

  const remapQueueTrackIds = useCallback((idRemap: Map<string, string>) => {
    if (idRemap.size === 0) return;
    setQueueTrackIds((prev) => prev.map((id) => idRemap.get(id) ?? id));
    setShuffledIds((prev) => prev.map((id) => idRemap.get(id) ?? id));
  }, []);

  const resetQueueState = useCallback(() => {
    setQueueTrackIds([]);
    setShuffledIds([]);
    setQueueSourceLabel('');
  }, []);

  return {
    queueTrackIds,
    setQueueTrackIds,
    shuffledIds,
    setShuffledIds,
    queueSourceLabel,
    activeOrderedQueue,
    playContextTracks,
    playSingleTrackAppend,
    enqueueTracks,
    playNextTracks,
    reorderQueue,
    enqueueFolders,
    removeFromQueue,
    removeManyFromQueue,
    removeFoldersFromQueue,
    clearQueue,
    cyclePlayMode,
    pruneQueueTrackIds,
    remapQueueTrackIds,
    resetQueueState,
  };
}
