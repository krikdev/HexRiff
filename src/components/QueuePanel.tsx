import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useVirtualizer} from '@tanstack/react-virtual';
import {Check, GripVertical, ListMusic, ListPlus, Play, Trash2, X} from 'lucide-react';
import {TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';

interface QueuePanelProps {
  orderedTrackIds: string[];
  trackMap: Map<string, TrackMeta>;
  currentTrackId: string | null;
  isPlaying: boolean;
  sourceLabel: string;
  onSelectTrack: (trackId: string) => void;
  onAddToPlaylist: (trackIds: string[]) => void;
  onRemoveTrack: (trackId: string) => void;
  onRemoveManyTracks: (trackIds: string[]) => void;
  onReorderQueue: (fromIndex: number, toIndex: number) => void;
  onClearQueue: () => void;
}

const QUEUE_ROW_HEIGHT = 54;
const DRAG_ACTIVATION_PX = 5;

export const QueuePanel: React.FC<QueuePanelProps> = ({
  orderedTrackIds,
  trackMap,
  currentTrackId,
  isPlaying,
  sourceLabel,
  onSelectTrack,
  onAddToPlaylist,
  onRemoveTrack,
  onRemoveManyTracks,
  onReorderQueue,
  onClearQueue,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dragFromIdx, setDragFromIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const scrollParentRef = useRef<HTMLDivElement | null>(null);

  const tracks = useMemo(
    () =>
      orderedTrackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is TrackMeta => Boolean(t)),
    [orderedTrackIds, trackMap]
  );

  const tracksLengthRef = useRef(tracks.length);
  tracksLengthRef.current = tracks.length;
  const onReorderQueueRef = useRef(onReorderQueue);
  onReorderQueueRef.current = onReorderQueue;

  // Pointer-event drag state (works reliably in macOS Tauri WKWebView, Safari, Chrome & touch)
  const dragSessionRef = useRef<{
    fromIdx: number;
    overIdx: number;
    startY: number;
    currentY: number;
    active: boolean;
    immediate: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  // Prune stale selections whenever queue changes
  useEffect(() => {
    const valid = new Set(orderedTrackIds);
    setSelectedIds((prev) => {
      let dirty = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (valid.has(id)) next.add(id);
        else dirty = true;
      });
      return dirty ? next : prev;
    });
  }, [orderedTrackIds]);

  const rowVirtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => QUEUE_ROW_HEIGHT,
    overscan: 8,
  });

  const computeDropIndex = useCallback((clientY: number): number => {
    const scrollEl = scrollParentRef.current;
    const total = tracksLengthRef.current;
    if (!scrollEl || total <= 1) return 0;
    const rect = scrollEl.getBoundingClientRect();
    const offsetY = clientY - rect.top + scrollEl.scrollTop;
    const raw = Math.floor(offsetY / QUEUE_ROW_HEIGHT);
    return Math.max(0, Math.min(total - 1, raw));
  }, []);

  // Global pointer listeners for drag-reordering + smooth edge auto-scroll
  useEffect(() => {
    let rafId = 0;

    const autoScrollTick = () => {
      const session = dragSessionRef.current;
      const scrollEl = scrollParentRef.current;
      if (!session || !session.active || !scrollEl) {
        rafId = 0;
        return;
      }
      const rect = scrollEl.getBoundingClientRect();
      const edgeZone = 38;
      let delta = 0;
      if (session.currentY < rect.top + edgeZone) {
        const ratio = Math.max(0, Math.min(1, (rect.top + edgeZone - session.currentY) / edgeZone));
        delta = -Math.ceil(3 + ratio * 10);
      } else if (session.currentY > rect.bottom - edgeZone) {
        const ratio = Math.max(
          0,
          Math.min(1, (session.currentY - (rect.bottom - edgeZone)) / edgeZone)
        );
        delta = Math.ceil(3 + ratio * 10);
      }

      if (delta !== 0) {
        scrollEl.scrollTop += delta;
        const nextOver = computeDropIndex(session.currentY);
        if (nextOver !== session.overIdx) {
          session.overIdx = nextOver;
          setDragOverIdx(nextOver);
        }
      }
      rafId = window.requestAnimationFrame(autoScrollTick);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      session.currentY = e.clientY;

      if (!session.active) {
        if (session.immediate || Math.abs(e.clientY - session.startY) >= DRAG_ACTIVATION_PX) {
          session.active = true;
          document.body.style.cursor = 'grabbing';
          document.body.style.userSelect = 'none';
          setDragFromIdx(session.fromIdx);
          const nextOver = computeDropIndex(e.clientY);
          session.overIdx = nextOver;
          setDragOverIdx(nextOver);
          if (!rafId) rafId = window.requestAnimationFrame(autoScrollTick);
        } else {
          return;
        }
      }

      const nextOver = computeDropIndex(e.clientY);
      if (nextOver !== session.overIdx) {
        session.overIdx = nextOver;
        setDragOverIdx(nextOver);
      }
    };

    const finishDrag = (commit: boolean) => {
      const session = dragSessionRef.current;
      if (!session) return;
      const wasActive = session.active;
      const from = session.fromIdx;
      const to = session.overIdx;
      dragSessionRef.current = null;
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      setDragFromIdx(null);
      setDragOverIdx(null);

      if (wasActive) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 80);
        if (commit && from !== to) {
          onReorderQueueRef.current(from, to);
        }
      }
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [computeDropIndex]);

  const beginPointerDrag = (e: React.PointerEvent, idx: number, immediate: boolean) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (tracks.length <= 1) return;
    if (immediate) {
      e.preventDefault();
      e.stopPropagation();
    }
    dragSessionRef.current = {
      fromIdx: idx,
      overIdx: idx,
      startY: e.clientY,
      currentY: e.clientY,
      active: immediate,
      immediate,
    };
    if (immediate) {
      document.body.style.cursor = 'grabbing';
      document.body.style.userSelect = 'none';
      setDragFromIdx(idx);
      setDragOverIdx(idx);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected = tracks.length > 0 && tracks.every((t) => selectedIds.has(t.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(tracks.map((t) => t.id)));
    }
  };

  if (tracks.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center px-6 text-center">
        <ListMusic className="w-8 h-8 text-neutral-400 dark:text-neutral-600 mb-3" />
        <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">播放队列为空</p>
        <p className="mt-1 text-xs text-neutral-500">
          双击任意曲目或点击「播放全部」即可追加到播放队列
        </p>
      </div>
    );
  }

  const virtualItems = rowVirtualizer.getVirtualItems();

  return (
    <div className="h-full flex flex-col min-h-0">
      {/* Queue Toolbar: Select All, Batch Delete, Clear Queue */}
      <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs shrink-0">
        <button
          type="button"
          onClick={toggleSelectAll}
          className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-300 hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap"
        >
          <span
            className={`w-[16px] h-[16px] rounded-[4px] border flex items-center justify-center transition-colors ${
              allSelected
                ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                : 'border-neutral-400 dark:border-neutral-600'
            }`}
          >
            {allSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
          </span>
          <span className="font-mono-num">
            {selectedIds.size > 0 ? `已选 ${selectedIds.size}` : `${tracks.length} 首`}
          </span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedIds.size > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  onAddToPlaylist(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                title="将已选歌曲加入歌单"
                className="h-7 px-2 rounded-md bg-[#D94A2B] dark:bg-[#E85D3F] text-white text-xs font-medium inline-flex items-center gap-1 hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <ListPlus className="w-3.5 h-3.5 shrink-0" />
                <span>入单</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onRemoveManyTracks(Array.from(selectedIds));
                  setSelectedIds(new Set());
                }}
                className="h-7 px-2 rounded-md bg-red-600 text-white text-xs font-medium inline-flex items-center gap-1 hover:bg-red-700 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3 shrink-0" />
                <span>删除 ({selectedIds.size})</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedIds(new Set());
              onClearQueue();
            }}
            className="h-7 px-1.5 rounded-md text-neutral-500 dark:text-neutral-400 hover:text-red-500 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            清空队列
          </button>
        </div>
      </div>

      {/* Subtle hint */}
      <div className="px-4 py-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between shrink-0">
        <span className="truncate">{sourceLabel || '当前播放队列'}</span>
        <span className="shrink-0 ml-2">拖拽调序 · 双击切歌</span>
      </div>

      {/* Virtualized + Pointer-Drag-Reorderable Queue Rows */}
      <div ref={scrollParentRef} className="flex-1 overflow-y-auto">
        <div
          style={{
            height: `${rowVirtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualItems.map((virtualRow) => {
            const idx = virtualRow.index;
            const track = tracks[idx];
            if (!track) return null;
            const isCurrent = track.id === currentTrackId;
            const isSelected = selectedIds.has(track.id);
            const isFocused = focusedId === track.id;
            const isDragging = dragFromIdx === idx;
            const isDropTarget = dragOverIdx === idx && dragFromIdx !== null && dragFromIdx !== idx;
            const dropAtBottom = isDropTarget && dragFromIdx !== null && dragOverIdx! > dragFromIdx;

            return (
              <div
                key={`${track.id}-${idx}`}
                onPointerDown={(e) => {
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('button')) return;
                  beginPointerDrag(e, idx, false);
                }}
                onClick={() => {
                  if (suppressNextClickRef.current) return;
                  setFocusedId(track.id);
                }}
                onDoubleClick={() => {
                  if (suppressNextClickRef.current) return;
                  onSelectTrack(track.id);
                }}
                title="按住拖动排序 · 双击切换播放此曲"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                className={`group flex items-center gap-1.5 px-2.5 border-b border-black/[0.05] dark:border-white/[0.05] transition-colors select-none cursor-grab active:cursor-grabbing ${
                  isDropTarget
                    ? dropAtBottom
                      ? 'border-b-2 border-b-[#D94A2B] dark:border-b-[#E85D3F]'
                      : 'border-t-2 border-t-[#D94A2B] dark:border-t-[#E85D3F]'
                    : ''
                } ${
                  isDragging
                    ? 'opacity-55 bg-[#D94A2B]/12 dark:bg-[#E85D3F]/18'
                    : isCurrent
                    ? 'bg-[#D94A2B]/8 dark:bg-[#E85D3F]/12'
                    : isSelected || isFocused
                    ? 'bg-black/[0.04] dark:bg-white/[0.05]'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                {/* Dedicated drag handle */}
                <span
                  aria-hidden="true"
                  onPointerDown={(e) => beginPointerDrag(e, idx, true)}
                  className="w-5 h-full -ml-1 flex items-center justify-center text-neutral-300 dark:text-neutral-600 group-hover:text-neutral-500 cursor-grab active:cursor-grabbing touch-none shrink-0"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                </span>

                {/* Permanent Checkbox for batch deletion */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleSelect(track.id);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  aria-label={`勾选 ${track.title}`}
                  className="w-6 h-6 flex items-center justify-center shrink-0"
                >
                  <span
                    className={`w-[15px] h-[15px] rounded-[4px] border flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                        : 'border-neutral-400/80 dark:border-neutral-600'
                    }`}
                  >
                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                </button>

                {/* Playing / Index marker (auto-sized by total digit count so 4-5+ digits never overlap title) */}
                <span
                  style={{minWidth: `${Math.max(2, String(tracks.length).length)}ch`}}
                  className="text-right pr-1 text-xs font-mono-num tabular-nums whitespace-nowrap text-neutral-400 shrink-0 inline-flex items-center justify-end"
                >
                  {isCurrent && isPlaying ? (
                    <Play className="w-3 h-3 fill-[#D94A2B] text-[#D94A2B] dark:fill-[#E85D3F] dark:text-[#E85D3F]" />
                  ) : (
                    idx + 1
                  )}
                </span>

                {/* Track text */}
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm truncate ${
                      isCurrent
                        ? 'font-semibold text-[#D94A2B] dark:text-[#E85D3F]'
                        : 'text-[#111318] dark:text-neutral-200'
                    }`}
                  >
                    {track.title}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                    {track.artist}
                  </p>
                </div>

                {/* Single add-to-playlist action */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToPlaylist([track.id]);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  title="加入歌单"
                  aria-label={`将 ${track.title} 加入歌单`}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-neutral-400 opacity-75 sm:opacity-0 sm:group-hover:opacity-100 hover:text-[#D94A2B] dark:hover:text-[#E85D3F] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-all shrink-0"
                >
                  <ListPlus className="w-3.5 h-3.5" />
                </button>

                <span className="text-xs font-mono-num text-neutral-400 shrink-0">
                  {formatDuration(track.duration)}
                </span>

                {/* Single remove action */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveTrack(track.id);
                  }}
                  onDoubleClick={(e) => e.stopPropagation()}
                  title="从队列移除"
                  aria-label={`从队列移除 ${track.title}`}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-neutral-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-red-500 transition-opacity shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
