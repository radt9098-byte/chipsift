/**
 * Background service worker.
 *
 * Job: keep the screenshot folder tidy. Screenshots are captured by the popup
 * (the only place with permission to see the visible tab), then handed here to
 * be numbered, capped and stored.
 *
 * Storage is the extension's own local area, which lives on the visitor's
 * machine and never leaves it. With `unlimitedStorage` it is not subject to the
 * usual 5-10MB quota, which is what makes storing screenshots viable at all.
 */

const MAX_SCREENSHOTS = 60;

/**
 * Folders.
 *
 * The default folder is not a stored record: it always exists, cannot be
 * renamed or deleted, and everything with no folder belongs to it - including
 * every screenshot saved before folders existed. Keeping it virtual means no
 * migration, and no screenshot can fall out of the library because a folder
 * record went missing.
 */
const DEFAULT_FOLDER = { id: "default", name: "Screenshots", system: true };

function cleanFolderName(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

/** Which folder a screenshot belongs to, resolving stale ids to the default. */
function folderOf(shot, folders) {
  const id = shot?.folderId;
  if (!id || id === DEFAULT_FOLDER.id) return DEFAULT_FOLDER.id;
  return folders.some((folder) => folder.id === id) ? id : DEFAULT_FOLDER.id;
}

/** Every folder with its count, default first. */
function folderList(folders, screenshots) {
  const counts = new Map();
  for (const shot of screenshots) {
    const id = folderOf(shot, folders);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [DEFAULT_FOLDER, ...folders].map((folder) => ({
    ...folder,
    system: folder.id === DEFAULT_FOLDER.id,
    count: counts.get(folder.id) || 0,
  }));
}

function stamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** A filename that sorts chronologically and is safe on every OS. */
function fileNameFor(shot) {
  const title = String(shot.title || "page")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60) || "page";
  const date = new Date(shot.createdAt || Date.now());
  const pad = (value) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `chipsift-${day}-${time}-${title}.png`;
}

async function addScreenshot({ dataUrl, url, title, mode, folderId }) {
  if (!dataUrl || !String(dataUrl).startsWith("data:image/")) {
    return { ok: false, reason: "That screenshot came back empty." };
  }

  const { screenshots = [], shotFolders = [] } = await chrome.storage.local.get([
    "screenshots",
    "shotFolders",
  ]);

  const shot = {
    id: `ss_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    url,
    title,
    mode: mode || "visible",
    // A folder that was deleted while the snip was open resolves to the
    // default instead of leaving the image in limbo.
    folderId: folderId === DEFAULT_FOLDER.id ? DEFAULT_FOLDER.id : folderOf({ folderId }, shotFolders),
    createdAt: new Date().toISOString(),
    label: stamp(),
    dataUrl,
  };
  shot.fileName = fileNameFor(shot);

  // Newest first, oldest dropped past the cap. The cap exists because images
  // are large; quotas are raised but not infinite.
  const next = [shot, ...screenshots].slice(0, MAX_SCREENSHOTS);

  try {
    // Remember where this one went. The save picker opens on the last-used
    // folder, so someone who always files into the same place only has to
    // confirm, not re-choose.
    await chrome.storage.local.set({ screenshots: next, lastFolderId: shot.folderId });
  } catch (error) {
    return { ok: false, reason: "Storage is full. Delete a few screenshots and try again." };
  }

  return {
    ok: true,
    screenshot: { ...shot, dataUrl: undefined, fileName: fileNameFor(shot) },
    folder: folderList(shotFolders, next).find((folder) => folder.id === shot.folderId),
  };
}

async function deleteScreenshot(id) {
  const { screenshots = [] } = await chrome.storage.local.get("screenshots");
  await chrome.storage.local.set({ screenshots: screenshots.filter((shot) => shot.id !== id) });
  return { ok: true };
}

/**
 * Replace a screenshot's image.
 *
 * Editing happens in the library page, which has the decoded bitmap; the worker
 * only has to write the result back. The record keeps its id, its folder and
 * its place in the folder, so saving an edit does not shuffle the library - and
 * `editedAt` is kept so the page can say the image is not the original capture.
 */
async function updateScreenshot({ id, dataUrl }) {
  if (!dataUrl || !String(dataUrl).startsWith("data:image/")) {
    return { ok: false, reason: "That edit came back empty." };
  }

  const { screenshots = [] } = await chrome.storage.local.get("screenshots");
  const index = screenshots.findIndex((shot) => shot.id === id);
  if (index < 0) return { ok: false, reason: "That screenshot is no longer saved." };

  const edited = { ...screenshots[index], dataUrl, editedAt: new Date().toISOString() };
  const next = screenshots.slice();
  next[index] = edited;

  try {
    await chrome.storage.local.set({ screenshots: next });
  } catch {
    return { ok: false, reason: "Storage is full. Delete a few screenshots and try again." };
  }

  return { ok: true, screenshot: { ...edited, dataUrl: undefined } };
}

async function moveScreenshot({ id, folderId }) {
  const { screenshots = [], shotFolders = [] } = await chrome.storage.local.get([
    "screenshots",
    "shotFolders",
  ]);
  const target = folderId === DEFAULT_FOLDER.id ? DEFAULT_FOLDER.id : folderOf({ folderId }, shotFolders);
  let moved = null;
  const next = screenshots.map((shot) => {
    if (shot.id !== id) return shot;
    moved = { ...shot, folderId: target };
    return moved;
  });
  if (!moved) return { ok: false, reason: "That screenshot is no longer saved." };

  await chrome.storage.local.set({ screenshots: next });
  return { ok: true, screenshot: { ...moved, dataUrl: undefined } };
}

async function createFolder({ name }) {
  const clean = cleanFolderName(name);
  if (!clean) return { ok: false, reason: "Give the folder a name." };

  const { shotFolders = [], screenshots = [] } = await chrome.storage.local.get([
    "shotFolders",
    "screenshots",
  ]);
  const folder = {
    id: `fd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: clean,
    createdAt: new Date().toISOString(),
  };
  await chrome.storage.local.set({ shotFolders: [...shotFolders, folder] });
  return {
    ok: true,
    folder: { ...folder, count: 0 },
    folders: folderList([...shotFolders, folder], screenshots),
  };
}

async function renameFolder({ id, name }) {
  const clean = cleanFolderName(name);
  if (!clean) return { ok: false, reason: "Give the folder a name." };
  if (id === DEFAULT_FOLDER.id) return { ok: false, reason: "The default folder keeps its name." };

  const { shotFolders = [], screenshots = [] } = await chrome.storage.local.get([
    "shotFolders",
    "screenshots",
  ]);
  if (!shotFolders.some((folder) => folder.id === id)) {
    return { ok: false, reason: "That folder no longer exists." };
  }
  const next = shotFolders.map((folder) => (folder.id === id ? { ...folder, name: clean } : folder));
  await chrome.storage.local.set({ shotFolders: next });
  return { ok: true, folders: folderList(next, screenshots) };
}

/**
 * Delete a folder, keeping its screenshots.
 *
 * A folder is a label, not a container, so removing it moves its images to the
 * default folder. Deleting the images would violate the rule that nothing is
 * lost without the visitor asking for that specific thing.
 */
async function deleteFolder(id) {
  if (id === DEFAULT_FOLDER.id) return { ok: false, reason: "The default folder cannot be deleted." };

  const { shotFolders = [], screenshots = [] } = await chrome.storage.local.get([
    "shotFolders",
    "screenshots",
  ]);
  const nextFolders = shotFolders.filter((folder) => folder.id !== id);
  let moved = 0;
  const nextShots = screenshots.map((shot) => {
    if (folderOf(shot, shotFolders) !== id) return shot;
    moved += 1;
    return { ...shot, folderId: DEFAULT_FOLDER.id };
  });

  await chrome.storage.local.set({ shotFolders: nextFolders, screenshots: nextShots });
  return {
    ok: true,
    moved,
    folders: folderList(nextFolders, nextShots),
  };
}

/**
 * Show the library, or bring the tab that has it back to the front.
 *
 * The popup is too small for a viewer - it closes the moment focus leaves it,
 * which would throw away an edit - so the library is its own extension tab.
 */
async function openLibrary() {
  const url = chrome.runtime.getURL("library.html");
  const tabs = await chrome.tabs.query({});
  // The stored tab may be sitting on a folder hash (#fd_...), so compare the
  // page, not the whole URL - otherwise every click would open a second copy.
  const open = tabs.find((tab) => String(tab.url || "").split("#")[0] === url);
  if (open) {
    await chrome.tabs.update(open.id, { active: true });
    if (open.windowId) await chrome.windows.update(open.windowId, { focused: true });
    return { ok: true, tabId: open.id, reused: true };
  }
  const created = await chrome.tabs.create({ url });
  return { ok: true, tabId: created.id, reused: false };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "save-screenshot") {
    addScreenshot(message).then(respond);
    return true; // async response
  }
  if (message?.type === "delete-screenshot") {
    deleteScreenshot(message.id).then(respond);
    return true;
  }
  if (message?.type === "update-screenshot") {
    updateScreenshot(message).then(respond);
    return true;
  }
  if (message?.type === "move-screenshot") {
    moveScreenshot(message).then(respond);
    return true;
  }
  if (message?.type === "read-library") {
    chrome.storage.local
      .get(["screenshots", "shotFolders"])
      .then(({ screenshots = [], shotFolders = [] }) =>
        respond({
          ok: true,
          folders: folderList(shotFolders, screenshots),
          // Resolve stale or missing folders here rather than in every page.
          // A screenshot whose folder was deleted belongs to the default one,
          // and it has to be listed there - being counted but invisible is
          // worse than either.
          screenshots: screenshots.map((shot) => ({
            ...shot,
            folderId: folderOf(shot, shotFolders),
          })),
        }),
      )
      .catch(() => respond({ ok: false, reason: "Could not read the library." }));
    return true;
  }
  // The save picker only needs names and counts. Reading the whole library
  // would pull every image across the message boundary just to draw a list.
  if (message?.type === "list-folders") {
    chrome.storage.local
      .get(["screenshots", "shotFolders", "lastFolderId"])
      .then(({ screenshots = [], shotFolders = [], lastFolderId }) => {
        const folders = folderList(shotFolders, screenshots);
        respond({
          ok: true,
          folders,
          lastFolderId: folders.some((folder) => folder.id === lastFolderId)
            ? lastFolderId
            : DEFAULT_FOLDER.id,
        });
      })
      .catch(() => respond({ ok: false, reason: "Could not read the folders." }));
    return true;
  }
  if (message?.type === "create-folder") {
    createFolder(message).then(respond);
    return true;
  }
  if (message?.type === "rename-folder") {
    renameFolder(message).then(respond);
    return true;
  }
  if (message?.type === "delete-folder") {
    deleteFolder(message.id).then(respond);
    return true;
  }
  if (message?.type === "open-library") {
    openLibrary().then(respond);
    return true;
  }
  // The page asks for the capture itself, after it has taken its own toolbar
  // off the screen and let a frame paint. `captureVisibleTab` is only available
  // from the worker or the popup, never from a content script, and the worker
  // can still reach a tab whose popup has closed.
  if (message?.type === "capture-visible") {
    const windowId = sender?.tab?.windowId;
    if (typeof windowId !== "number") {
      respond({ ok: false, reason: "No tab to capture." });
      return true;
    }
    chrome.tabs
      .captureVisibleTab(windowId, { format: "png" })
      .then((dataUrl) => respond({ ok: true, dataUrl }))
      .catch(() => respond({ ok: false, reason: "This page cannot be captured." }));
    return true;
  }
  return false;
});

