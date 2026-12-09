/**
 * The site's own copy of the screenshot library.
 *
 * Screenshots are captured by the ChipSift Clips extension, but they must not
 * live only there: uninstalling a browser or an extension would take every shot
 * with it. So the site keeps its own copy in IndexedDB, which is the only
 * browser store that can hold tens of megabytes of images without a 5MB ceiling.
 *
 * Folders are records here too, with one deliberate exception: the default
 * folder is virtual. It always exists, everything unfiled belongs to it, and it
 * cannot be renamed or deleted - so no image can ever be orphaned by a missing
 * folder record.
 *
 * Nothing in this module deletes on its own. Deleting a folder moves its shots
 * to the default one, and a restore only ever adds.
 */

const DB_NAME = "chipsift-library";
const DB_VERSION = 1;
const SHOTS = "shots";
const FOLDERS = "folders";

export const DEFAULT_FOLDER = { id: "default", name: "Screenshots", system: true };

/** Keys the reading list uses in localStorage, so a backup carries them too. */
export const STORY_KEYS = { bookmarks: "chipsift:bookmarks", folders: "chipsift:folders" };

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("This browser cannot keep screenshots."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SHOTS)) {
        const store = db.createObjectStore(SHOTS, { keyPath: "id" });
        store.createIndex("folderId", "folderId");
        store.createIndex("createdAt", "createdAt");
      }
      if (!db.objectStoreNames.contains(FOLDERS)) {
        db.createObjectStore(FOLDERS, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open the library."));
  });
  return dbPromise;
}

function run(storeName, mode, work) {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        let result;
        try {
          result = work(store);
        } catch (error) {
          reject(error);
          return;
        }
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error("The library could not be updated."));
        transaction.onabort = () => reject(transaction.error || new Error("The library update was cancelled."));
      }),
  );
}

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Newest first, and stable when two saves share a timestamp. */
function newestFirst(a, b) {
  return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
}

export async function readFolders() {
  const db = await openDb();
  const tx = db.transaction(FOLDERS, "readonly");
  const rows = await requestValue(tx.objectStore(FOLDERS).getAll());
  return (rows || []).map((folder) => ({ ...folder, system: false }));
}

export async function readShots() {
  const db = await openDb();
  const tx = db.transaction(SHOTS, "readonly");
  const rows = await requestValue(tx.objectStore(SHOTS).getAll());
  return (rows || []).sort(newestFirst);
}

/** Folders with counts, default first - the shape the folder view renders. */
export async function readLibrary() {
  const [folders, shots] = await Promise.all([readFolders(), readShots()]);
  const known = new Set(folders.map((folder) => folder.id));
  const resolved = shots.map((shot) => ({
    ...shot,
    folderId: known.has(shot.folderId) ? shot.folderId : DEFAULT_FOLDER.id,
  }));

  const counts = new Map();
  for (const shot of resolved) counts.set(shot.folderId, (counts.get(shot.folderId) || 0) + 1);

  return {
    folders: [{ ...DEFAULT_FOLDER, count: counts.get(DEFAULT_FOLDER.id) || 0 }, ...folders]
      .map((folder) => ({ ...folder, count: counts.get(folder.id) || 0 })),
    shots: resolved,
  };
}

export async function putFolder(folder) {
  await run(FOLDERS, "readwrite", (store) => store.put(folder));
  return folder;
}

