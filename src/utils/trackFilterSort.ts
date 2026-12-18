import {FolderNode, SortDirection, TrackMeta, TrackSortField} from '../types/music';

/**
 * Filters direct child folders by case-insensitive substring query.
 */
export function filterSubfolders(children: FolderNode[], searchQuery: string): FolderNode[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return children;
  return children.filter((c) => c.name.toLowerCase().includes(q));
}

/**
 * Filters tracks by query (matching title, artist, album, or fileName)
 * and sorts according to sortField & sortDir with natural numeric collation.
 */
export function filterAndSortTracks(
  directTracks: TrackMeta[],
  recursivePool: TrackMeta[] | null,
  searchQuery: string,
  sortField: TrackSortField,
  sortDir: SortDirection
): TrackMeta[] {
  const q = searchQuery.trim().toLowerCase();
  let list: TrackMeta[];

  if (!q) {
    list = directTracks;
  } else {
    const pool = recursivePool ?? directTracks;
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
  return [...list].sort((a, b) => {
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
}
