import { createHash } from "node:crypto";

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "-",
  mdash: "-",
  hellip: "...",
  rsquo: "'",
  lsquo: "'",
  rdquo: '"',
  ldquo: '"',
  bull: "*",
  middot: "*",
  copy: "(c)",
  reg: "(R)",
  trade: "(TM)",
  deg: "deg",
  plusmn: "+/-",
  times: "x",
  frac12: "1/2",
  euro: "EUR",
  pound: "GBP",
  yen: "JPY",
};

export function decodeEntities(input = "") {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (match, code) => {
    if (code[0] === "#") {
      const isHex = code[1] === "x" || code[1] === "X";
      const digits = isHex ? code.slice(2) : code.slice(1);
      const value = Number.parseInt(digits, isHex ? 16 : 10);
      if (!Number.isFinite(value) || value <= 0 || value > 0x10ffff) return match;
      try {
        return String.fromCodePoint(value);
      } catch {
        return match;
      }
    }
    const named = ENTITIES[code.toLowerCase()];
    return named === undefined ? match : named;
  });
}

/** Convert an HTML fragment (feed summary) to clean plain text. */
export function htmlToText(html = "", { maxLength = 320 } = {}) {
  let text = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<figure[\s\S]*?<\/figure>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  text = decodeEntities(text);
  text = text.replace(/\s+/g, " ").trim();
  // Drop common feed boilerplate tails.
  text = text
    .replace(/\s*(The post .*? appeared first on .*?)\.?$/i, "")
    .replace(/\s*(Continue reading.*?)$/i, "")
    .replace(/\s*(Read more.*?)$/i, "")
    .replace(/\s*(\[…\]|\[\.\.\.\])\s*$/i, "")
    .trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  if (lastStop > maxLength * 0.55) return `${cut.slice(0, lastStop + 1).trim()}`;
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : maxLength).trim()}...`;
}

export function stripHtml(html = "") {
  return htmlToText(html, { maxLength: 100000 });
}

/** First usable http(s) image URL found in an HTML fragment or string field. */
export function firstImageFrom(html = "") {
  const source = String(html || "");
  const patterns = [
    /<img[^>]+src=["']([^"']+)["']/i,
    /<img[^>]+data-src=["']([^"']+)["']/i,
    /<media:content[^>]+url=["']([^"']+)["']/i,
    /<media:thumbnail[^>]+url=["']([^"']+)["']/i,
  ];
  for (const pattern of patterns) {
    const match = source.match(pattern);
    if (match && isHttpUrl(match[1])) return match[1];
  }
  return "";
}

export function isHttpUrl(value = "") {
  return /^https?:\/\//i.test(String(value).trim());
}

/** Resolve a possibly-relative URL against a base. Returns "" when unusable. */
export function absoluteUrl(value, base) {
  if (!value) return "";
  const raw = String(value).trim();
  if (isHttpUrl(raw)) return raw;
  if (raw.startsWith("//")) return `https:${raw}`;
  if (!base) return "";
  try {
    return new URL(raw, base).toString();
  } catch {
    return "";
  }
}

const TRACKING_PARAMS = [
  /^utm_/i,
  /^ref$/i,
  /^ref_src$/i,
  /^source$/i,
  /^fbclid$/i,
  /^gclid$/i,
  /^mc_cid$/i,
  /^mc_eid$/i,
  /^guccounter$/i,
  /^at_medium$/i,
  /^at_campaign$/i,
  /^campaign$/i,
  /^_hsenc$/i,
  /^_hsmi$/i,
  /^share$/i,
];

/** Strip tracking parameters and fragments so the same article dedupes. */
export function canonicalUrl(value, base) {
  const absolute = absoluteUrl(value, base);
  if (!absolute) return "";
  try {
    const url = new URL(absolute);
    if (!/^https?:$/.test(url.protocol)) return absolute;
    const kept = new URLSearchParams();
    for (const [key, val] of url.searchParams) {
      if (TRACKING_PARAMS.some((re) => re.test(key))) continue;
      kept.append(key, val);
    }
    url.search = kept.toString();
    url.hash = "";
    // Normalize trailing index.html
    url.pathname = url.pathname.replace(/\/index\.html?$/i, "/");
    let out = url.toString();
    out = out.replace(/\/(?=\?|$)/, "/");
    return out;
  } catch {
    return absolute;
  }
}

/**
 * Stable identity used for deduplication.
 *
 * Query strings are normally tracking noise and get stripped — except on video
 * sites, where the id *is* the query parameter. Removing it there would make
 * every YouTube video look like the same story.
 */
export function dedupeKey(item) {
  const url = item.url || "";
  let normalized = url.replace(/^https?:\/\/(www\.|m\.)/i, "").toLowerCase();

  if (/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
    const videoId = youtubeIdOf(url);
    if (videoId) normalized = `youtube.com/watch?v=${videoId}`;
  } else {
    normalized = normalized.replace(/[?#].*$/, "");
  }

  normalized = normalized.replace(/\/+$/, "");

  const title = String(item.title || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return { urlKey: normalized, titleKey: title };
}

/** Extract a YouTube video id from any of the URL shapes YouTube uses. */
export function youtubeIdOf(url = "") {
  const value = String(url);
  const patterns = [
    /[?&]v=([A-Za-z0-9_-]{11})/,
    /youtu\.be\/([A-Za-z0-9_-]{11})/,
    /\/shorts\/([A-Za-z0-9_-]{11})/,
    /\/embed\/([A-Za-z0-9_-]{11})/,
    /\/live\/([A-Za-z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return match[1];
  }
  return "";
}

export function hashId(value) {
  return createHash("sha1").update(String(value)).digest("hex").slice(0, 12);
}

export function truncate(text, max = 260) {
  const value = String(text || "").trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, space > max * 0.6 ? space : max).trim()}...`;
}

/** Parse many date shapes; returns ISO string or "". */
export function toIsoDate(value) {
  if (!value) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  const raw = String(value).trim();
  if (!raw) return "";
  // RFC 2822 / RFC 822 (RSS): "Tue, 01 Dec 2026 07:59:50 +0000"
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct.toISOString();
  // Unix seconds or milliseconds as a string
  if (/^\d{10}$/.test(raw)) return new Date(Number(raw) * 1000).toISOString();
  if (/^\d{13}$/.test(raw)) return new Date(Number(raw)).toISOString();
  // "2026-12-01 07:59:50" (no timezone) treated as UTC
  const spaceMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (spaceMatch) {
    const iso = `${spaceMatch[1]}T${spaceMatch[2]}Z`;
    const date = new Date(iso);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return "";
}

export function daysBetween(isoDate, now = new Date()) {
  if (!isoDate) return Number.POSITIVE_INFINITY;
  const then = new Date(isoDate).getTime();
  if (Number.isNaN(then)) return Number.POSITIVE_INFINITY;
  return (now.getTime() - then) / 86400000;
}

export function isoDay(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10);
}

export function slugify(value = "") {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}
