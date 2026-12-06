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

async function addScreenshot({ dataUrl, url, title, mode }) {
  if (!dataUrl || !String(dataUrl).startsWith("data:image/")) {
    return { ok: false, reason: "That screenshot came back empty." };
  }

  const { screenshots = [] } = await chrome.storage.local.get("screenshots");

  const shot = {
    id: `ss_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    url,
    title,
    mode: mode || "visible",
    createdAt: new Date().toISOString(),
    label: stamp(),
    dataUrl,
  };
  shot.fileName = fileNameFor(shot);

  // Newest first, oldest dropped past the cap. The cap exists because images
  // are large; quotas are raised but not infinite.
  const next = [shot, ...screenshots].slice(0, MAX_SCREENSHOTS);

  try {
    await chrome.storage.local.set({ screenshots: next });
  } catch (error) {
    return { ok: false, reason: "Storage is full. Delete a few screenshots and try again." };
  }

  return { ok: true, screenshot: { ...shot, dataUrl: undefined, fileName: fileNameFor(shot) } };
}

async function deleteScreenshot(id) {
  const { screenshots = [] } = await chrome.storage.local.get("screenshots");
  await chrome.storage.local.set({ screenshots: screenshots.filter((shot) => shot.id !== id) });
  return { ok: true };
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
      .get("screenshots")
      .then(({ screenshots = [] }) =>
        respond({
          ok: true,
          screenshots: screenshots.map((shot) => ({
            id: shot.id,
            url: shot.url,
            title: shot.title,
            label: shot.fileName || shot.label,
            createdAt: shot.createdAt,
            mode: shot.mode,
            // The data URL is what makes the image downloadable from the panel,
            // and it is the reason a screenshot still exists after its article
            // is gone.
            dataUrl: shot.dataUrl,
          })),
        }),
      )
      .catch(() => respond({ ok: false, reason: "Could not read screenshots." }));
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
