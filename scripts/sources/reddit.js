import Parser from "rss-parser";

import { REDDIT_SUBS, MAX_ITEMS_PER_SOURCE } from "../config.js";
import { fetchJson, fetchText, mapLimit } from "../lib/http.js";
import { canonicalUrl, hashId, htmlToText, truncate } from "../lib/text.js";
import { extractTags, routeItem } from "../lib/classify.js";

const parser = new Parser();

function normalizeRedditRss(entry, sub, xml) {
  const title = htmlToText(entry.title || "", { maxLength: 240 });
  const link = canonicalUrl(entry.link || entry.id || "", "https://www.reddit.com");
  if (!title || !link) return null;

  // Reddit RSS stores the target URL in the content HTML anchor text.
  const contentHtml = entry.content || entry["content:encoded"] || "";
  const anchor = contentHtml.match(/<a[^>]+href="(https?:\/\/[^"]+)"/i);
  const targetUrl = canonicalUrl(anchor ? anchor[1] : link, "https://www.reddit.com");
  const summary = truncate(htmlToText(contentHtml, { maxLength: 280 }), 280);
  const publishedAt = entry.isoDate || entry.pubDate || "";

  return buildItem({ sub, title, targetUrl, summary, publishedAt, image: "" });}

function buildItem({ sub, title, targetUrl, summary, publishedAt, image, score = 0, comments = 0 }) {
  const route = routeItem({ title, summary, fallbackCategory: sub.category, sourceKind: "reddit" });
  if (!route.keep) return null;
  return {
    id: hashId(targetUrl + title),
    title,
    url: targetUrl,
    source: `r/${sub.subreddit}`,
    sourceId: `reddit-${sub.subreddit}`,
    sourceKind: "reddit",
    summary,
    image,
    publishedAt: publishedAt ? new Date(publishedAt).toISOString() : "",
    category: route.category,
    categoryConfidence: route.confidence,
    categorySignal: route.signal,
    tags: extractTags(title, summary, ["reddit"]),
    author: "",
    score: (sub.weight || 0.8) + Math.min(0.4, Math.log10((score || 0) + 1) / 4),
    site: "https://www.reddit.com",
    discussionUrl: `https://www.reddit.com/r/${sub.subreddit}/comments/${(targetUrl.match(/\/comments\/([a-z0-9]+)/i) || [])[1] || ""}`,
    stats: { points: score, comments },
  };
}

async function viaRss(sub) {
  const url = `https://www.reddit.com/r/${sub.subreddit}/.rss`;
  const res = await fetchText(url, { timeout: 20000 });
  if (!res.ok || !res.text.includes("<feed")) {
    throw new Error(`RSS blocked (HTTP ${res.status})`);
  }
  const parsed = await parser.parseString(res.text);
  return (parsed.items || [])
    .slice(0, MAX_ITEMS_PER_SOURCE)
    .map((entry) => normalizeRedditRss(entry, sub))
    .filter(Boolean);
}

async function viaPullPush(sub) {
  const url =
    `https://api.pullpush.io/reddit/search/submission/?subreddit=${encodeURIComponent(sub.subreddit)}` +
    "&size=40&sort=desc&sort_type=created_utc";
  const res = await fetchJson(url, { timeout: 20000 });
  if (!res.ok || !Array.isArray(res.data?.data)) {
    throw new Error(`PullPush failed (HTTP ${res.status})`);
  }
  const items = [];
  for (const post of res.data.data) {
    if (post.over_18) continue;
    const title = htmlToText(post.title || "", { maxLength: 240 });
    const isSelf = post.is_self || !post.url || post.url.startsWith("https://www.reddit.com");
    const targetUrl = canonicalUrl(isSelf ? `https://www.reddit.com${post.permalink || ""}` : post.url, "https://www.reddit.com");
    if (!title || !targetUrl) continue;
    const item = buildItem({
        sub,
        title,
        targetUrl,
        summary: truncate(htmlToText(post.selftext || post.title || "", { maxLength: 280 }), 280),
        publishedAt: post.created_utc ? new Date(post.created_utc * 1000).toISOString() : "",
        image: post.thumbnail && /^https?:/.test(post.thumbnail) ? post.thumbnail : "",
        score: post.score || 0,
        comments: post.num_comments || 0,
      });
    if (item) items.push(item);
  }
  return items;
}

/**
 * Reddit has started blocking anonymous RSS from data-centre IPs. We try the
 * official feed first (works locally for many people), then the free
 * PullPush archive mirror, then give up quietly for that subreddit.
 */
export async function collectReddit({ logger = console } = {}) {
  const results = await mapLimit(REDDIT_SUBS, 2, async (sub) => {
    const errors = [];
    for (const [name, attempt] of [
      ["rss", viaRss],
      ["pullpush", viaPullPush],
    ]) {
      try {
        const items = await attempt(sub);
        if (items.length) {
          logger.log(`  reddit r/${sub.subreddit.padEnd(14)} ${String(items.length).padStart(3)} items via ${name}`);
          return { items, status: { id: `reddit-${sub.subreddit}`, name: `r/${sub.subreddit}`, items: items.length, ok: true, error: null, via: name } };
        }
        errors.push(`${name}: empty`);
      } catch (error) {
        errors.push(`${name}: ${error.message}`);
      }
    }
    logger.warn(`  reddit r/${sub.subreddit.padEnd(14)} skipped (${errors.join("; ")})`);
    return {
      items: [],
      status: { id: `reddit-${sub.subreddit}`, name: `r/${sub.subreddit}`, items: 0, ok: false, error: errors.join("; ") },
    };
  });

  return { items: results.flatMap((result) => result.items), statuses: results.map((r) => r.status) };
}
