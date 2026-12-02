import { BROWSER_USER_AGENT, USER_AGENT } from "../config.js";

/** Run async tasks with a concurrency cap and preserve input order. */
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function headersFor(url, extra = {}) {
  const isReddit = /reddit\.com|pullpush\.io/i.test(url);
  return {
    "user-agent": isReddit ? BROWSER_USER_AGENT : USER_AGENT,
    accept: "application/rss+xml, application/atom+xml, application/json, text/xml, */*",
    "accept-language": "en-US,en;q=0.9",
    ...extra,
  };
}

/**
 * Fetch a URL as text. Never throws for HTTP errors: returns
 * { ok, status, text, url } so callers can decide how to degrade.
 */
export async function fetchText(url, { timeout = 25000, headers = {}, retries = 1 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(700 * attempt);
    try {
      const res = await fetch(url, {
        headers: headersFor(url, headers),
        redirect: "follow",
        signal: AbortSignal.timeout(timeout),
      });
      const text = await res.text();
      return { ok: res.ok, status: res.status, text, url: res.url || url };
    } catch (error) {
      lastError = error;
    }
  }
  return { ok: false, status: 0, text: "", url, error: lastError?.message || "network error" };
}

export async function fetchJson(url, options = {}) {
  const res = await fetchText(url, {
    ...options,
    headers: { accept: "application/json", ...(options.headers || {}) },
  });
  if (!res.ok) {
    return { ok: false, status: res.status, data: null, error: res.error || `HTTP ${res.status}` };
  }
  try {
    return { ok: true, status: res.status, data: JSON.parse(res.text), error: null };
  } catch (error) {
    return { ok: false, status: res.status, data: null, error: `invalid JSON: ${error.message}` };
  }
}

export { sleep };
