import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'temp_downloads_db';
const CHUNKS_STORE_NAME = 'download_chunks';
const META_STORE_NAME = 'download_meta';
const DB_VERSION = 5; // << Forzar actualización de esquema

interface MetaRecord {
  itemId: string;
  totalSize: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

const getDb = (): Promise<IDBPDatabase> => {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Lógica de actualización robusta: eliminar almacenes antiguos para asegurar un esquema limpio.
        if (db.objectStoreNames.contains(CHUNKS_STORE_NAME)) {
          db.deleteObjectStore(CHUNKS_STORE_NAME);
        }
        db.createObjectStore(CHUNKS_STORE_NAME, { keyPath: ['itemId', 'chunkIndex'] });

        if (db.objectStoreNames.contains(META_STORE_NAME)) {
          db.deleteObjectStore(META_STORE_NAME);
        }
        db.createObjectStore(META_STORE_NAME, { keyPath: 'itemId' });
      },
    });
  }
  return dbPromise;
};

export const saveChunk = async (itemId: string, chunkIndex: number, chunk: Uint8Array): Promise<void> => {
  try {
    const db = await getDb();
    const tx = db.transaction([CHUNKS_STORE_NAME, META_STORE_NAME], 'readwrite');
    const chunksStore = tx.objectStore(CHUNKS_STORE_NAME);
    const metaStore = tx.objectStore(META_STORE_NAME);

    const metaRecord = await metaStore.get(itemId) as MetaRecord | undefined;
    const currentSize = metaRecord?.totalSize || 0;

    await chunksStore.put({ itemId, chunkIndex, data: chunk });
    await metaStore.put({ itemId, totalSize: currentSize + chunk.length });

    await tx.done;
  } catch (error) {
    console.error('Error al guardar el fragmento en IndexedDB:', { itemId, chunkIndex, error });
    // Relanzar el error para que el proceso de descarga sepa que algo falló.
    throw error;
  }
};

export const getChunks = async (itemId: string): Promise<Uint8Array[]> => {
  const db = await getDb();
  const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
  const allRecords = await db.getAll(CHUNKS_STORE_NAME, range);
  return allRecords.map(record => record.data);
};

export const getLastChunkIndex = async (itemId: string): Promise<number> => {
    const db = await getDb();
    const tx = db.transaction(CHUNKS_STORE_NAME, 'readonly');
    const store = tx.objectStore(CHUNKS_STORE_NAME);
    const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
    const cursor = await store.openCursor(range, 'prev');
    return cursor ? cursor.value.chunkIndex : -1;
}

export const getStoredSize = async (itemId: string): Promise<number> => {
  const db = await getDb();
  const metaRecord = await db.get(META_STORE_NAME, itemId) as MetaRecord | undefined;
  return metaRecord?.totalSize || 0;
}

export const clearStoredChunks = async (itemId: string): Promise<void> => {
  const db = await getDb();
  const tx = db.transaction([CHUNKS_STORE_NAME, META_STORE_NAME], 'readwrite');
  const chunksStore = tx.objectStore(CHUNKS_STORE_NAME);
  const metaStore = tx.objectStore(META_STORE_NAME);

  const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
  await chunksStore.delete(range);
  await metaStore.delete(itemId);

  await tx.done;
};