export async function createFolder(name) {
  const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!clean) throw new Error("Give the folder a name.");
  return putFolder({
    id: `fd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: clean,
    createdAt: new Date().toISOString(),
  });
}

export async function renameFolder(id, name) {
  if (id === DEFAULT_FOLDER.id) throw new Error("The default folder keeps its name.");
  const clean = String(name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (!clean) throw new Error("Give the folder a name.");
  const folder = (await readFolders()).find((entry) => entry.id === id);
  if (!folder) throw new Error("That folder no longer exists.");
  return putFolder({ ...folder, name: clean });
}

/** Remove a folder, keeping its screenshots in the default one. */
export async function deleteFolder(id) {
  if (id === DEFAULT_FOLDER.id) throw new Error("The default folder cannot be deleted.");
  const shots = await readShots();
  const inside = shots.filter((shot) => shot.folderId === id);

  await run(SHOTS, "readwrite", (store) => {
    for (const shot of inside) store.put({ ...shot, folderId: DEFAULT_FOLDER.id });
  });
  await run(FOLDERS, "readwrite", (store) => store.delete(id));
  return { moved: inside.length };
}

export async function moveShot(id, folderId) {
  const known = new Set((await readFolders()).map((folder) => folder.id));
  const target = folderId === DEFAULT_FOLDER.id || !known.has(folderId) ? DEFAULT_FOLDER.id : folderId;

  const db = await openDb();
  const tx = db.transaction(SHOTS, "readwrite");
  const store = tx.objectStore(SHOTS);
  const shot = await requestValue(store.get(id));
  if (!shot) throw new Error("That screenshot is no longer saved.");
  store.put({ ...shot, folderId: target });
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return { ...shot, folderId: target };
}

export async function deleteShot(id) {
  await run(SHOTS, "readwrite", (store) => store.delete(id));
}

/**
 * Save the result of an edit.
 *
 * `previous` is kept by the caller for the toast's Undo; the record itself only
 * needs the new bytes and the date it changed, so the folder and the id - and
 * therefore the shot's place in the library - stay put.
 */
export async function replaceImage(id, blob, size = {}) {
  const db = await openDb();
  const tx = db.transaction(SHOTS, "readwrite");
  const store = tx.objectStore(SHOTS);
  const shot = await requestValue(store.get(id));
  if (!shot) throw new Error("That screenshot is no longer saved.");

  const next = {
    ...shot,
    image: blob,
    width: size.width || shot.width || 0,
    height: size.height || shot.height || 0,
    editedAt: new Date().toISOString(),
  };
  store.put(next);
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  return next;
}

/** Put a record back exactly as it was - used by Undo, not by editing. */
export async function restoreShot(record) {
  await run(SHOTS, "readwrite", (store) => store.put(record));
  return record;
}

/**
 * Copy screenshots from the extension into the library.
 *
 * Runs on every visit to the page and adds only ids it has not seen. The
 * extension's copy is never touched, so a shot can be in both places, and a
 * later edit here cannot confuse the extension's own list.
 */
export async function importShots(list, incomingFolders = []) {
  if ((!Array.isArray(list) || !list.length) && !incomingFolders.length) {
    return { added: 0, skipped: 0, foldersAdded: 0 };
  }

  // Folders first: a screenshot that was filed under a folder in the extension
  // should land in the same-named folder here, not in the default one. The
  // extension's ids are stable, so they are reused as-is.
  const folders = new Map((await readFolders()).map((folder) => [folder.id, folder]));
  let foldersAdded = 0;
  for (const folder of incomingFolders) {
    if (!folder?.id || folder.system || folder.id === DEFAULT_FOLDER.id || folders.has(folder.id)) continue;
    const record = {
      id: String(folder.id),
      name: String(folder.name || "Folder").slice(0, 40),
      createdAt: new Date().toISOString(),
    };
    await putFolder(record);
    folders.set(record.id, record);
    foldersAdded += 1;
  }

  if (!Array.isArray(list) || !list.length) return { added: 0, skipped: 0, foldersAdded };

  const existing = new Set((await readShots()).map((shot) => shot.id));
  const fresh = [];

  for (const shot of list) {
    if (!shot?.id || existing.has(shot.id) || !shot.dataUrl) continue;
    let image;
    try {
      image = await (await fetch(shot.dataUrl)).blob();
    } catch {
      continue;
    }
    fresh.push({
      id: shot.id,
      title: shot.title || shot.label || "Screenshot",
      url: shot.url || "",
      label: shot.label || "",
      fileName: /^chipsift-/.test(shot.label || "") ? shot.label : shot.fileName || `chipsift-${shot.id}.png`,
      createdAt: shot.createdAt || new Date().toISOString(),
      editedAt: shot.editedAt || null,
      folderId: folders.has(shot.folderId) ? shot.folderId : DEFAULT_FOLDER.id,
      width: shot.width || 0,
      height: shot.height || 0,
      image,
    });
  }

  if (fresh.length) {
    await run(SHOTS, "readwrite", (store) => {
      for (const shot of fresh) store.put(shot);
    });
  }

  return { added: fresh.length, skipped: list.length - fresh.length, foldersAdded };
}

/* --------------------------------- backup --------------------------------- */

export function dataUrlToBlob(dataUrl) {
  const [meta, payload] = String(dataUrl || "").split(",");
  if (!payload) throw new Error("That image is empty.");
  const type = /data:([^;]+)/.exec(meta)?.[1] || "image/png";
  const binary = atob(payload);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** The reading list, exactly as the Saved panel keeps it in localStorage. */
export function readStories() {
  const out = {};
  try {
    for (const [name, key] of Object.entries(STORY_KEYS)) {
      const raw = localStorage.getItem(key);
      out[name] = raw ? JSON.parse(raw) : null;
    }
  } catch {
    /* a broken value is skipped, not fatal */
  }
  return out;
}

/**
 * Merge a snapshot back in.
 *
 * Merge, never replace: an id already here keeps its local copy, because the
 * image on this device may be the edited one and a restore is not a way to lose
 * work. New folders and new screenshots are added; nothing is removed.
 */
export async function restore(snapshotValue) {
  if (!snapshotValue || snapshotValue.format !== "chipsift-backup") {
    throw new Error("That file is not a ChipSift backup.");
  }

  const existingFolders = new Set((await readFolders()).map((folder) => folder.id));
  const incomingFolders = Array.isArray(snapshotValue.folders) ? snapshotValue.folders : [];
  let foldersAdded = 0;

  for (const folder of incomingFolders) {
    if (!folder?.id || existingFolders.has(folder.id) || folder.id === DEFAULT_FOLDER.id) continue;
    await putFolder({
      id: String(folder.id),
      name: String(folder.name || "Folder").slice(0, 40),
      createdAt: folder.createdAt || new Date().toISOString(),
    });
    existingFolders.add(folder.id);
    foldersAdded += 1;
  }

  const existingShots = new Set((await readShots()).map((shot) => shot.id));
  const incomingShots = Array.isArray(snapshotValue.screenshots) ? snapshotValue.screenshots : [];
  let shotsAdded = 0;

  for (const shot of incomingShots) {
    if (!shot?.id || existingShots.has(shot.id) || !shot.dataUrl) continue;
    let image;
    try {
      image = dataUrlToBlob(shot.dataUrl);
    } catch {
      continue;
    }
    await restoreShot({
      id: String(shot.id),
      title: shot.title || "Screenshot",
      url: shot.url || "",
      label: shot.label || "",
      fileName: shot.fileName || `chipsift-${shot.id}.png`,
      createdAt: shot.createdAt || new Date().toISOString(),
      editedAt: shot.editedAt || null,
      folderId: existingFolders.has(shot.folderId) ? shot.folderId : DEFAULT_FOLDER.id,
      width: shot.width || 0,
      height: shot.height || 0,
      image,
    });
    existingShots.add(shot.id);
    shotsAdded += 1;
  }

  // The reading list is merged the same way: anything already saved wins.
  let storiesAdded = 0;
  try {
    const incoming = snapshotValue.stories || {};
    for (const [name, key] of Object.entries(STORY_KEYS)) {
      const value = incoming[name];
      if (!value || typeof value !== "object") continue;

      const current = (() => {
        try {
          return JSON.parse(localStorage.getItem(key) || "null") || {};
        } catch {
          return {};
        }
      })();

      if (name === "bookmarks") {
        const merged = { ...value, ...current };
        storiesAdded += Math.max(0, Object.keys(merged).length - Object.keys(current).length);
        localStorage.setItem(key, JSON.stringify(merged));
      } else {
        const folders = [...(current.folders || [])];
        const seen = new Set(folders.map((folder) => folder.id));
        for (const folder of value.folders || []) {
          if (folder?.id && !seen.has(folder.id)) {
            folders.push(folder);
            seen.add(folder.id);
          }
        }
        localStorage.setItem(
          key,
          JSON.stringify({
            folders,
            assignments: { ...(value.assignments || {}), ...(current.assignments || {}) },
          }),
        );
      }
    }
  } catch {
    /* storage may be full or disabled; the screenshots still restored */
  }

  return { foldersAdded, shotsAdded, storiesAdded };
}

/** Wipe everything the site stores. Only ever called after a confirmation. */
export async function clearLibrary() {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([SHOTS, FOLDERS], "readwrite");
    tx.objectStore(SHOTS).clear();
    tx.objectStore(FOLDERS).clear();
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}
