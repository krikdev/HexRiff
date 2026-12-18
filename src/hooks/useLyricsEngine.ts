import {MutableRefObject, useCallback, useEffect, useState} from 'react';
import {LibraryIndex, ParsedLyrics, TrackMeta} from '../types/music';
import {decodeLyricBuffer, parseLrc} from '../utils/lrcParser';
import {readLocalLyricBytes} from '../utils/tauriBridge';
import {ToastMessage} from './useToast';

interface UseLyricsEngineParams {
  library: LibraryIndex | null;
  currentTrack: TrackMeta | null;
  currentTrackId: string | null;
  audioSourceVersion: number;
  runtimeLyricRef: MutableRefObject<Map<string, File | FileSystemFileHandle | string>>;
  commitLibrary: (next: LibraryIndex) => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
}

export function useLyricsEngine({
  library,
  currentTrack,
  currentTrackId,
  audioSourceVersion,
  runtimeLyricRef,
  commitLibrary,
  showToast,
}: UseLyricsEngineParams) {
  const [parsedLyrics, setParsedLyrics] = useState<ParsedLyrics | null>(null);

  // Load lyrics whenever current track or audio sources change
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!currentTrack) {
        setParsedLyrics(null);
        return;
      }

      // 1. Check same-folder matched .lrc file first
      if (currentTrack.lyricPath || currentTrack.nativeLyricPath) {
        const lrcHandleOrFile =
          (currentTrack.lyricPath
            ? runtimeLyricRef.current.get(currentTrack.lyricPath) ??
              runtimeLyricRef.current.get(
                `__name__:${currentTrack.lyricPath.split('/').pop()?.toLowerCase() ?? ''}`
              )
            : undefined) ?? currentTrack.nativeLyricPath;
        if (lrcHandleOrFile) {
          try {
            let buf: ArrayBuffer;
            let lrcName = currentTrack.lyricPath?.split('/').pop() || '歌词.lrc';
            if (typeof lrcHandleOrFile === 'string') {
              const bytes = await readLocalLyricBytes(lrcHandleOrFile);
              if (!bytes) throw new Error('Unable to read native lyric');
              buf = bytes.buffer.slice(
                bytes.byteOffset,
                bytes.byteOffset + bytes.byteLength
              ) as ArrayBuffer;
              lrcName = lrcHandleOrFile.split('/').pop() || lrcName;
            } else {
              const file =
                lrcHandleOrFile instanceof File
                  ? lrcHandleOrFile
                  : await lrcHandleOrFile.getFile();
              buf = await file.arrayBuffer();
              lrcName = file.name;
            }
            const text = decodeLyricBuffer(buf);
            if (!cancelled) {
              setParsedLyrics(parseLrc(text, `同名歌词 · ${lrcName}`));
              return;
            }
          } catch {
            // Fall through to inline lyrics
          }
        }
      }

      // 2. Fallback to embedded or manually attached lyrics stored in metadata
      if (currentTrack.inlineLyrics) {
        if (!cancelled) {
          setParsedLyrics(parseLrc(currentTrack.inlineLyrics, '内嵌 / 已关联歌词'));
          return;
        }
      }

      if (!cancelled) {
        setParsedLyrics(null);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentTrack, audioSourceVersion, runtimeLyricRef]);

  // Manually attach an .lrc file to any track
  const attachLyricFile = useCallback(
    async (trackId: string, file: File) => {
      if (!library) return;
      try {
        const buf = await file.arrayBuffer();
        const text = decodeLyricBuffer(buf);
        const nextTracks = library.tracks.map((t) =>
          t.id === trackId ? {...t, inlineLyrics: text} : t
        );
        commitLibrary({
          ...library,
          updatedAt: new Date().toISOString(),
          tracks: nextTracks,
        });
        if (currentTrackId === trackId) {
          setParsedLyrics(parseLrc(text, `手动关联 · ${file.name}`));
        }
        showToast(`已为当前曲目关联歌词：${file.name}`, 'success');
      } catch {
        showToast('读取歌词文件失败', 'warning');
      }
    },
    [library, commitLibrary, currentTrackId, showToast]
  );

  // Per-track lyric timing offset adjustment (±0.2s or reset)
  const adjustTrackLyricOffset = useCallback(
    (trackId: string, deltaOrReset: number | 'reset') => {
      if (!library) return;
      const target = library.tracks.find((t) => t.id === trackId);
      if (!target) return;
      const current = target.lyricOffsetSec ?? 0;
      const nextOffset =
        deltaOrReset === 'reset'
          ? 0
          : Math.max(-15, Math.min(15, Math.round((current + deltaOrReset) * 10) / 10));

      commitLibrary({
        ...library,
        updatedAt: new Date().toISOString(),
        tracks: library.tracks.map((t) =>
          t.id === trackId
            ? {...t, lyricOffsetSec: nextOffset === 0 ? undefined : nextOffset}
            : t
        ),
      });
    },
    [library, commitLibrary]
  );

  return {
    parsedLyrics,
    setParsedLyrics,
    attachLyricFile,
    adjustTrackLyricOffset,
  };
}
