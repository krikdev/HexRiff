import React, {useEffect, useMemo, useState} from 'react';
import {Check, ListMusic, Play, Trash2, X} from 'lucide-react';
import {TrackMeta} from '../types/music';
import {formatDuration} from '../utils/audioMetadata';

interface QueuePanelProps {
  orderedTrackIds: string[];
  trackMap: Map<string, TrackMeta>;
  currentTrackId: string | null;
  isPlaying: boolean;
  sourceLabel: string;
  onSelectTrack: (trackId: string) => void;
  onRemoveTrack: (trackId: string) => void;
  onRemoveManyTracks: (trackIds: string[]) => void;
  onClearQueue: () => void;
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  orderedTrackIds,
  trackMap,
  currentTrackId,
  isPlaying,
  sourceLabel,
  onSelectTrack,
  onRemoveTrack,
  onRemoveManyTracks,
  onClearQueue,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const tracks = useMemo(
    () =>
      orderedTrackIds
        .map((id) => trackMap.get(id))
        .filter((t): t is TrackMeta => Boolean(t)),
    [orderedTrackIds, trackMap]
  );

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
          双击任意曲目或点击「播放本目录」即可追加到播放队列
        </p>
      </div>
    );
  }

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

        <div className="flex items-center gap-2 shrink-0">
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => {
                onRemoveManyTracks(Array.from(selectedIds));
                setSelectedIds(new Set());
              }}
              className="h-7 px-2.5 rounded-md bg-red-600 text-white text-xs font-medium inline-flex items-center gap-1 hover:bg-red-700 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" />
              <span>删除 ({selectedIds.size})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedIds(new Set());
              onClearQueue();
            }}
            className="h-7 px-2 rounded-md text-neutral-500 dark:text-neutral-400 hover:text-red-500 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
          >
            清空队列
          </button>
        </div>
      </div>

      {/* Subtle hint */}
      <div className="px-4 py-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center justify-between shrink-0">
        <span className="truncate">{sourceLabel || '当前播放队列'}</span>
        <span className="shrink-0 ml-2">双击切换歌曲</span>
      </div>

      {/* Queue Rows */}
      <div className="flex-1 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
        {tracks.map((track, idx) => {
          const isCurrent = track.id === currentTrackId;
          const isSelected = selectedIds.has(track.id);
          const isFocused = focusedId === track.id;

          return (
            <div
              key={`${track.id}-${idx}`}
              onClick={() => setFocusedId(track.id)}
              onDoubleClick={() => onSelectTrack(track.id)}
              title="双击切换播放此曲"
              className={`group flex items-center gap-2.5 px-3 py-2 transition-colors select-none cursor-default min-h-[48px] ${
                isCurrent
                  ? 'bg-[#D94A2B]/8 dark:bg-[#E85D3F]/12'
                  : isSelected || isFocused
                  ? 'bg-black/[0.04] dark:bg-white/[0.05]'
                  : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
              }`}
            >
              {/* Permanent Checkbox for batch deletion */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSelect(track.id);
                }}
                onDoubleClick={(e) => e.stopPropagation()}
                aria-label={`勾选 ${track.title}`}
                className="w-7 h-7 flex items-center justify-center shrink-0"
              >
                <span
                  className={`w-[16px] h-[16px] rounded-[4px] border flex items-center justify-center transition-colors ${
                    isSelected
                      ? 'bg-[#D94A2B] dark:bg-[#E85D3F] border-[#D94A2B] dark:border-[#E85D3F] text-white'
                      : 'border-neutral-400/80 dark:border-neutral-600'
                  }`}
                >
                  {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                </span>
              </button>

              {/* Playing / Index marker */}
              <span className="w-5 text-center text-xs font-mono-num text-neutral-400 shrink-0">
                {isCurrent && isPlaying ? (
                  <Play className="w-3 h-3 mx-auto fill-[#D94A2B] text-[#D94A2B] dark:fill-[#E85D3F] dark:text-[#E85D3F]" />
                ) : (
                  idx + 1
                )}
              </span>

              {/* Track text (double-click to switch, single click does NOT switch) */}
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
  );
};
