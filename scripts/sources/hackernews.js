import { HACKER_NEWS } from "../config.js";
import { fetchJson, mapLimit } from "../lib/http.js";
import { canonicalUrl, hashId, htmlToText, truncate } from "../lib/text.js";
import { extractTags, routeItem } from "../lib/classify.js";

const API = "https://hacker-news.firebaseio.com/v0";

async function itemById(id) {
  const res = await fetchJson(`${API}/item/${id}.json`, { timeout: 15000, retries: 0 });
  return res.ok ? res.data : null;
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export async function collectHackerNews({ logger = console } = {}) {
  const errors = [];
  const lists = [
    ["top", `${API}/topstories.json`],
    ["new", `${API}/newstories.json`],
  ];

  const ids = new Set();
  const listOrder = [];
  for (const [name, url] of lists) {
    const res = await fetchJson(url, { timeout: 20000 });
    if (!res.ok || !Array.isArray(res.data)) {
      errors.push(`${name}: HTTP ${res.status}`);
      logger.warn(`  hackernews ${name} list FAILED (HTTP ${res.status})`);
      continue;
    }
    const limit = name === "top" ? HACKER_NEWS.topStories : HACKER_NEWS.newStories;
    for (const id of res.data.slice(0, limit)) {
      if (!ids.has(id)) {
        ids.add(id);
        listOrder.push({ id, list: name });
      }
    }
  }

  if (!ids.size) {
    return { items: [], status: { id: "hackernews", name: "Hacker News", items: 0, ok: false, error: errors.join("; ") } };
  }

  const details = await mapLimit(listOrder, HACKER_NEWS.concurrency, async (entry) => {
    const item = await itemById(entry.id);
    return item ? { item, list: entry.list } : null;
  });

  const items = [];
  for (const entry of details) {
    if (!entry) continue;
    const story = entry.item;
    if (!story || story.deleted || story.dead) continue;
    if (story.type !== "story") continue;
    if ((story.score || 0) < HACKER_NEWS.minScore) continue;

    const target = canonicalUrl(story.url || `https://news.ycombinator.com/item?id=${story.id}`);
    const title = htmlToText(story.title || "", { maxLength: 240 });
    if (!target || !title) continue;

    const summary = truncate(
      htmlToText(story.text || "", { maxLength: 280 }) ||
        `${story.score} points and ${story.descendants || 0} comments on Hacker News.${domainOf(story.url) ? ` Source: ${domainOf(story.url)}` : ""}`,
      280,
    );
    const route = routeItem({ title, summary, fallbackCategory: "dev", sourceKind: "hackernews" });
    if (!route.keep) continue;
    const points = story.score || 0;

    items.push({
      id: hashId(`hn-${story.id}`),
      title,
      url: target,
      source: "Hacker News",
      sourceId: "hackernews",
      sourceKind: "hackernews",
      summary,
      image: "",
      publishedAt: story.time ? new Date(story.time * 1000).toISOString() : "",
      category: route.category,
      categoryConfidence: route.confidence,
      categorySignal: route.signal,
      tags: extractTags(title, summary, ["hackernews"]),
      author: story.by || "",
      score: 0.9 + Math.min(0.6, Math.log10(points + 1) / 3) + (entry.list === "new" ? 0.05 : 0),
      site: "https://news.ycombinator.com",
      discussionUrl: `https://news.ycombinator.com/item?id=${story.id}`,
      stats: { points, comments: story.descendants || 0 },
    });
  }

  logger.log(`  hackernews                ${String(items.length).padStart(3)} items (from ${ids.size} ids)`);
  return {
    items,
    status: { id: "hackernews", name: "Hacker News", items: items.length, ok: true, error: errors.join("; ") || null },
  };
}
