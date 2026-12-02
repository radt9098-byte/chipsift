/**
 * Tech Videos from a hand-picked list of YouTube channels.
 *
 * Uses YouTube's free public channel feeds:
 *   https://www.youtube.com/feeds/videos.xml?channel_id=CHANNEL_ID
 *
 * There is no API key, no search, and no recommendation surface: only the
 * channels listed in config/youtube-channels.json can ever appear.
 *
 * Rejected on purpose:
 *   - Shorts        (the feed links them as /shorts/<id>)
 *   - Live streams  (premiere/live entries carry a live broadcast marker)
 *   - Older than 30 days
 *   - Giveaway / sponsored-only / reaction titles
 *
 * A channel whose feed fails is skipped and reported; the run continues.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

import { fetchText, mapLimit } from "../lib/http.js";
import { hashId, toIsoDate, truncate } from "../lib/text.js";
import { decodeEntities } from "../lib/text.js";

const ROOT = path.resolve(process.cwd());
const CHANNELS_FILE = path.join(ROOT, "config", "youtube-channels.json");

/** Videos older than this are dropped. */
export const VIDEO_MAX_AGE_DAYS = 30;

/**
 * Titles that are almost always noise on a tech-news site. Matched against the
 * title only, and deliberately narrow: a video titled "I tested the new RTX
 * 5090" must survive.
 */
const NOISE_PATTERNS = [
  /\bgiveaway\b/i,
  /\bgive\s?away\b/i,
  /\bwin\s+(a|an|this|these|one|it)\b/i,
  /\bcontest\b/i,
  /\bsweepstakes\b/i,
  /\breacts?\s+to\b/i,
  /\breaction\b/i,
  /\bmerch\b/i,
  /\bpatreon\s+(only|exclusive)\b/i,
  /\bsponsor(ed)?\s+(only|segment|break)\b/i,
  /\bthis\s+video\s+is\s+sponsored\b/i,
  /\b(ad|advert)\s+break\b/i,
  /\bunboxing\s+haul\b/i,
  /\blivestream\b/i,
  /\bpodcast\s+ep(isode)?\s*\d+\b/i,
];

/** Titles that clearly are not tech; skipped even from a trusted channel. */
const OFF_TOPIC_PATTERNS = [
  /\bhalloween\s+candy\b/i,
  /\bworst\s+movies\b/i,
  /\bguess\s+the\s+number\b/i,
  /\bblind\s+rank/i,
];

function isNoiseTitle(title) {
  return NOISE_PATTERNS.some((pattern) => pattern.test(title)) || OFF_TOPIC_PATTERNS.some((pattern) => pattern.test(title));
}

/** Pull a single XML tag's text content out of an <entry> block. */
function tagText(block, tag) {
  const match = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  return match ? decodeEntities(match[1]).trim() : "";
}

/** Attribute value from a self-closing tag such as <media:statistics views="123"/>. */
function attrValue(block, tag, attr) {
  const match = block.match(new RegExp(`<${tag}[^>]*\\b${attr}="([^"]*)"`));
  return match ? match[1] : "";
}

/**
 * A stable thumbnail URL at a good size. The feed's media:thumbnail points at
 * i4.ytimg.com hqdefault; maxresdefault is sharper when it exists, and the
 * card degrades gracefully when it does not.
 */
