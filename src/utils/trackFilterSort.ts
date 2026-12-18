import {FolderNode, SortDirection, TrackMeta, TrackSortField} from '../types/music';

/**
 * Splits a user query into normalized lowercase terms.
 */
export function tokenizeSearchQuery(searchQuery: string): {q: string; terms: string[]} {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return {q: '', terms: []};
  return {q, terms: q.split(/\s+/).filter(Boolean)};
}

/**
 * Scores how well a track matches the search query across visible metadata ONLY
 * (title, artist, album). Intentionally excludes raw fileName (e.g. "18 - song.flac",
 * ".mp3") and folderPath so track numbers, extensions, and parent directory names
 * never pollute track results.
 *
 * Returns 0 when the track does not match all query terms.
 */
export function scoreTrackMatch(track: TrackMeta, q: string, terms: string[]): number {
  if (!q || terms.length === 0) return 0;

  const title = track.title.toLowerCase();
  const artist = track.artist.toLowerCase();
  const album = track.album.toLowerCase();

  let score = 0;
  for (const term of terms) {
    const inTitle = title.includes(term);
    const inArtist = artist.includes(term);
    const inAlbum = album.includes(term);
    if (!inTitle && !inArtist && !inAlbum) {
      return 0;
    }
    if (inTitle) {
      score += 120;
      if (title.startsWith(term)) score += 40;
    } else if (inArtist) {
      score += 70;
      if (artist === term) score += 30;
    } else {
      score += 35;
    }
  }

  if (title === q) {
    score += 1000;
  } else if (title.startsWith(q)) {
    score += 500;
  } else if (title.includes(q)) {
    score += 250;
  } else if (artist === q) {
    score += 400;
  } else if (artist.startsWith(q)) {
    score += 180;
  } else if (album === q) {
    score += 120;
  }

  return score;
}

/**
 * Scores folder relevance for global search.
 * Single-term queries match folder.name directly so a matching parent folder (e.g. "2018精选")
 * does not flood results with every unrelated child folder ("2018精选/CD1").
 * Multi-term queries allow matching across folder.path while requiring at least one term in folder.name.
 */
export function scoreFolderMatch(folder: FolderNode, q: string, terms: string[]): number {
  if (!q || terms.length === 0) return 0;

  const name = folder.name.toLowerCase();
  const path = folder.path.toLowerCase();

  if (terms.length === 1) {
    if (!name.includes(q)) return 0;
    if (name === q) return 1000;
    if (name.startsWith(q)) return 500;
    return 200;
  }

  if (!terms.every((t) => path.includes(t))) return 0;
  const nameHits = terms.filter((t) => name.includes(t)).length;
  if (nameHits === 0) return 0;
  return 100 + nameHits * 120 + (name.startsWith(terms[terms.length - 1]) ? 40 : 0);
}

/**
 * Filters direct child folders by case-insensitive multi-term query.
 */
export function filterSubfolders(children: FolderNode[], searchQuery: string): FolderNode[] {
  const {q, terms} = tokenizeSearchQuery(searchQuery);
  if (!q) return children;
  return children.filter((c) => {
    const name = c.name.toLowerCase();
    return terms.every((t) => name.includes(t));
  });
}

/**
 * Searches folders & tracks for GlobalSearchModal with full relevance ranking
 * before truncating to display limits.
 */
export function searchGlobalLibrary(
  tracks: TrackMeta[],
  allFolders: FolderNode[],
  searchQuery: string,
  maxTracks = 60,
  maxFolders = 8
): {
  matchedFolders: FolderNode[];
  matchedTracks: TrackMeta[];
  totalTrackMatches: number;
} {
  const {q, terms} = tokenizeSearchQuery(searchQuery);
  if (!q) {
    return {
      matchedFolders: allFolders.slice(0, 5),
      matchedTracks: tracks.slice(0, 12),
      totalTrackMatches: tracks.length,
    };
  }

  const scoredFolders: Array<{folder: FolderNode; score: number}> = [];
  for (let i = 0; i < allFolders.length; i++) {
    const f = allFolders[i];
    const score = scoreFolderMatch(f, q, terms);
    if (score > 0) scoredFolders.push({folder: f, score});
  }
  scoredFolders.sort((a, b) => b.score - a.score);

  const scoredTracks: Array<{track: TrackMeta; score: number}> = [];
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i];
    const score = scoreTrackMatch(t, q, terms);
    if (score > 0) scoredTracks.push({track: t, score});
  }
  scoredTracks.sort((a, b) => b.score - a.score);

  return {
    matchedFolders: scoredFolders.slice(0, maxFolders).map((x) => x.folder),
    matchedTracks: scoredTracks.slice(0, maxTracks).map((x) => x.track),
    totalTrackMatches: scoredTracks.length,
  };
}

/**
 * Filters tracks by query (matching visible title, artist, or album — never raw fileName)
 * and sorts by relevance (when searching with default sort) or the selected sort field.
 */
export function filterAndSortTracks(
  directTracks: TrackMeta[],
  recursivePool: TrackMeta[] | null,
  searchQuery: string,
  sortField: TrackSortField,
  sortDir: SortDirection
): TrackMeta[] {
  const {q, terms} = tokenizeSearchQuery(searchQuery);
  let list: TrackMeta[];

  if (!q) {
    list = directTracks;
  } else {
    const pool = recursivePool ?? directTracks;
    const scored: Array<{track: TrackMeta; score: number}> = [];
    for (let i = 0; i < pool.length; i++) {
      const t = pool[i];
      const score = scoreTrackMatch(t, q, terms);
      if (score > 0) scored.push({track: t, score});
    }
    if (sortField === 'default') {
      scored.sort((a, b) => b.score - a.score);
      const ordered = scored.map((x) => x.track);
      return sortDir === 'asc' ? ordered : ordered.reverse();
    }
    list = scored.map((x) => x.track);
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
