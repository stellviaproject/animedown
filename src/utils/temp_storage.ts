import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'temp_downloads_db';
const STORE_NAME = 'download_chunks';
const DB_VERSION = 1;

interface ChunkRecord {
  itemId: string;
  chunks: Uint8Array[];
}

let dbPromise: Promise<IDBPDatabase> | null = null;

const getDb = (): Promise<IDBPDatabase> => {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'itemId' });
        }
      },
    });
  }
  return dbPromise;
};

export const saveChunk = async (itemId: string, chunk: Uint8Array): Promise<void> => {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  const store = tx.objectStore(STORE_NAME);
  const record = await store.get(itemId);

  if (record) {
    record.chunks.push(chunk);
    await store.put(record);
  } else {
    await store.put({ itemId, chunks: [chunk] });
  }
  await tx.done;
};

export const getChunks = async (itemId: string): Promise<Uint8Array[]> => {
  const db = await getDb();
  const record = await db.get(STORE_NAME, itemId);
  return record ? record.chunks : [];
};

export const getStoredSize = async (itemId: string): Promise<number> => {
    const chunks = await getChunks(itemId);
    return chunks.reduce((acc, chunk) => acc + chunk.length, 0);
}

export const clearStoredChunks = async (itemId: string): Promise<void> => {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, 'readwrite');
  await tx.objectStore(STORE_NAME).delete(itemId);
  await tx.done;
};