function thumbnailFor(videoId) {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function parseChannelFeed(xml) {
  const feedTitle = tagText(xml, "title");
  const entries = xml.split("<entry>").slice(1).map((chunk) => chunk.split("</entry>")[0]);
  return { feedTitle, entries };
}

/**
 * Turn one feed entry into a video item, or null when it should be rejected.
 * Exported so the filters can be unit-checked without the network.
 */
export function normalizeEntry(chunk, channel, { now = new Date(), maxAgeDays = VIDEO_MAX_AGE_DAYS } = {}) {
  const videoId = tagText(chunk, "yt:videoId");
  const link = (chunk.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || "";
  const title = tagText(chunk, "media:title") || tagText(chunk, "title");
  const published = toIsoDate(tagText(chunk, "published"));
  const description = tagText(chunk, "media:description");
  const views = Number(attrValue(chunk, "media:statistics", "views")) || 0;

  if (!videoId || !title) return null;

  // Shorts are linked as /shorts/<id>. That is the only reliable marker in the
  // public feed, and it is exact.
  if (/\/shorts\//.test(link)) return null;

  // Live streams and premieres are marked by a live element on the entry.
  if (/<yt:liveBroadcastContent>\s*(live|upcoming)\s*</i.test(chunk)) return null;
  if (/<media:status[^>]*state="(live|upcoming)"/i.test(chunk)) return null;

  if (!published) return null;
  const ageDays = (now.getTime() - new Date(published).getTime()) / 86400000;
  if (!Number.isFinite(ageDays) || ageDays > maxAgeDays) return null;

  if (isNoiseTitle(title)) return null;

  const url = `https://www.youtube.com/watch?v=${videoId}`;
  return {
    id: hashId(`yt-${videoId}`),
    videoId,
    channelId: channel.channelId,
    title: truncate(title, 200),
    url,
    source: channel.name,
    sourceId: channel.id,
    sourceKind: "youtube",
    summary: truncate(description.replace(/\s+/g, " "), 200),
    image: thumbnailFor(videoId),
    publishedAt: published,
    category: "videos",
    topics: channel.topics || [],
    tags: ["video", ...(channel.topics || [])],
    views,
    // Embed via the privacy-friendly nocookie host.
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    channelUrl: `https://www.youtube.com/channel/${channel.channelId}`,
    weight: channel.weight || 1,
    ageDays: Math.round(ageDays * 10) / 10,
  };
}

/**
 * Score for the homepage: recency first, then view count on a log scale so a
 * 20M-view video does not permanently bury a fresh 100k-view explainer.
 */
export function scoreVideo(video, now = new Date()) {
  const ageDays = Math.max(0, (now.getTime() - new Date(video.publishedAt).getTime()) / 86400000);
  const recency = Math.exp(-ageDays / 12); // ~1.0 today, ~0.5 at 8 days, ~0.2 at 19 days
  const views = Math.log10((video.views || 0) + 1) / 8; // 0..1 around 100M views
  return Math.round((recency * 0.62 + views * 0.38) * (video.weight || 1) * 1000) / 1000;
}

async function readChannels(logger) {
  try {
    const parsed = JSON.parse(await readFile(CHANNELS_FILE, "utf8"));
    if (!Array.isArray(parsed)) throw new Error("expected an array");
    return parsed.filter((channel) => channel && channel.channelId && channel.name);
  } catch (error) {
    logger.warn(`  videos                    config/youtube-channels.json unreadable: ${error.message}`);
    return [];
  }
}

export async function collectVideos({ concurrency = 5, logger = console, now = new Date() } = {}) {
  const channels = await readChannels(logger);
  if (!channels.length) {
    return {
      items: [],
      status: { id: "videos", name: "Tech videos", items: 0, ok: false, error: "no channels configured" },
      channels: [],
    };
  }

  const results = await mapLimit(channels, concurrency, async (channel) => {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channel.channelId}`;
    const res = await fetchText(url, { timeout: 25000, retries: 1 });
    if (!res.ok || !res.text.includes("<entry")) {
      logger.warn(`  video ${channel.id.padEnd(18)} FAILED  HTTP ${res.status}`);
      return { channel, items: [], error: `HTTP ${res.status}` };
    }
    const { feedTitle, entries } = parseChannelFeed(res.text);
    const items = [];
    let rejected = 0;
    for (const chunk of entries) {
      const video = normalizeEntry(chunk, channel, { now });
      if (video) items.push(video);
      else rejected += 1;
    }
    logger.log(
      `  video ${channel.id.padEnd(18)} ${String(items.length).padStart(3)} kept  ${String(rejected).padStart(2)} filtered  (${entries.length} in feed)`,
    );
    return { channel, items, error: null, feedTitle, feedSize: entries.length };
  });

  const items = results.flatMap((result) => result.items || []);
  const now2 = now;
  for (const item of items) item.videoScore = scoreVideo(item, now2);
  items.sort((a, b) => b.videoScore - a.videoScore);

  const statuses = results.map((result) => ({
    id: `video-${result.channel.id}`,
    name: result.channel.name,
    items: result.items.length,
    ok: !result.error,
    error: result.error,
    kind: "youtube",
  }));

  const okCount = statuses.filter((status) => status.ok).length;
  logger.log(`  videos                    ${String(items.length).padStart(3)} items from ${okCount}/${channels.length} channels`);

  return {
    items,
    // The UI needs one rollup row for the footer, plus per-channel rows.
    status: {
      id: "videos",
      name: "Tech videos",
      items: items.length,
      ok: items.length > 0,
      error: statuses.filter((s) => !s.ok).map((s) => `${s.name}: ${s.error}`).join("; ") || null,
      channels: okCount,
      channelTotal: channels.length,
    },
    statuses,
    channels: results.map((result) => ({
      id: result.channel.id,
      name: result.channel.name,
      handle: result.channel.handle,
      channelId: result.channel.channelId,
      items: result.items.length,
      ok: !result.error,
      error: result.error || null,
    })),
  };
}
