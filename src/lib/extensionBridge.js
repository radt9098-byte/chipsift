/**
 * Talking to the ChipSift Clips extension from the website.
 *
 * A normal web page cannot read the extension's storage. The extension exposes
 * a narrow, read-only door instead (`externally_connectable` in its manifest),
 * and this module knocks on it.
 *
 * Everything here fails soft. The site must work perfectly for the (many)
 * visitors who never install the extension, so every call resolves to null
 * rather than throwing, and callers render as if no screenshots exist.
 */

/** Fixed by the `key` field in the extension's manifest, so it never changes. */
export const EXTENSION_ID = "congpgjddhijhejbcolfafkbpidlhjim";

/** Resolves true if this browser can reach an extension at all. */
export function hasExtension() {
  // `chrome` is undefined in Firefox and Safari, and `chrome.runtime` is absent
  // in a plain page context on some browsers, so both are checked explicitly.
  return Boolean(typeof chrome !== "undefined" && chrome?.runtime?.sendMessage);
}

/**
 * Send a message to the extension. Resolves to `{ ok, ... }` or null.
 *
 * `chrome.runtime.sendMessage` with an extension id is the documented path.
 * Chrome requires the callback form for an external extension, and reports a
 * failure through `runtime.lastError`, which must be read or the console fills
 * with noise.
 *
 * The timeout is generous because an MV3 service worker is stopped when idle.
 * The first message of a session has to start it, and that can take a few
 * seconds; a short timeout makes the panel look empty on a cold start.
 */
export function askExtension(message, timeoutMs = 6000) {
  if (!hasExtension()) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    // `sendMessage` never calls back when the extension is not installed, so a
    // timer is required to keep the Saved panel from hanging.
    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      chrome.runtime.sendMessage(EXTENSION_ID, message, (response) => {
        clearTimeout(timer);
        if (chrome.runtime.lastError) {
          finish(null);
          return;
        }
        finish(response ?? null);
      });
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

/** All screenshots the visitor has clipped, newest first. */
export async function listScreenshots() {
  // A stopped service worker is woken by the message, but the message that woke
  // it is not answered. Two attempts fired back to back both land before the
  // worker is ready, which is why the panel looked empty on a cold start. Space
  // the retries out instead.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await askExtension({ type: "list-screenshots" }, 4000);
    if (response?.ok && Array.isArray(response.screenshots)) {
      return response.screenshots.filter((shot) => shot?.dataUrl);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
  }
  return [];
}

/**
 * Screenshots *and* the folders they are filed in, for the site's library.
 *
 * Keeping the two together means a shot clipped into "Work" arrives in the
 * site's "Work" folder instead of falling back to the default one.
 */
export async function readExtensionLibrary() {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await askExtension({ type: "list-screenshots" }, 6000);
    if (response?.ok) {
      return {
        folders: Array.isArray(response.folders) ? response.folders : [],
        screenshots: (Array.isArray(response.screenshots) ? response.screenshots : []).filter(
          (shot) => shot?.dataUrl,
        ),
      };
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  return { folders: [], screenshots: [] };
}
