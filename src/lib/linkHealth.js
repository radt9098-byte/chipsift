/**
 * Does a saved item still exist?
 *
 * Split by what can actually be checked from a browser:
 *
 *   - YouTube and GitHub allow cross-origin reads, so a video or repo is
 *     verified directly with no server round trip and no cost.
 *   - Everything else (news articles, blog posts) does not, so those go to
 *     /api/check, which asks the host for the status code.
 *
 * The result is advisory only. Nothing here deletes a bookmark: "gone" adds a
 * label, and "unknown" is left alone, because most unknowns are a site blocking
 * us rather than a dead page. A saved item stays until its owner removes it.
 */

const API_BATCH = 10;
const CONCURRENCY = 4;
// A page is only re-checked after this long, so opening the panel repeatedly
// does not hammer publishers.
const RECHECK_AFTER_MS = 24 * 60 * 60 * 1000;

const STATE_KEY = "chipsift:bookmarks-health";

/** Persisted so a refresh does not re-probe every link. */
function readCache() {
  try {
    const raw = localStorage.getItem(STATE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCache(value) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(value));
  } catch {
    /* ignore quota errors */
  }
}

/** Trailing "?" tracking clauses and #fragments do not change what the page is. */
export function normalizeUrl(raw) {
  try {
    const url = new URL(String(raw || ""));
    url.hash = "";
    return url.toString().replace(/\?$/, "");
  } catch {
    return "";
  }
}

export function youtubeId(url) {
  const value = String(url || "");
  const match =
    value.match(/youtube\.com\/watch\?(?:.*&)?v=([A-Za-z0-9_-]{11})/) ||
    value.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) ||
    value.match(/youtube\.com\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

export function githubRepo(url) {
  try {
    const { hostname, pathname } = new URL(String(url || ""));
    if (hostname !== "github.com" && hostname !== "www.github.com") return null;
    const parts = pathname.split("/").filter(Boolean);
    if (parts.length < 2) return null;
    return `${parts[0]}/${parts[1].replace(/\.git$/, "")}`;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(url, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A YouTube video that was removed or made private stops being returned by
 * oEmbed, while a live one always is - including age-restricted videos, which
 * simply omit the title.
 */
async function checkVideo(url) {
  const id = youtubeId(url);
  if (!id) return "unknown";
  try {
    const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`,
    )}&format=json`;
    const response = await fetchWithTimeout(target, 6000);
    if (response.ok) return "ok";
    if (response.status === 400 || response.status === 401 || response.status === 404) return "gone";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** A deleted or renamed repository answers 404. */
async function checkRepo(url) {
  const repo = githubRepo(url);
  if (!repo) return "unknown";
  try {
    const response = await fetchWithTimeout(`https://api.github.com/repos/${repo}`, 6000);
    if (response.ok) return "ok";
    if (response.status === 404 || response.status === 410) return "gone";
    return "unknown";
  } catch {
    return "unknown";
  }
}

/** Articles and everything else go through the server, which can read status codes. */
async function checkPages(urls) {
  const out = new Map();
  for (let i = 0; i < urls.length; i += API_BATCH) {
    const batch = urls.slice(i, i + API_BATCH);
    try {
      const response = await fetch("/api/check", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ urls: batch }),
      });
      if (!response.ok) {
        // Signed-out visitors and rate limits both land here; leave the links
        // unlabelled rather than guessing.
        for (const url of batch) out.set(url, "unknown");
        continue;
      }
      const data = await response.json();
      for (const entry of data?.results || []) out.set(entry.url, entry.state);
    } catch {
      for (const url of batch) out.set(url, "unknown");
    }
  }
  return out;
}

/**
 * Check the given saved items and return a map of url -> {state, checkedAt}.
 *
 * Only entries that are missing or stale are probed, so the returned map can be
 * merged straight over the cached one.
 */
export async function checkLinks(items) {
  const cache = readCache();
  const now = Date.now();
  const fresh = {};
  const pending = [];

  for (const item of items) {
    const url = normalizeUrl(item?.url);
    if (!url) continue;

    const seen = cache[url];
    if (seen && now - (seen.checkedAt || 0) < RECHECK_AFTER_MS) {
      fresh[url] = seen;
    } else if (!pending.some((entry) => entry.url === url)) {
      pending.push({ url, item });
    }
  }

  const direct = pending.filter(({ url, item }) => youtubeId(url) || githubRepo(url));
  const viaApi = pending.filter(({ url }) => !youtubeId(url) && !githubRepo(url));

  // Bounded concurrency for the direct checks so a long list does not open
  // dozens of sockets at once.
  for (let i = 0; i < direct.length; i += CONCURRENCY) {
    const slice = direct.slice(i, i + CONCURRENCY);
    const states = await Promise.all(
      slice.map(({ url }) => (youtubeId(url) ? checkVideo(url) : checkRepo(url))),
    );
    slice.forEach(({ url }, index) => {
      fresh[url] = { state: states[index], checkedAt: now };
    });
  }

  if (viaApi.length) {
    const states = await checkPages(viaApi.map((entry) => entry.url));
    for (const { url } of viaApi) {
      fresh[url] = { state: states.get(url) || "unknown", checkedAt: now };
    }
  }

  const merged = { ...cache, ...fresh };
  writeCache(merged);
  return merged;
}

export function clearHealthCache() {
  writeCache({});
}