/**
 * Requests from the ChipSift site itself.
 *
 * A web page cannot read `chrome.storage` directly - it has no extension
 * privileges. `externally_connectable` in the manifest lets the site name this
 * extension, and the page then asks here instead. That is how the Saved panel
 * can list screenshots taken on other pages.
 *
 * Only the site's own origin is allowed by the manifest, and only read-only
 * operations are exposed, so a page cannot quietly delete a visitor's clips.
 */
const SITE_ORIGIN = /^https:\/\/([a-z0-9-]+\.)*chipsift\.pages\.dev$/;

chrome.runtime.onMessageExternal.addListener((message, sender, respond) => {
  let origin;
  try {
    origin = new URL(sender.url || "").origin;
  } catch {
    return respond({ ok: false, reason: "Unknown sender." });
  }
  if (!SITE_ORIGIN.test(origin)) return respond({ ok: false, reason: "Not allowed." });

  if (message?.type === "list-screenshots") {
    chrome.storage.local
      .get(["screenshots", "shotFolders"])
      .then(({ screenshots = [], shotFolders = [] }) => {
        const folders = folderList(shotFolders, screenshots);
        const names = new Map(folders.map((folder) => [folder.id, folder.name]));
        respond({
          ok: true,
          folders: folders.map((folder) => ({
            id: folder.id,
            name: folder.name,
            count: folder.count,
            system: Boolean(folder.system),
          })),
          screenshots: screenshots.map((shot) => ({
            id: shot.id,
            url: shot.url,
            title: shot.title,
            label: shot.fileName || shot.label,
            createdAt: shot.createdAt,
            editedAt: shot.editedAt || null,
            mode: shot.mode,
            folderId: folderOf(shot, shotFolders),
            folder: names.get(folderOf(shot, shotFolders)) || DEFAULT_FOLDER.name,
            // The data URL is what makes the image downloadable from the panel,
            // and it is the reason a screenshot still exists after its article
            // is gone.
            dataUrl: shot.dataUrl,
          })),
        });
      })
      .catch(() => respond({ ok: false, reason: "Could not read screenshots." }));
    return true;
  }

  /**
   * Open the library.
   *
   * A web page cannot navigate to a chrome-extension:// URL - the browser
   * blocks it - so the site asks the extension to open its own tab. This is
   * still not a write: the visitor gets a window they could have opened from
   * the popup, and every action in it is theirs.
   */
  if (message?.type === "open-library") {
    openLibrary()
      .then((result) => respond(result))
      .catch(() => respond({ ok: false, reason: "Could not open the library." }));
    return true;
  }

  if (message?.type === "ping") {
    respond({ ok: true, installed: true, version: chrome.runtime.getManifest().version });
    return false;
  }

  respond({ ok: false, reason: "Unknown request." });
  return false;
});

// Alt+H opens the toolbar with the highlighter already picked.
//
// This used to highlight whatever text happened to be selected, but marking up
// is now done on the page, so the key's job is to get you there in one press
// instead of two. Content scripts cannot register commands, so the worker
// forwards it to the active tab.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "highlight-selection") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "open-toolbar", tool: "highlight" });
  } catch {
    /* not a normal page; nothing to do */
  }
});
