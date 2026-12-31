import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  BUNDLED_ICON_COUNT,
  BUNDLED_ICON_HASHES,
  getBundledIconUrl,
} from '../data/bundledIcons';
import { normalizeItemId } from '../data/recipes';

const DB_NAME = 'datum_icon_store_v1';
const STORE_NAME = 'icons';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('No se pudo abrir la base local de íconos.'));
  });
}

function keyFromFilename(filename: string): string {
  const base = filename.split('/').pop() ?? filename;
  const withoutExt = base.replace(/\.(png|webp)$/i, '');
  return normalizeItemId(withoutExt);
}

async function saveIconBlobsToDb(entries: Array<{ id: string; blob: Blob }>): Promise<void> {
  if (entries.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const entry of entries) {
      if (entry.id) {
        store.put(entry.blob, entry.id);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al guardar íconos en el navegador.'));
  });
  db.close();
}

async function loadAllIconsFromDb(): Promise<Array<{ id: string; blob: Blob }>> {
  const db = await openDb();
  const out = await new Promise<Array<{ id: string; blob: Blob }>>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const items: Array<{ id: string; blob: Blob }> = [];
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        if (typeof cursor.key === 'string' && cursor.value instanceof Blob) {
          items.push({ id: cursor.key, blob: cursor.value });
        }
        cursor.continue();
      } else {
        resolve(items);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Error al leer íconos locales.'));
  });
  db.close();
  return out;
}

async function clearIconsFromDb(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Error al limpiar íconos locales.'));
  });
  db.close();
}

interface IconRegistryContextValue {
  iconCount: number;
  hasIcon: (nameOrId: string) => boolean;
  getIconUrl: (itemId: string) => string | undefined;
  saveIcons: (files: Array<{ name: string; blob: Blob }>) => Promise<number>;
  clearIcons: () => Promise<void>;
}

const IconRegistryContext = createContext<IconRegistryContextValue>({
  iconCount: BUNDLED_ICON_COUNT,
  hasIcon: (nameOrId) => Boolean(getBundledIconUrl(keyFromFilename(nameOrId))),
  getIconUrl: (itemId) => getBundledIconUrl(normalizeItemId(itemId)),
  saveIcons: async () => 0,
  clearIcons: async () => {},
});

export function IconRegistryProvider({ children }: { children: ReactNode }) {
  const [urlMap, setUrlMap] = useState<Map<string, string>>(() => new Map());

  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    loadAllIconsFromDb()
      .then((records) => {
        if (!active || records.length === 0) return;
        const next = new Map<string, string>();
        for (const r of records) {
          const url = URL.createObjectURL(r.blob);
          createdUrls.push(url);
          next.set(r.id, url);
        }
        setUrlMap(next);
      })
      .catch(() => {
        // IndexedDB unavailable; bundled icons still work immediately.
      });

    return () => {
      active = false;
      for (const u of createdUrls) {
        URL.revokeObjectURL(u);
      }
    };
  }, []);

  const getIconUrl = useCallback(
    (itemId: string): string | undefined => {
      const id = normalizeItemId(itemId);
      if (urlMap.size > 0) {
        const direct = urlMap.get(id);
        if (direct) return direct;
        if (id.startsWith('waxed_')) {
          const unwaxed = urlMap.get(id.slice('waxed_'.length));
          if (unwaxed) return unwaxed;
        }
      }
      return getBundledIconUrl(id);
    },
    [urlMap]
  );

  const saveIcons = useCallback(async (files: Array<{ name: string; blob: Blob }>): Promise<number> => {
    const normalized: Array<{ id: string; blob: Blob }> = [];
    const seen = new Set<string>();

    for (const f of files) {
      const id = keyFromFilename(f.name);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      normalized.push({ id, blob: f.blob });
    }

    if (normalized.length === 0) return 0;

    try {
      await saveIconBlobsToDb(normalized);
    } catch {
      // Keep icons in memory for the current session even if IndexedDB fails.
    }

    setUrlMap((prev) => {
      const next = new Map(prev);
      for (const entry of normalized) {
        const existing = next.get(entry.id);
        if (existing) URL.revokeObjectURL(existing);
        next.set(entry.id, URL.createObjectURL(entry.blob));
      }
      return next;
    });

    return normalized.length;
  }, []);

  const clearIcons = useCallback(async () => {
    try {
      await clearIconsFromDb();
    } catch {
      // ignore
    }
    setUrlMap((prev) => {
      for (const u of prev.values()) {
        URL.revokeObjectURL(u);
      }
      return new Map();
    });
  }, []);

  const hasIcon = useCallback(
    (nameOrId: string): boolean => {
      const id = keyFromFilename(nameOrId);
      if (urlMap.has(id)) return true;
      return Boolean(getBundledIconUrl(id));
    },
    [urlMap]
  );

  const iconCount = useMemo(() => {
    let extraCustom = 0;
    for (const id of urlMap.keys()) {
      if (!Object.prototype.hasOwnProperty.call(BUNDLED_ICON_HASHES, id)) {
        extraCustom += 1;
      }
    }
    return BUNDLED_ICON_COUNT + extraCustom;
  }, [urlMap]);

  return (
    <IconRegistryContext.Provider
      value={{
        iconCount,
        hasIcon,
        getIconUrl,
        saveIcons,
        clearIcons,
      }}
    >
      {children}
    </IconRegistryContext.Provider>
  );
}

export function useBlockIcon(itemId: string): string | undefined {
  const { getIconUrl } = useContext(IconRegistryContext);
  return getIconUrl(itemId);
}

export function useIconRegistry(): IconRegistryContextValue {
  return useContext(IconRegistryContext);
}
