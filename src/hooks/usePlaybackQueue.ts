import {Dispatch, SetStateAction, useCallback, useMemo, useRef, useState} from 'react';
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

/**
 * Pure helper for keeping shuffledIds in sync when tracks are appended to queueTrackIds.
 * Prevents the shuffle queue from collapsing down to only newly appended tracks when
 * shuffledIds was empty (e.g. after restoring persisted queueTrackIds on startup).
 */
export function appendToShuffledQueue(
  prevShuf: string[],
  prevQueue: string[],
  additions: string[],
  playMode: PlayMode,
  anchorTrackId?: string | null,
  shuffleAdditions = false
): string[] {
  if (additions.length === 0) return prevShuf;

  if (prevShuf.length > 0) {
    const existing = new Set(prevShuf);
    const uniqueAdds = additions.filter((id) => !existing.has(id));
    if (uniqueAdds.length === 0) return prevShuf;
    return [...prevShuf, ...(shuffleAdditions ? fisherYatesShuffle(uniqueAdds) : uniqueAdds)];
  }

  if (playMode !== 'shuffle') {
    return prevShuf;
  }

  const combined = [...prevQueue];
  const seen = new Set(combined);
  for (const id of additions) {
    if (!seen.has(id)) {
      seen.add(id);
      combined.push(id);
    }
  }
  return fisherYatesShuffle(combined, anchorTrackId ?? undefined);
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

  const queueTrackIdsRef = useRef(queueTrackIds);
  queueTrackIdsRef.current = queueTrackIds;
  const playModeRef = useRef(playMode);
  playModeRef.current = playMode;
  const currentTrackIdRef = useRef(currentTrackId);
  currentTrackIdRef.current = currentTrackId;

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
      const currentQueue = queueTrackIdsRef.current;
      const existing = new Set(currentQueue);
      const additions = trackIds.filter((id) => !existing.has(id));

      if (additions.length > 0) {
        const nextQueue = [...currentQueue, ...additions];
        queueTrackIdsRef.current = nextQueue;
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          appendToShuffledQueue(
            prevShuf,
            currentQueue,
            additions,
            playModeRef.current,
            targetId,
            true
          )
        );
        showToast(`已追加 ${additions.length} 首曲目到播放队列并开始播放`, 'success');
      }
      setQueueSourceLabel(sourceLabel);
      void loadAndPlayTrack(targetId, true);
    },
    [loadAndPlayTrack, showToast]
  );

  // Double-clicking a single track appends ONLY that track to queue (without clearing) and plays it
  const playSingleTrackAppend = useCallback(
    (trackId: string) => {
      const currentQueue = queueTrackIdsRef.current;
      const alreadyInQueue = currentQueue.includes(trackId);
      if (!alreadyInQueue) {
        const nextQueue = [...currentQueue, trackId];
        queueTrackIdsRef.current = nextQueue;
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          appendToShuffledQueue(
            prevShuf,
            currentQueue,
            [trackId],
            playModeRef.current,
            trackId,
            false
          )
        );
        const title = trackMap.get(trackId)?.title;
        if (title) showToast(`已追加并播放：${title}`);
      }
      void loadAndPlayTrack(trackId, true);
    },
    [loadAndPlayTrack, trackMap, showToast]
  );

  const enqueueTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const currentQueue = queueTrackIdsRef.current;
      const existing = new Set(currentQueue);
      const additions = trackIds.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        const nextQueue = [...currentQueue, ...additions];
        queueTrackIdsRef.current = nextQueue;
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          appendToShuffledQueue(
            prevShuf,
            currentQueue,
            additions,
            playModeRef.current,
            currentTrackIdRef.current,
            false
          )
        );
        showToast(`已追加 ${additions.length} 首曲目到播放队列`, 'success');
      } else {
        showToast('所选曲目已在播放队列中');
      }
    },
    [showToast]
  );

  // Insert one or more tracks right after the currently playing track (Play Next / 插队)
  const playNextTracks = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const activeId = currentTrackIdRef.current;
      const deduped = Array.from(new Set(trackIds)).filter((id) => id !== activeId);
      if (deduped.length === 0) {
        showToast('该曲目正在播放中');
        return;
      }
      const insertSet = new Set(deduped);

      const insertAfterCurrent = (list: string[]): string[] => {
        const cleaned = list.filter((id) => !insertSet.has(id));
        if (!activeId) return [...deduped, ...cleaned];
        const idx = cleaned.indexOf(activeId);
        if (idx < 0) return [...deduped, ...cleaned];
        return [...cleaned.slice(0, idx + 1), ...deduped, ...cleaned.slice(idx + 1)];
      };

      const nextQueue = insertAfterCurrent(queueTrackIdsRef.current);
      queueTrackIdsRef.current = nextQueue;
      setQueueTrackIds(nextQueue);
      setShuffledIds((prev) => (prev.length > 0 ? insertAfterCurrent(prev) : prev));

      if (deduped.length === 1) {
        const title = trackMap.get(deduped[0])?.title || '所选曲目';
        showToast(`已设为下一首播放：${title}`, 'success');
      } else {
        showToast(`已将 ${deduped.length} 首曲目设为下一首播放`, 'success');
      }
    },
    [trackMap, showToast]
  );

  // Pointer drag reorder within the active visible queue
  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    const move = (list: string[]): string[] => {
      if (fromIndex >= list.length || toIndex >= list.length) return list;
      const copy = [...list];
      const [item] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, item);
      return copy;
    };
    if (playModeRef.current === 'shuffle') {
      setShuffledIds((prev) => move(prev.length > 0 ? prev : queueTrackIdsRef.current));
    } else {
      setQueueTrackIds((prev) => {
        const next = move(prev);
        queueTrackIdsRef.current = next;
        return next;
      });
    }
  }, []);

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
      const currentQueue = queueTrackIdsRef.current;
      const existing = new Set(currentQueue);
      const additions = ids.filter((id) => !existing.has(id));
      if (additions.length > 0) {
        const nextQueue = [...currentQueue, ...additions];
        queueTrackIdsRef.current = nextQueue;
        setQueueTrackIds(nextQueue);
        setShuffledIds((prevShuf) =>
          appendToShuffledQueue(
            prevShuf,
            currentQueue,
            additions,
            playModeRef.current,
            currentTrackIdRef.current,
            false
          )
        );
        showToast(
          `已将 ${folderPaths.length} 个目录下的 ${additions.length} 首曲目加入播放队列`,
          'success'
        );
      } else {
        showToast('所选目录下的曲目已在播放队列中');
      }
    },
    [collectTrackIdsForFolders, showToast]
  );

  const removeFromQueue = useCallback(
    (trackId: string) => {
      setQueueTrackIds((prev) => {
        const next = prev.filter((id) => id !== trackId);
        queueTrackIdsRef.current = next;
        return next;
      });
      setShuffledIds((prev) => prev.filter((id) => id !== trackId));
      if (currentTrackIdRef.current && currentTrackIdRef.current === trackId) {
        stopCurrentPlayback(false);
      }
    },
    [stopCurrentPlayback]
  );

  const removeManyFromQueue = useCallback(
    (trackIds: string[]) => {
      if (trackIds.length === 0) return;
      const toRemove = new Set(trackIds);
      setQueueTrackIds((prev) => {
        const next = prev.filter((id) => !toRemove.has(id));
        queueTrackIdsRef.current = next;
        return next;
      });
      setShuffledIds((prev) => prev.filter((id) => !toRemove.has(id)));
      if (currentTrackIdRef.current && toRemove.has(currentTrackIdRef.current)) {
        stopCurrentPlayback(false);
      }
      showToast(`已从播放队列移除 ${trackIds.length} 首曲目`);
    },
    [stopCurrentPlayback, showToast]
  );

  const removeFoldersFromQueue = useCallback(
    (folderPaths: string[]) => {
      if (folderPaths.length === 0) return;
      const ids = collectTrackIdsForFolders(folderPaths);
      const idSet = new Set(ids);
      const present = queueTrackIdsRef.current.filter((id) => idSet.has(id));
      if (present.length === 0) {
        showToast('所选目录下暂无歌曲在播放队列中');
        return;
      }
      removeManyFromQueue(present);
    },
    [collectTrackIdsForFolders, removeManyFromQueue, showToast]
  );

  const clearQueue = useCallback(() => {
    stopCurrentPlayback(true);
    queueTrackIdsRef.current = [];
    setQueueTrackIds([]);
    setShuffledIds([]);
    setQueueSourceLabel('');
    showToast('已清空播放队列');
  }, [stopCurrentPlayback, showToast]);

  const cyclePlayMode = useCallback(() => {
    setPlayMode((prev) => {
      const next: PlayMode =
        prev === 'repeat-all' ? 'shuffle' : prev === 'shuffle' ? 'repeat-one' : 'repeat-all';
      playModeRef.current = next;
      if (next === 'shuffle' && queueTrackIdsRef.current.length > 0) {
        setShuffledIds(
          fisherYatesShuffle(queueTrackIdsRef.current, currentTrackIdRef.current ?? undefined)
        );
      }
      const label =
        next === 'repeat-all' ? '列表循环' : next === 'shuffle' ? '随机播放' : '单曲循环';
      showToast(`播放模式：${label}`);
      return next;
    });
  }, [setPlayMode, showToast]);

  const pruneQueueTrackIds = useCallback((removeSet: Set<string>) => {
    if (removeSet.size === 0) return;
    setQueueTrackIds((prev) => {
      const next = prev.filter((id) => !removeSet.has(id));
      queueTrackIdsRef.current = next;
      return next;
    });
    setShuffledIds((prev) => prev.filter((id) => !removeSet.has(id)));
  }, []);

  const retainQueueTrackIds = useCallback((validSet: Set<string>) => {
    setQueueTrackIds((prev) => {
      const next = prev.filter((id) => validSet.has(id));
      queueTrackIdsRef.current = next;
      return next;
    });
    setShuffledIds((prev) => prev.filter((id) => validSet.has(id)));
  }, []);

  const remapQueueTrackIds = useCallback((idRemap: Map<string, string>) => {
    if (idRemap.size === 0) return;
    setQueueTrackIds((prev) => {
      const next = prev.map((id) => idRemap.get(id) ?? id);
      queueTrackIdsRef.current = next;
      return next;
    });
    setShuffledIds((prev) => prev.map((id) => idRemap.get(id) ?? id));
  }, []);

  const resetQueueState = useCallback(() => {
    queueTrackIdsRef.current = [];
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
    retainQueueTrackIds,
    remapQueueTrackIds,
    resetQueueState,
  };
}
