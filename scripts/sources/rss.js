import Parser from "rss-parser";

import { RSS_FEEDS, MAX_ITEMS_PER_SOURCE } from "../config.js";
import { fetchText, mapLimit } from "../lib/http.js";
import {
  absoluteUrl,
  canonicalUrl,
  decodeEntities,
  firstImageFrom,
  hashId,
  htmlToText,
  toIsoDate,
  truncate,
} from "../lib/text.js";
import { extractTags, isPromotional, routeItem } from "../lib/classify.js";

const parser = new Parser({
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: true }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: true }],
      ["media:group", "mediaGroup"],
      ["content:encoded", "contentEncoded"],
      ["dc:creator", "dcCreator"],
      ["dc:date", "dcDate"],
      ["enclosure", "enclosure"],
      ["arxiv:comment", "arxivComment"],
      ["arxiv:primary_category", "arxivPrimaryCategory"],
    ],
  },
});

function attrOf(node, key) {
  if (!node) return "";
  if (Array.isArray(node)) node = node[0];
  if (typeof node === "string") return node;
  return node?.[key] || node?.$?.[key] || "";
}

function imageFor(item) {
  const candidates = [
    attrOf(item.mediaContent, "url"),
    attrOf(item.mediaThumbnail, "url"),
    attrOf(item.mediaGroup?.["media:content"] ?? item.mediaGroup?.[0]?.["media:content"], "url"),
    item.enclosure?.url,
    item.itunes?.image,
    item.image?.url,
    item.image,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && /^https?:\/\//i.test(candidate)) {
      if (/\.(mp3|mp4|m4a|wav|mov)(\?|$)/i.test(candidate)) continue;
      return candidate;
    }
  }
  return (
    firstImageFrom(item["content:encoded"] || item.contentEncoded || "") ||
    firstImageFrom(item.content || "") ||
    firstImageFrom(item.summary || "") ||
    ""
  );
}

function summaryFor(item) {
  const raw =
    item.summary ||
    item.contentSnippet ||
    item.content ||
    item["content:encoded"] ||
    item.contentEncoded ||
    item.description ||
    item.title ||
    "";
  const text = htmlToText(raw, { maxLength: 300 });
  if (text.length >= 40) return text;
  const fallback = htmlToText(item.content || item["content:encoded"] || "", { maxLength: 300 });
  return fallback.length > text.length ? fallback : text;
}

function parseFeed(feed, xml, finalUrl) {
  return parser.parseString(xml).then((parsed) => ({ parsed, finalUrl }));
}

async function fetchOneFeed(feed) {
  const res = await fetchText(feed.url, { timeout: 30000 });
  if (!res.ok || !res.text) {
    throw new Error(`HTTP ${res.status}${res.error ? ` (${res.error})` : ""}`);
  }
  const { parsed, finalUrl } = await parseFeed(feed, res.text, res.url);
  const perSourceLimit = feed.maxItems || MAX_ITEMS_PER_SOURCE;
  const items = (parsed.items || []).slice(0, Math.max(perSourceLimit * 2, 40));
  const base = finalUrl || feed.url;
  const site = parsed.link || new URL(base).origin;

  const normalized = [];
  for (const item of items) {
    if (normalized.length >= perSourceLimit) break;
    const link = canonicalUrl(item.link || item.guid || item.id || "", base);
    const title = htmlToText(item.title || "", { maxLength: 240 });
    if (!link || !title) continue;

    // Shopping content is not news. Dropping it here keeps it out of every
    // section rather than only Games, since coupons appear in general feeds
    // too.
    if (isPromotional(title)) continue;

    const publishedAt = toIsoDate(
      item.isoDate || item.pubDate || item.published || item.updated || item.dcDate || item.date,
    );
    const summary = truncate(summaryFor(item), 300);
    const route = routeItem({
      title,
      summary,
      fallbackCategory: feed.category,
      sourceKind: feed.kind || "rss",
      url: link,
      // A mixed-topic publication must not be trusted just because its feed is
      // labelled "games": Polygon covers film as well as games.
      mixedTopics: Boolean(feed.mixedTopics),
    });
    if (!route.keep) continue;
    const { category, confidence, signal } = route;
    const image = absoluteUrl(imageFor(item), base);
    const authors = item.dcCreator || item.creator || item.author || "";

    normalized.push({
      id: hashId(link + title),
      title,
      url: link,
      source: feed.name,
      sourceId: feed.id,
      sourceKind: "rss",
      summary,
      image,
      publishedAt,
      category,
      categoryConfidence: confidence,
      categorySignal: signal,
      tags: extractTags(title, summary, feed.tags),
      author: htmlToText(Array.isArray(authors) ? authors.join(", ") : authors, { maxLength: 80 }),
      score: feed.weight || 1,
      site,
    });
  }
  return normalized;
}

/**
 * Collect every configured feed. A failing feed is reported and skipped;
 * the job never throws because of one source.
 */
export async function collectRss({ concurrency = 6, logger = console } = {}) {
  const results = await mapLimit(RSS_FEEDS, concurrency, async (feed) => {
    const started = Date.now();
    try {
      const items = await fetchOneFeed(feed);
      logger.log(`  feed ${feed.id.padEnd(18)} ${String(items.length).padStart(3)} items  ${Date.now() - started}ms`);
      return { feed, items, error: null, ms: Date.now() - started };
    } catch (error) {
      logger.warn(`  feed ${feed.id.padEnd(18)} FAILED  ${error.message}`);
      return { feed, items: [], error: error.message, ms: Date.now() - started };
    }
  });

  const items = results.flatMap((result) => result.items);
  const statuses = results.map((result) => ({
    id: result.feed.id,
    name: result.feed.name,
    items: result.items.length,
    ok: !result.error,
    error: result.error,
    ms: result.ms,
  }));
  return { items, statuses };
}

export { imageFor, summaryFor };
