import { LEVEL_ORDER } from "./sections.js";

/**
 * Search, facet and sort helpers for a section page.
 *
 * Everything is pure and operates on the already-ranked list, so "most
 * important" stays the default order the daily job produced.
 */

export function searchText(item) {
  return [
    item.title,
    item.summary,
    item.source,
    item.fullName,
    item.provider,
    item.language,
    item.license,
    ...(item.topics || []),
    ...(item.tags || []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Facet options for the filters that make sense for this kind of content. */
export function buildFacets(items, kind) {
  const counted = (pick) => {
    const counts = new Map();
    for (const item of items) {
      const value = pick(item);
      if (!value) continue;
      counts.set(value, (counts.get(value) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value, count }));
  };

  if (kind === "repo") return { language: counted((item) => item.language) };
  if (kind === "video") return { channel: counted((item) => item.source) };
  if (kind === "course") {
    return {
      level: LEVEL_ORDER.map((level) => ({
        value: level,
        label: level[0].toUpperCase() + level.slice(1),
        count: items.filter((item) => item.level === level).length,
      })).filter((option) => option.count > 0),
      provider: counted((item) => item.provider),
    };
  }
  if (kind === "story") return { tag: counted((item) => topTag(item)) };
  return {};
}

export function applyFilters(items, { query = "", filters = {}, sort = "rank" } = {}) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  const filtered = items.filter((item) => {
    if (filters.source && item.source !== filters.source) return false;
    if (filters.language && item.language !== filters.language) return false;
    if (filters.channel && item.source !== filters.channel) return false;
    if (filters.level && item.level !== filters.level) return false;
    if (filters.provider && item.provider !== filters.provider) return false;
    if (filters.tag && !(item.tags || []).includes(filters.tag)) return false;
    if (terms.length) {
      const haystack = searchText(item);
      if (!terms.every((term) => haystack.includes(term))) return false;
    }
    return true;
  });

  return sortItems(filtered, sort);
}

/**
 * The most specific tag for an item, used as its facet value. Tags are written
 * in a deliberate order by the collector, so the first is the most precise:
 * "esports" before the generic "gaming".
 */
function topTag(item) {
  const tags = item.tags || [];
  return tags[0] || "";
}

export function sortItems(items, sort) {
  const list = [...items];
  switch (sort) {
    case "newest":
      return list.sort((a, b) => timeOf(b.publishedAt || b.pushedAt) - timeOf(a.publishedAt || a.pushedAt));
    case "stars":
      return list.sort((a, b) => (b.stars || 0) - (a.stars || 0));
    case "gained":
      return list.sort((a, b) => (b.starsGained || 0) - (a.starsGained || 0));
    case "views":
      return list.sort((a, b) => (b.views || 0) - (a.views || 0));
    case "level":
      return list.sort(
        (a, b) =>
          LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) ||
          String(a.title).localeCompare(String(b.title)),
      );
    case "title":
      return list.sort((a, b) => String(a.title).localeCompare(String(b.title)));
    case "rank":
    default:
      // The daily job already ordered this list by importance.
      return list;
  }
}

function timeOf(iso) {
  const value = new Date(iso || 0).getTime();
  return Number.isNaN(value) ? 0 : value;
}

export function activeFilterCount(filters = {}) {
  return Object.values(filters).filter(Boolean).length;
}
