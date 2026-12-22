import {
  DEFAULT_SETTINGS,
  ExportHistoryEntry,
  StudioSettings,
  VoiceProject,
} from '../types/studio';

const DB_NAME = 'aryan_ai_voice_studio_v1';
const DB_VERSION = 1;

const STORE_PROJECTS = 'projects';
const STORE_AUDIO = 'audio';
const STORE_EXPORTS = 'exports';
const STORE_SETTINGS = 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_AUDIO)) {
        db.createObjectStore(STORE_AUDIO, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_EXPORTS)) {
        db.createObjectStore(STORE_EXPORTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveProject(project: VoiceProject): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_PROJECTS).put(project));
}

export async function getAllProjects(): Promise<VoiceProject[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_PROJECTS, 'readonly');
  const all = await reqToPromise<VoiceProject[]>(tx.objectStore(STORE_PROJECTS).getAll());
  return all.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function deleteProjectById(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_PROJECTS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_PROJECTS).delete(id));
}

export interface StoredAudioRecord {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  createdAt: string;
}

export async function saveAudioBlob(id: string, blob: Blob, name: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  const record: StoredAudioRecord = {
    id,
    name,
    mimeType: blob.type || 'audio/wav',
    blob,
    createdAt: new Date().toISOString(),
  };
  await reqToPromise(tx.objectStore(STORE_AUDIO).put(record));
}

export async function getAudioBlob(id: string): Promise<Blob | null> {
  const db = await openDB();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  const rec = await reqToPromise<StoredAudioRecord | undefined>(tx.objectStore(STORE_AUDIO).get(id));
  return rec?.blob ?? null;
}

export async function deleteAudioBlob(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_AUDIO, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_AUDIO).delete(id));
}

export async function getAllAudioMeta(): Promise<Array<{ id: string; name: string; size: number; mimeType: string }>> {
  const db = await openDB();
  const tx = db.transaction(STORE_AUDIO, 'readonly');
  const all = await reqToPromise<StoredAudioRecord[]>(tx.objectStore(STORE_AUDIO).getAll());
  return all.map((r) => ({ id: r.id, name: r.name, size: r.blob.size, mimeType: r.mimeType }));
}

export async function saveExportHistory(entry: ExportHistoryEntry): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXPORTS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_EXPORTS).put(entry));
}

export async function getAllExportHistory(): Promise<ExportHistoryEntry[]> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXPORTS, 'readonly');
  const all = await reqToPromise<ExportHistoryEntry[]>(tx.objectStore(STORE_EXPORTS).getAll());
  return all.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function deleteExportHistoryItem(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_EXPORTS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_EXPORTS).delete(id));
}

export async function saveSettings(settings: StudioSettings): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(STORE_SETTINGS, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_SETTINGS).put({ key: 'studio', value: settings }));
}

export async function loadSettings(): Promise<StudioSettings> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const row = await reqToPromise<{ key: string; value: StudioSettings } | undefined>(
      tx.objectStore(STORE_SETTINGS).get('studio')
    );
    return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    const est = await navigator.storage.estimate();
    return {
      usageBytes: est.usage ?? 0,
      quotaBytes: est.quota ?? 0,
    };
  }
  return { usageBytes: 0, quotaBytes: 0 };
}

export async function clearAllStudioData(): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([STORE_PROJECTS, STORE_AUDIO, STORE_EXPORTS], 'readwrite');
  tx.objectStore(STORE_PROJECTS).clear();
  tx.objectStore(STORE_AUDIO).clear();
  tx.objectStore(STORE_EXPORTS).clear();
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
