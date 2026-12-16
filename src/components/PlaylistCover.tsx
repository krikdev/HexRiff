import React, {useMemo} from 'react';
import {Playlist, TrackMeta} from '../types/music';
import {CoverArt} from './CoverArt';

interface PlaylistCoverProps {
  playlist: Playlist;
  trackMap: Map<string, TrackMeta>;
  getTrackCoverUrl: (track: TrackMeta) => string | null;
  sizeClass?: string;
  roundedClass?: string;
}

/**
 * Generates an automatic 2x2 mosaic cover from up to 4 unique track covers in the playlist,
 * falling back to a single cover or the forged HexRiff hexagon emblem.
 */
export const PlaylistCover: React.FC<PlaylistCoverProps> = ({
  playlist,
  trackMap,
  getTrackCoverUrl,
  sizeClass = 'w-10 h-10',
  roundedClass = 'rounded-lg',
}) => {
  const uniqueCovers = useMemo(() => {
    const urls: string[] = [];
    const seen = new Set<string>();
    for (const id of playlist.trackIds) {
      const track = trackMap.get(id);
      if (!track) continue;
      const url = getTrackCoverUrl(track);
      if (url && !seen.has(url)) {
        seen.add(url);
        urls.push(url);
        if (urls.length >= 4) break;
      }
    }
    return urls;
  }, [playlist.trackIds, trackMap, getTrackCoverUrl]);

  if (uniqueCovers.length === 0) {
    return (
      <CoverArt
        src={null}
        alt={playlist.name}
        sizeClass={sizeClass}
        roundedClass={roundedClass}
      />
    );
  }

  if (uniqueCovers.length < 4) {
    return (
      <CoverArt
        src={uniqueCovers[0]}
        alt={playlist.name}
        sizeClass={sizeClass}
        roundedClass={roundedClass}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} overflow-hidden shrink-0 grid grid-cols-2 grid-rows-2 bg-[#141720] ring-1 ring-black/10 dark:ring-white/10`}
    >
      {uniqueCovers.slice(0, 4).map((url, idx) => (
        <img
          key={`${url}-${idx}`}
          src={url}
          alt={`${playlist.name} 封面 ${idx + 1}`}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ))}
    </div>
  );
};
