import { DEVTO } from "../config.js";
import { fetchJson } from "../lib/http.js";
import { canonicalUrl, hashId, truncate } from "../lib/text.js";
import { extractTags, routeItem } from "../lib/classify.js";

function normalize(article) {
  const url = canonicalUrl(article.url || article.canonical_url || "");
  if (!url || !article.title) return null;
  const summary = truncate(article.description || "", 280);
  const route = routeItem({ title: article.title, summary, fallbackCategory: "dev", sourceKind: "devto" });
  if (!route.keep) return null;
  const tags = (article.tag_list || []).map((tag) => String(tag).toLowerCase());
  return {
    id: hashId(`devto-${article.id}`),
    title: article.title,
    url,
    source: "dev.to",
    sourceId: "devto",
    sourceKind: "devto",
    summary,
    image: article.cover_image || article.social_image || "",
    publishedAt: article.published_at || article.published_timestamp || "",
    category: route.category === "news" ? "dev" : route.category,
    categoryConfidence: route.confidence,
    categorySignal: route.signal,
    tags: extractTags(article.title, summary, tags),
    author: article.user?.name || article.user?.username || "",
    readingTime: article.reading_time_minutes || null,
    score: 0.85 + Math.min(0.3, Math.log10((article.positive_reactions_count || 0) + 1) / 6),
    site: "https://dev.to",
    stats: { reactions: article.positive_reactions_count || 0, comments: article.comments_count || 0 },
  };
}

export async function collectDevto({ logger = console } = {}) {
  const errors = [];
  const seen = new Set();
  const items = [];

  for (const [label, params] of [
    ["top", { top: String(DEVTO.top) }],
    ["latest", { per_page: String(DEVTO.latest) }],
  ]) {
    const query = new URLSearchParams({ ...params, per_page: String(params.top || params.per_page || 30) });
    const res = await fetchJson(`https://dev.to/api/articles?${query}`, { timeout: 20000 });
    if (!res.ok || !Array.isArray(res.data)) {
      errors.push(`${label}: ${res.error || `HTTP ${res.status}`}`);
      logger.warn(`  dev.to ${label.padEnd(8)} FAILED  ${res.error || res.status}`);
      continue;
    }
    let added = 0;
    for (const article of res.data) {
      if ((article.positive_reactions_count || 0) < DEVTO.minReactions && label === "latest") continue;
      const item = normalize(article);
      if (!item || seen.has(item.url)) continue;
      seen.add(item.url);
      items.push(item);
      added += 1;
    }
    logger.log(`  dev.to ${label.padEnd(8)}       ${String(added).padStart(3)} items`);
  }

  return {
    items,
    status: {
      id: "devto",
      name: "dev.to",
      items: items.length,
      ok: items.length > 0,
      error: errors.length ? errors.join("; ") : null,
    },
  };
}
