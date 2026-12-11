/**
 * Backup and restore, as one ZIP file.
 *
 * A screenshot library is only as good as the copy the visitor can pick up and
 * carry. This module turns IndexedDB into a portable archive and takes that
 * archive back in, without a server in the middle.
 *
 * Layout of the archive:
 *
 *   README.txt            plain-language note for whoever opens it later
 *   library.json          folders, screenshot metadata, reading list
 *   screenshots/<id>.png  the images themselves
 *
 * Images are stored as raw bytes, not base64, so the archive is roughly a third
 * smaller than the JSON alone would be, and every operating system can open the
 * folder and look at the pictures.
 */
import { makeZip, readZip, zipText } from "./zip.js";
import { readLibrary, readStories, restore } from "./siteLibrary.js";

const LIBRARY_FILE = "library.json";

function safeName(value) {
  return String(value || "screenshot").replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "screenshot";
}

/** Keep the image's own format, but never guess wrong about a PNG. */
function extensionOf(image, fileName) {
  const known = /\.(png|jpe?g|webp|gif)$/i.exec(fileName || "");
  if (known) return known[0].toLowerCase();
  const type = String(image?.type || "");
  if (type.includes("jpeg")) return ".jpg";
  if (type.includes("webp")) return ".webp";
  if (type.includes("gif")) return ".gif";
  return ".png";
}

function typeOfPath(path) {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  return "image/png";
}

function readme(counts) {
  return [
    "ChipSift screenshot library",
    "",
    `Exported ${new Date().toISOString()}`,
    `${counts.screenshots} screenshot${counts.screenshots === 1 ? "" : "s"} in ${counts.folders} folder${counts.folders === 1 ? "" : "s"}.`,
    "",
    "Keep this file somewhere safe. To put everything back, open ChipSift,",
    "click Saved, switch to Screenshots, and choose the gear icon > Restore.",
    "Restoring merges: anything already in the library is kept, and only missing",
    "items are added. Nothing is ever deleted by a restore.",
    "",
    "The images are in the screenshots folder if you want them without the site.",
  ].join("\r\n");
}

/**
 * Build the archive.
 *
 * @returns {Promise<{blob: Blob, counts: {folders: number, screenshots: number}}>}
 */
export async function buildBackupZip() {
  const [{ folders, shots }, stories] = await Promise.all([readLibrary(), Promise.resolve(readStories())]);

  const files = [];
  const records = [];

  for (const shot of shots) {
    const { image, ...meta } = shot;
    if (!image) {
      // A record without bytes can still be described, but there is nothing to
      // put in the archive. Keep its metadata so a future import can relink it.
      records.push({ ...meta, file: null });
      continue;
    }
    const file = `screenshots/${safeName(shot.id)}${extensionOf(image, shot.fileName)}`;
    files.push({ name: file, data: new Uint8Array(await image.arrayBuffer()) });
    records.push({ ...meta, file });
  }

  const counts = { folders: folders.filter((folder) => !folder.system).length, screenshots: records.length };
  const library = {
    format: "chipsift-backup",
    version: 2,
    exportedAt: new Date().toISOString(),
    folders: folders.filter((folder) => !folder.system).map(({ count, ...folder }) => folder),
    screenshots: records,
    stories,
  };

  files.unshift(
    { name: "README.txt", data: readme(counts) },
    { name: LIBRARY_FILE, data: JSON.stringify(library, null, 2) },
  );

  return { blob: makeZip(files), counts };
}

function normalisePath(value) {
  return String(value || "").replace(/\\/g, "/").replace(/^\.?\//, "");
}

function findEntry(entries, wanted) {
  const target = normalisePath(wanted).toLowerCase();
  for (const [name, bytes] of entries) {
    const path = normalisePath(name).toLowerCase();
    // A re-zipped archive often gains a top folder, so a suffix match is the
    // rule rather than an exact one.
    if (path === target || path.endsWith(`/${target}`)) return bytes;
  }
  return null;
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * Read an archive and merge it in.
 *
 * Supports both this format and an older snapshot that carried `dataUrl` inline,
 * and archives that Windows or macOS re-zipped (deflated entries, an extra top
 * directory, backslash separators).
 *
 * @returns {Promise<{foldersAdded: number, shotsAdded: number, storiesAdded: number, extension: boolean}>}
 */
export async function restoreFromZip(file) {
  if (!file) throw new Error("Choose a backup file first.");

  let entries;
  try {
    entries = await readZip(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error("That file could not be opened as a ZIP archive.");
  }

  let library = null;
  for (const [name, bytes] of entries) {
    if (normalisePath(name).toLowerCase().endsWith(LIBRARY_FILE)) {
      try {
        library = JSON.parse(zipText.decode(bytes));
      } catch {
        throw new Error("The backup's library.json is damaged.");
      }
      break;
    }
  }

  if (!library) {
    throw new Error("That ZIP is not a ChipSift backup - library.json is missing.");
  }
  if (library.format !== "chipsift-backup") {
    throw new Error("That ZIP was not made by ChipSift.");
  }

  const screenshots = [];
  for (const record of Array.isArray(library.screenshots) ? library.screenshots : []) {
    let dataUrl = typeof record.dataUrl === "string" ? record.dataUrl : "";
    if (!dataUrl && record.file) {
      const bytes = findEntry(entries, record.file);
      if (bytes) {
        dataUrl = await blobToDataUrl(new Blob([bytes], { type: typeOfPath(record.file) }));
      }
    }
    if (dataUrl) screenshots.push({ ...record, dataUrl });
  }

  const result = await restore({ ...library, format: "chipsift-backup", screenshots });
  return { ...result, total: screenshots.length };
}

export { LIBRARY_FILE };
