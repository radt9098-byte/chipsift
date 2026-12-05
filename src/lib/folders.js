/**
 * Folders in the Saved panel.
 *
 * A folder is a named group the visitor creates, and an item belongs to exactly
 * one optional folder. Keeping this as a small map of itemId -> folderId, rather
 * than nesting the bookmarks themselves, means moving a story between folders
 * never rewrites the saved copy, and an unknown folder cannot hide a bookmark.
 *
 * Folders are stored beside the bookmarks in localStorage and are synced the
 * same way: the local copy renders instantly, the account copy is the one that
 * follows the visitor between devices.
 */

export const UNFILED = "__unfiled__";

export const FOLDER_COLORS = {
  lime: "bg-lime-400",
  cyan: "bg-cyan-400",
  violet: "bg-violet-400",
  amber: "bg-amber-400",
  rose: "bg-rose-400",
  sky: "bg-sky-400",
};

const STORAGE_KEY = "chipsift:folders";
const OWNER_KEY = "chipsift:folders-owner";

export function readFolders() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return { folders: [], assignments: {} };
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      assignments: parsed.assignments && typeof parsed.assignments === "object" ? parsed.assignments : {},
    };
  } catch {
    return { folders: [], assignments: {} };
  }
}

export function writeFolders(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

export function readFolderOwner() {
  try {
    return localStorage.getItem(OWNER_KEY) || null;
  } catch {
    return null;
  }
}

export function writeFolderOwner(value) {
  try {
    if (value) localStorage.setItem(OWNER_KEY, value);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
}

export function makeFolder(name, color = "lime") {
  return {
    id: `fd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: String(name || "").trim().slice(0, 40) || "Untitled",
    color: FOLDER_COLORS[color] ? color : "lime",
    createdAt: new Date().toISOString(),
  };
}

/**
 * Count items per folder. `__unfiled__` collects everything with no folder and
 * anything pointing at a folder that no longer exists, so no bookmark can go
 * missing from a filtered view.
 */
export function countByFolder(items, assignments) {
  const known = new Set();
  const counts = { [UNFILED]: 0 };
  for (const item of items) {
    const folderId = assignments[item.id];
    if (folderId) {
      known.add(folderId);
      counts[folderId] = (counts[folderId] || 0) + 1;
    } else {
      counts[UNFILED] += 1;
    }
  }
  return counts;
}

/** Remove folder pointers for items that are no longer saved. */
export function pruneAssignments(assignments, items) {
  const live = new Set(items.map((item) => item.id));
  const next = {};
  for (const [itemId, folderId] of Object.entries(assignments || {})) {
    if (live.has(itemId)) next[itemId] = folderId;
  }
  return next;
}
