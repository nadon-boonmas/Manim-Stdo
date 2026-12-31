const DB_NAME = "manim_studio_video_cache";
const DB_VERSION = 1;
const STORE_NAME = "videos";
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

interface StoredVideoRecord {
  key: string; // `${userSub}:${jobId}`
  userSub: string;
  jobId: string;
  blob: Blob;
  createdAt: number;
  expiresAt: number;
}

function makeKey(userSub: string, jobId: string): string {
  return `${userSub}:${jobId}`;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "key" });
        store.createIndex("userSub", "userSub", { unique: false });
        store.createIndex("expiresAt", "expiresAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function saveVideoBlob(
  userSub: string,
  jobId: string,
  blob: Blob
): Promise<void> {
  if (!userSub || !jobId) return;
  try {
    const db = await openDatabase();
    const now = Date.now();
    const record: StoredVideoRecord = {
      key: makeKey(userSub, jobId),
      userSub,
      jobId,
      blob,
      createdAt: now,
      expiresAt: now + THREE_DAYS_MS,
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota or availability errors
  }
}

export async function getVideoBlob(
  userSub: string,
  jobId: string
): Promise<Blob | null> {
  if (!userSub || !jobId) return null;
  try {
    const db = await openDatabase();
    const record = await new Promise<StoredVideoRecord | undefined>(
      (resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(makeKey(userSub, jobId));
        req.onsuccess = () =>
          resolve(req.result as StoredVideoRecord | undefined);
        req.onerror = () => reject(req.error);
      }
    );
    if (!record) {
      db.close();
      return null;
    }
    if (Date.now() > record.expiresAt) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(record.key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      db.close();
      return null;
    }
    db.close();
    return record.blob;
  } catch {
    return null;
  }
}

export async function deleteVideoBlob(
  userSub: string,
  jobId: string
): Promise<void> {
  if (!userSub || !jobId) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(makeKey(userSub, jobId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore errors
  }
}

export async function clearUserVideos(userSub: string): Promise<void> {
  if (!userSub) return;
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("userSub");
      const req = index.openCursor(IDBKeyRange.only(userSub));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore errors
  }
}

export async function pruneExpiredVideos(): Promise<void> {
  try {
    const db = await openDatabase();
    const now = Date.now();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("expiresAt");
      const req = index.openCursor(IDBKeyRange.upperBound(now));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore errors
  }
}
