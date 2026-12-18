import {CustomEqSettings, LibraryIndex, PlayMode, SoundEffectId} from '../types/music';
import {DEFAULT_CUSTOM_EQ} from './audioEffects';
import {ColorThemeId, isValidColorTheme, readStoredColorTheme} from './colorThemes';

const DB_NAME = 'folio_local_music_db';
const DB_VERSION = 1;
const STORE_LIBRARY = 'library';
const STORE_HANDLES = 'handles';
const STORE_PREFS = 'prefs';

export interface UserPreferences {
  theme: 'dark' | 'light';
  colorTheme: ColorThemeId;
  playMode: PlayMode;
  volume: number;
  lastTrackId: string | null;
  lastTrackPosition: number;
  soundEffect: SoundEffectId;
  customEq: CustomEqSettings;
  showSpectrum: boolean;
  showBilingualLyrics: boolean;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_LIBRARY)) {
        db.createObjectStore(STORE_LIBRARY);
      }
      if (!db.objectStoreNames.contains(STORE_HANDLES)) {
        db.createObjectStore(STORE_HANDLES);
      }
      if (!db.objectStoreNames.contains(STORE_PREFS)) {
        db.createObjectStore(STORE_PREFS);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB open blocked'));
    };
  });

  return dbPromise;
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB read aborted'));
    });
  } catch {
    return null;
  }
}

async function idbSet<T>(storeName: string, key: string, value: T): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
    });
  } catch {
    // Graceful no-op in restricted private browsing modes
  }
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete aborted'));
    });
  } catch {
    // ignore
  }
}

export async function loadSavedLibrary(): Promise<LibraryIndex | null> {
  return idbGet<LibraryIndex>(STORE_LIBRARY, 'main');
}

export async function saveLibraryToLocal(library: LibraryIndex): Promise<void> {
  await idbSet(STORE_LIBRARY, 'main', library);
}

export async function clearSavedLibrary(): Promise<void> {
  await idbDelete(STORE_LIBRARY, 'main');
  await idbDelete(STORE_HANDLES, 'rootDirectory');
  await idbDelete(STORE_HANDLES, 'directoryHandlesMap');
}

export async function saveRootDirectoryHandle(
  handle: FileSystemDirectoryHandle | null
): Promise<void> {
  if (!handle) {
    await idbDelete(STORE_HANDLES, 'rootDirectory');
    return;
  }
  await idbSet(STORE_HANDLES, 'rootDirectory', handle);
}

export async function loadRootDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  return idbGet<FileSystemDirectoryHandle>(STORE_HANDLES, 'rootDirectory');
}

export async function saveDirectoryHandlesMap(
  handles: Record<string, FileSystemDirectoryHandle>
): Promise<void> {
  await idbSet(STORE_HANDLES, 'directoryHandlesMap', handles);
}

export async function loadDirectoryHandlesMap(): Promise<
  Record<string, FileSystemDirectoryHandle>
> {
  const map = await idbGet<Record<string, FileSystemDirectoryHandle>>(
    STORE_HANDLES,
    'directoryHandlesMap'
  );
  if (map && typeof map === 'object') return map;
  const legacy = await loadRootDirectoryHandle();
  if (legacy) return {[legacy.name]: legacy};
  return {};
}

const VALID_SOUND_EFFECTS = new Set<SoundEffectId>([
  'flat',
  'heavy-metal',
  'industrial-metal',
  'pop',
  'classical',
  'concert',
  'reverb-space',
  'bass-boost',
  'vocal',
  'electronic',
  'custom',
]);

export function sanitizePreferences(saved: Partial<UserPreferences> | null): UserPreferences {
  const effect =
    saved?.soundEffect && VALID_SOUND_EFFECTS.has(saved.soundEffect) ? saved.soundEffect : 'flat';
  const rawGains = saved?.customEq?.gains;
  const validGains: [number, number, number, number, number, number] =
    Array.isArray(rawGains) &&
    rawGains.length === 6 &&
    rawGains.every((n) => typeof n === 'number' && Number.isFinite(n))
      ? [
          Math.max(-12, Math.min(12, rawGains[0])),
          Math.max(-12, Math.min(12, rawGains[1])),
          Math.max(-12, Math.min(12, rawGains[2])),
          Math.max(-12, Math.min(12, rawGains[3])),
          Math.max(-12, Math.min(12, rawGains[4])),
          Math.max(-12, Math.min(12, rawGains[5])),
        ]
      : [...DEFAULT_CUSTOM_EQ.gains];
  const reverbWet =
    typeof saved?.customEq?.reverbWet === 'number' && Number.isFinite(saved.customEq.reverbWet)
      ? Math.max(0, Math.min(0.55, saved.customEq.reverbWet))
      : DEFAULT_CUSTOM_EQ.reverbWet;

  return {
    theme: saved?.theme === 'light' ? 'light' : 'dark',
    colorTheme: isValidColorTheme(saved?.colorTheme) ? saved.colorTheme : readStoredColorTheme(),
    playMode:
      saved?.playMode === 'shuffle' || saved?.playMode === 'repeat-one'
        ? saved.playMode
        : 'repeat-all',
    volume:
      typeof saved?.volume === 'number' && Number.isFinite(saved.volume)
        ? Math.min(1, Math.max(0, saved.volume))
        : 0.85,
    lastTrackId: typeof saved?.lastTrackId === 'string' ? saved.lastTrackId : null,
    lastTrackPosition:
      typeof saved?.lastTrackPosition === 'number' && Number.isFinite(saved.lastTrackPosition)
        ? Math.max(0, saved.lastTrackPosition)
        : 0,
    soundEffect: effect,
    customEq: {gains: validGains, reverbWet},
    showSpectrum: typeof saved?.showSpectrum === 'boolean' ? saved.showSpectrum : true,
    showBilingualLyrics:
      typeof saved?.showBilingualLyrics === 'boolean' ? saved.showBilingualLyrics : true,
  };
}

export async function loadPreferences(): Promise<UserPreferences> {
  const saved = await idbGet<Partial<UserPreferences>>(STORE_PREFS, 'user');
  return sanitizePreferences(saved);
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  await idbSet(STORE_PREFS, 'user', prefs);
}