/*

import { openDB, IDBPDatabase } from 'idb';

const DB_NAME = 'temp_downloads_db';
const CHUNKS_STORE_NAME = 'download_chunks';
const META_STORE_NAME = 'download_meta';
const DB_VERSION = 4; // << Forzar actualización de esquema

interface MetaRecord {
  itemId: string;
  totalSize: number;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

const getDb = (): Promise<IDBPDatabase> => {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Lógica de actualización robusta: eliminar almacenes antiguos para asegurar un esquema limpio.
        if (db.objectStoreNames.contains(CHUNKS_STORE_NAME)) {
          db.deleteObjectStore(CHUNKS_STORE_NAME);
        }
        db.createObjectStore(CHUNKS_STORE_NAME, { keyPath: ['itemId', 'chunkIndex'] });

        if (db.objectStoreNames.contains(META_STORE_NAME)) {
          db.deleteObjectStore(META_STORE_NAME);
        }
        db.createObjectStore(META_STORE_NAME, { keyPath: 'itemId' });
      },
    });
  }
  return dbPromise;
};

export const saveChunk = async (itemId: string, chunkIndex: number, chunk: Uint8Array): Promise<void> => {
  try {
    const db = await getDb();
    const tx = db.transaction([CHUNKS_STORE_NAME, META_STORE_NAME], 'readwrite');
    const chunksStore = tx.objectStore(CHUNKS_STORE_NAME);
    const metaStore = tx.objectStore(META_STORE_NAME);

    const metaRecord = await metaStore.get(itemId) as MetaRecord | undefined;
    const currentSize = metaRecord?.totalSize || 0;

    await chunksStore.put({ itemId, chunkIndex, data: chunk });
    await metaStore.put({ itemId, totalSize: currentSize + chunk.length });

    await tx.done;
  } catch (error) {
    console.error('Error al guardar el fragmento en IndexedDB:', { itemId, chunkIndex, error });
    // Relanzar el error para que el proceso de descarga sepa que algo falló.
    throw error;
  }
};

export const saveChunks = async (itemId: string, startingChunkIndex: number, chunks: Uint8Array[]): Promise<void> => {
  if (chunks.length === 0) {
    return;
  }
  try {
    const db = await getDb();
    const tx = db.transaction([CHUNKS_STORE_NAME, META_STORE_NAME], 'readwrite');
    const chunksStore = tx.objectStore(CHUNKS_STORE_NAME);
    const metaStore = tx.objectStore(META_STORE_NAME);

    const metaRecord = await metaStore.get(itemId) as MetaRecord | undefined;
    const currentSize = metaRecord?.totalSize || 0;
    let newSize = currentSize;

    // Itera y guarda cada fragmento del búfer
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const chunkIndex = startingChunkIndex + i;
      await chunksStore.put({ itemId, chunkIndex, data: chunk });
      newSize += chunk.length;
    }

    // Actualiza los metadatos una sola vez con el tamaño final
    await metaStore.put({ itemId, totalSize: newSize });

    await tx.done;
  } catch (error) {
    console.error('Error al guardar el lote de fragmentos en IndexedDB:', { itemId, startingChunkIndex, error });
    throw error;
  }
};

export const getChunks = async (itemId: string): Promise<Uint8Array[]> => {
  const db = await getDb();
  const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
  const allRecords = await db.getAll(CHUNKS_STORE_NAME, range);
  return allRecords.map(record => record.data);
};

export const getLastChunkIndex = async (itemId: string): Promise<number> => {
    const db = await getDb();
    const tx = db.transaction(CHUNKS_STORE_NAME, 'readonly');
    const store = tx.objectStore(CHUNKS_STORE_NAME);
    const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
    const cursor = await store.openCursor(range, 'prev');
    return cursor ? cursor.value.chunkIndex : -1;
}

export const getStoredSize = async (itemId: string): Promise<number> => {
  const db = await getDb();
  const metaRecord = await db.get(META_STORE_NAME, itemId) as MetaRecord | undefined;
  return metaRecord?.totalSize || 0;
}

export const clearStoredChunks = async (itemId: string): Promise<void> => {
  const db = await getDb();
  const tx = db.transaction([CHUNKS_STORE_NAME, META_STORE_NAME], 'readwrite');
  const chunksStore = tx.objectStore(CHUNKS_STORE_NAME);
  const metaStore = tx.objectStore(META_STORE_NAME);

  const range = IDBKeyRange.bound([itemId, 0], [itemId, Infinity]);
  await chunksStore.delete(range);
  await metaStore.delete(itemId);

  await tx.done;
};

*/