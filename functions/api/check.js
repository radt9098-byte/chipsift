/**
 * POST /api/check  { urls: string[] }
 *   -> { ok: true, results: [{ url, state }] }   state: "ok" | "gone" | "unknown"
 *
 * Reports whether a saved page still exists, so the Saved panel can mark dead
 * links WITHOUT deleting anything. That distinction is the whole point: a story
 * that rotated out of the feed is normal, a page that returns 404 is not, and
 * neither may remove the visitor's bookmark.
 *
 * Why this has to run here rather than in the browser: publisher sites do not
 * send CORS headers, so a page's status code is unreadable from JavaScript.
 * YouTube and GitHub do allow it, and the client checks those directly, so this
 * endpoint only sees ordinary article URLs.
 *
 * Safety notes:
 *   - Only https, and only after an origin check, so this cannot be used as an
 *     open proxy from someone else's page.
 *   - Private, loopback and link-local addresses are refused. Without that a
 *     visitor could aim this at a network it cannot otherwise reach.
 *   - The batch is capped. Each probe costs at least one subrequest and Workers
 *     limit those per invocation, so a large batch is split by the caller.
 *   - A non-404 failure is reported as "unknown", never as "gone". Sites block
 *     datacenter IPs and rate limit aggressively; calling that "deleted" would
 *     put a scary label on healthy links.
 */
import { fail, json, sameOrigin } from "./_auth.js";

const MAX_URLS = 10;
const TIMEOUT_MS = 6000;

// A browser-shaped request. Some hosts answer 403 to anything that smells like
// a script, and a 403 is treated as unknown anyway, but this avoids the noise.
const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 ChipSift-LinkCheck",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "accept-language": "en",
};

/** True for hosts that must never be reached from here. */
function isPrivateHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host) return true;

  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".home.arpa")) return true;

  // IPv6 literals are refused outright: parsing them correctly is more risk
  // than the feature is worth.
  if (host.includes(":") || host.startsWith("[")) return true;

  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false; // a name, not a literal: allowed

  const a = Number(match[1]);
  const b = Number(match[2]);
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  return false;
}

function classify(status) {
  if (status >= 200 && status < 400) return "ok";
  if (status === 404 || status === 410) return "gone";
  return "unknown";
}

async function probe(url) {
  const signal = typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(TIMEOUT_MS) : undefined;

  try {
    let response = await fetch(url, { method: "HEAD", redirect: "follow", headers: HEADERS, signal });
    let state = classify(response.status);

    // 405/501 mean HEAD is not implemented; 403 is ambiguous because many
    // hosts reject HEAD but serve GET. Retry as a tiny ranged GET.
    if (response.status === 405 || response.status === 501 || response.status === 403) {
      response = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: { ...HEADERS, range: "bytes=0-2047" },
        signal,
      });
      state = classify(response.status);
      // Do not keep the body: the first bytes are enough to know it answered.
      if (response.body) {
        try {
          await response.body.cancel();
        } catch {
          /* ignore */
        }
      }
    }

    return state;
  } catch {
    // Timeout, DNS failure, TLS problem, or a redirect loop.
    return "unknown";
  }
}

export async function onRequestPost({ request }) {
  if (!sameOrigin(request)) return fail("Cross-origin request refused.", 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return fail("Expected a JSON body.");
  }

  const incoming = Array.isArray(body?.urls) ? body.urls.slice(0, MAX_URLS) : [];
  if (!incoming.length) return json({ ok: true, results: [] });

  const results = await Promise.all(
    incoming.map(async (raw) => {
      const url = String(raw || "").slice(0, 2000);
      let parsed;
      try {
        parsed = new URL(url);
      } catch {
        return { url: String(raw || ""), state: "unknown" };
      }
      if (parsed.protocol !== "https:" || isPrivateHost(parsed.hostname)) {
        return { url, state: "unknown" };
      }
      return { url, state: await probe(url) };
    }),
  );

  return json({ ok: true, results });
}

export async function onRequest({ request }) {
  return fail("Method not allowed.", 405, { allow: "POST" });
}
