import { CATEGORIES, COURSE_MAX_AGE_DAYS, MAX_AGE_DAYS } from "../config.js";
import { rankSection, applyHackerNewsBuzz } from "./rank.js";
import { VIDEO_MAX_AGE_DAYS } from "../sources/youtube.js";
import { daysBetween, dedupeKey, hashId } from "./text.js";

export const CATEGORY_LIMITS = {
  devices: 110,
  semiconductors: 90,
  news: 140,
  games: 90,
  opensource: 150,
  videos: 120,
  dev: 110,
  courses: 60,
};

/** Items with no usable date are kept but flagged and sorted last. */
function dateValue(item) {
  const iso = item.publishedAt || item.pushedAt || item.createdAt || "";
  const time = iso ? new Date(iso).getTime() : Number.NaN;
  return Number.isFinite(time) ? time : 0;
}

function freshnessScore(item, now) {
  const ageDays = Math.max(0, daysBetween(item.publishedAt, now) || 0);
  if (ageDays <= 1) return 1;
  if (ageDays <= 2) return 0.85;
  if (ageDays <= 3) return 0.7;
  if (ageDays <= 5) return 0.55;
  if (ageDays <= 8) return 0.4;
  return 0.25;
}

/** Aggregator posts are less representative than a real newsroom story. */
function sourceFloor(item) {
  if (item.sourceKind === "github" || item.sourceKind === "course") return 0.35;
  if (item.sourceKind === "hackernews") return 0.6;
  if (item.sourceKind === "reddit") return 0.65;
  return 1;
}

/**
 * Assign the hero: highest blended score, one per category so the hero strip
 * represents different sections instead of six AI stories.
 *
 * If nothing scores well, fall back to the newest editorial stories with
 * images rather than surfacing an aggregator link.
 */
function pickHeroes(items, now, perCategory = 1, total = 6) {
  const eligible = items.filter(
    (item) =>
      item.category !== "courses" &&
      item.publishedAt &&
      (item.sourceKind === "rss" ? Boolean(item.image) || (item.categorySignal || 0) >= 1 : (item.categorySignal || 0) >= 1.2),
  );
  const pool = eligible.length >= total ? eligible : items.filter((item) => item.category !== "courses" && item.publishedAt);

  const ranked = [...pool].sort((a, b) => heroScore(b, now) - heroScore(a, now));

  const chosen = [];
  const usedCategories = new Map();
  for (const item of ranked) {
    const count = usedCategories.get(item.category) || 0;
    if (count >= perCategory) continue;
    chosen.push(item);
    usedCategories.set(item.category, count + 1);
    if (chosen.length >= total) break;
  }
  // Top up with categories not represented yet, then anything else.
  for (const item of ranked) {
    if (chosen.length >= total) break;
    if (chosen.includes(item) || usedCategories.has(item.category)) continue;
    chosen.push(item);
    usedCategories.set(item.category, 1);
  }
  for (const item of ranked) {
    if (chosen.length >= total) break;
    if (!chosen.includes(item)) chosen.push(item);
  }
  return chosen.map((item) => item.id);
}

function heroScore(item, now) {
  const engagement = item.stats?.points
    ? Math.min(0.45, Math.log10(item.stats.points + 1) / 4)
    : item.stats?.reactions
      ? Math.min(0.3, Math.log10(item.stats.reactions + 1) / 5)
      : 0;
  const signals = Math.min(1.5, (item.categorySignal || 0) * 0.18);
  return (
    (item.score || 1) * 0.5 * sourceFloor(item) +
    freshnessScore(item, now) * 0.9 +
    engagement +
    signals +
    (item.image ? 0.2 : 0)
  );
}

/**
 * Cap how many items a single source can contribute to a section, so one
 * very chatty feed cannot fill the page. Leftovers are kept as "more from
 * this source" only when the section would otherwise be too small.
 */
function diversify(items, { perSource = 22, maxRun = 2, minSection = 24 } = {}) {
  const counts = new Map();
  const deferredOverflow = [];
  const queue = [];
  for (const item of items) {
    const key = item.sourceId || item.source;
    const used = counts.get(key) || 0;
    if (used >= perSource) {
      deferredOverflow.push(item);
      continue;
    }
    counts.set(key, used + 1);
    queue.push(item);
  }

  // Keep newest-first order, but never show more than `maxRun` consecutive
  // cards from the same publication.
  const out = [];
  let pending = queue;
  while (pending.length) {
    const deferred = [];
    let lastKey = out.length ? out[out.length - 1].sourceId || out[out.length - 1].source : null;
    let run = 0;
    for (let i = out.length - 1; i >= 0; i -= 1) {
      const key = out[i].sourceId || out[i].source;
      if (key !== lastKey) break;
      run += 1;
    }

    for (const item of pending) {
      const key = item.sourceId || item.source;
      if (run >= maxRun && key === lastKey) {
        deferred.push(item);
        continue;
      }
      out.push(item);
      run = key === lastKey ? run + 1 : 1;
      lastKey = key;
    }

    // Nothing could be placed without repeating a source: accept the order
    // rather than dropping stories.
    if (deferred.length === pending.length) {
      out.push(...deferred);
      break;
    }
    pending = deferred;
  }

  if (out.length >= minSection) return out;
  const needed = minSection - out.length;
  return [...out, ...deferredOverflow.slice(0, needed)];
}

/** Merge duplicate stories coming from several feeds. */
export function dedupe(items) {
  const byUrl = new Map();
  const byTitle = new Map();
  const merged = [];
  let dropped = 0;

  for (const item of items) {
    const { urlKey, titleKey } = dedupeKey(item);
    const existing = (urlKey && byUrl.get(urlKey)) || (titleKey && byTitle.get(titleKey));

    if (existing && existing.category === item.category) {
      // Keep the richer/better weighted copy, but merge useful fields.
      const keeper = (item.score || 0) > (existing.score || 0) ? item : existing;
      const other = keeper === item ? existing : item;
      if (!keeper.summary && other.summary) keeper.summary = other.summary;
      if (!keeper.image && other.image) keeper.image = other.image;
      if (!keeper.publishedAt && other.publishedAt) keeper.publishedAt = other.publishedAt;
      // Hacker News interest belongs to the story, not the copy that survived,
      // so carry the points over when an aggregator entry merges into a feed.
      if ((other.hnPoints || 0) > (keeper.hnPoints || 0)) keeper.hnPoints = other.hnPoints;
      if ((other.stats?.points || 0) > (keeper.stats?.points || 0) && other.sourceKind === "hackernews") {
        keeper.stats = { ...(keeper.stats || {}), points: other.stats.points };
      }
      keeper.tags = [...new Set([...(keeper.tags || []), ...(other.tags || [])])].slice(0, 8);
      keeper.alsoOn = [...new Set([...(keeper.alsoOn || []), other.source, ...(other.alsoOn || [])])]
        .filter((name) => name && name !== keeper.source)
        .slice(0, 3);
      if (keeper !== existing) {
        byUrl.set(urlKey, keeper);
        byTitle.set(titleKey, keeper);
        const index = merged.indexOf(existing);
        if (index >= 0) merged[index] = keeper;
      }
      dropped += 1;
      continue;
    }

    merged.push(item);
    if (urlKey) byUrl.set(urlKey, item);
    if (titleKey) byTitle.set(titleKey, item);
  }

  return { items: merged, dropped };
}

export function filterFresh(items, { now = new Date(), maxAgeDays = MAX_AGE_DAYS } = {}) {
  let dropped = 0;
  const kept = [];
  for (const item of items) {
    if (item.category === "courses") {
      kept.push(item);
      continue;
    }
    // Videos use YouTube's own 30-day window, decided in the video collector.
    const allowedAge = item.category === "videos" ? VIDEO_MAX_AGE_DAYS : maxAgeDays;
    if (!item.publishedAt) {
      // Undated items are unusable for a "daily" site beyond a week.
      item.dateEstimated = true;
      item.publishedAt = now.toISOString();
      kept.push(item);
      continue;
    }
    if (daysBetween(item.publishedAt, now) > allowedAge) {
      dropped += 1;
      continue;
    }
    if (new Date(item.publishedAt).getTime() > now.getTime() + 86400000) {
      // Future-dated by more than a day: clamp instead of dropping.
      item.publishedAt = now.toISOString();
    }
    kept.push(item);
  }
  return { items: kept, dropped };
}

export function sortNewestFirst(items) {
  return [...items].sort((a, b) => {
    // Research preprints are valuable but should not lead a news section.
    const aPaper = (a.tags || []).includes("paper") ? 1 : 0;
    const bPaper = (b.tags || []).includes("paper") ? 1 : 0;
    if (aPaper !== bPaper) return aPaper - bPaper;
    const diff = dateValue(b) - dateValue(a);
    if (diff !== 0) return diff;
    return (b.score || 0) - (a.score || 0);
  });
}

/**
 * Keep a section from being dominated by one genre. Currently used for arXiv
 * preprints, which are frequent and would otherwise fill Tech News.
 */
function capGenre(items, tag, limit) {
  let count = 0;
  return items.filter((item) => {
    if (!(item.tags || []).includes(tag)) return true;
    count += 1;
    return count <= limit;
  });
}

/**
 * Build the final payload.
 *
 * Each section keeps its full list for the section page. Ranking decides the
 * order, and the head of that list becomes the homepage preview, so the
 * homepage only ever shows what scored highest.
 *
 * Output shape:
 *   sections[id]        full list, ranked
 *   sections[id].home   top `homeCount` items (a slice of the same list)
 *   hero                1 lead + runner-ups, one per section where possible
 */
export function buildFeed(allItems, { now = new Date(), sourceStatuses = [], generatedInMs = 0 } = {}) {
  const { items: fresh, dropped: staleDropped } = filterFresh(allItems, { now });
  const { items: unique, dropped: duplicatesDropped } = dedupe(fresh);

  // Give stories their Hacker News interest before ranking.
  const buzzMatches = applyHackerNewsBuzz(unique);

  const byCategory = new Map();
  for (const item of unique) {
    const category = CATEGORIES.some((entry) => entry.id === item.category) ? item.category : "news";
    if (!byCategory.has(category)) byCategory.set(category, []);
    byCategory.get(category).push({ ...item, category });
  }

  const sections = {};
  let kept = 0;
  let cappedDropped = 0;

  for (const category of CATEGORIES) {
    const limit = CATEGORY_LIMITS[category.id] || 100;
    const raw = byCategory.get(category.id) || [];

    // Rank first: importance decides the order of the section page.
    const ranked = rankSection(raw, category.id, now);

    // Preprints are capped before the section limit so they cannot dominate.
    const deduped = capGenre(ranked, "paper", category.id === "news" ? 14 : 10);
    const capped = deduped.slice(0, limit);
    cappedDropped += Math.max(0, raw.length - capped.length);
    kept += capped.length;

    const withSection = capped.map((item) => ({ ...item, section: category.id }));
    sections[category.id] = withSection;
  }

  // Hero: the single biggest story overall, then one per section for breadth.
  const hero = pickRankedHeroes(sections, now);

  const languages = new Map();
  const providers = new Map();
  const tags = new Map();
  for (const item of sections.opensource || []) {
    if (item.language) languages.set(item.language, (languages.get(item.language) || 0) + 1);
  }
  for (const item of sections.courses || []) {
    if (item.provider) providers.set(item.provider, (providers.get(item.provider) || 0) + 1);
  }
  for (const section of Object.values(sections)) {
    for (const item of section) {
      for (const tag of item.tags || []) tags.set(tag, (tags.get(tag) || 0) + 1);
    }
  }

  const topList = (map, limit = 24) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([value, count]) => ({ value, count }));

  return {
    generatedAt: now.toISOString(),
    day: now.toISOString().slice(0, 10),
    generatedInMs,
    hero,
    totals: {
      kept,
      collected: allItems.length,
      staleDropped,
      duplicatesDropped,
      cappedDropped,
      buzzMatches,
      sections: Object.fromEntries(Object.entries(sections).map(([key, value]) => [key, value.length])),
    },
    facets: {
      sources: [...new Set(Object.values(sections).flat().map((item) => item.source))].sort(),
      languages: topList(languages, 40),
      providers: topList(providers, 40),
      tags: topList(tags, 40),
      levels: ["beginner", "intermediate", "advanced"],
    },
    sources: sourceStatuses.map((status) => ({ ...status, error: status.error || null })),
    categories: CATEGORIES,
    sections,
  };
}

/**
 * Homepage hero: the highest-ranked story overall as the lead, then the best
 * item from other sections so the strip is not six versions of one topic.
 */
function pickRankedHeroes(sections, now, total = 5) {
  const candidates = Object.entries(sections)
    .filter(([id]) => id !== "courses")
    .flatMap(([id, items]) => items.slice(0, 4).map((item) => ({ ...item, section: id })));

  if (!candidates.length) return [];

  const sorted = [...candidates].sort((a, b) => heroStrength(b, now) - heroStrength(a, now));
  const chosen = [];

  // Lead story: the single strongest, preferring one with an image so the
  // large hero block does not open with an empty box.
  const lead = sorted.find((item) => item.image) || sorted[0];
  if (lead) chosen.push(lead);

  const usedSections = new Set([lead?.section]);
  const usedIds = new Set([lead?.id]);

  // Runner-ups: one per section first, for breadth.
  for (const item of sorted) {
    if (chosen.length >= total) break;
    if (usedIds.has(item.id) || usedSections.has(item.section)) continue;
    chosen.push(item);
    usedIds.add(item.id);
    usedSections.add(item.section);
  }
  // Then anything else strong enough to fill the strip.
  for (const item of sorted) {
    if (chosen.length >= total) break;
    if (usedIds.has(item.id)) continue;
    chosen.push(item);
    usedIds.add(item.id);
  }

  return chosen;
}

/**
 * Cross-section comparison for the hero. Sections are ranked on different
 * scales, so this normalises each item against its own section leader and
 * adds a small section weight for editorial balance.
 */
function heroStrength(item, now) {
  const weight = HERO_SECTION_WEIGHT[item.section] ?? 1;
  const base = Math.min(1, item.rank || 0);
  const freshness = freshnessScore(item, now) * 0.25;
  const picture = item.image ? 0.1 : 0;
  const buzz = item.rankParts?.hnPoints ? Math.min(0.2, Math.log10(item.rankParts.hnPoints + 1) / 25) : 0;
  return base * weight + freshness + picture + buzz;
}

const HERO_SECTION_WEIGHT = {
  news: 1.0,
  devices: 0.98,
  semiconductors: 1.0,
  games: 0.94,
  opensource: 0.95,
  videos: 0.96,
  dev: 0.9,
};

/** How many items each homepage block shows. */
export const HOME_COUNT = 5;

/** The publisher key used for spread decisions. */
function sourceKeyOf(item) {
  return item.sourceId || item.source || "";
}

/**
 * Keep rank order, but stop one publisher owning the whole preview.
 *
 * Ranking decides importance; this only decides presentation order, and it
 * always takes the highest-ranked remaining item that still fits the cap. So a
 * single very active feed (Hacker News on a busy day) cannot fill the block,
 * while its genuinely biggest stories still come first.
 *
 * The cap relaxes only when nothing else is left, so items are never dropped.
 */
function spreadRanking(items, { maxPerSource = 2 } = {}) {
  if (items.length < 3) return [...items];

  const remaining = [...items];
  const counts = new Map();
  const out = [];

  while (remaining.length) {
    let picked = 0;
    for (let index = 0; index < remaining.length; index += 1) {
      const key = sourceKeyOf(remaining[index]);
      if ((counts.get(key) || 0) < maxPerSource) {
        picked = index;
        break;
      }
    }

    const [item] = remaining.splice(picked, 1);
    const key = sourceKeyOf(item);
    counts.set(key, (counts.get(key) || 0) + 1);
    out.push(item);
  }

  return out;
}

/** Sections where one publisher could otherwise dominate the top. */
const SPREAD_SECTIONS = new Set(["news", "devices", "semiconductors", "games", "dev"]);

/**
 * The homepage preview for one section.
 *
 * The section page keeps the plain rank order, so "Most important" means
 * exactly that there. The homepage block is reordered only enough to stop one
 * publisher filling it, always taking the highest-ranked item that still fits
 * a per-publisher cap. Items are never dropped, only moved.
 */
export function homePreview(items, sectionId, count = HOME_COUNT) {
  if (items.length <= count) return [...items];
  if (!SPREAD_SECTIONS.has(sectionId)) return items.slice(0, count);

  // Walk the ranked list in order and take the best item that does not push a
  // publisher past the cap, so the block shows breadth without reordering it.
  const picked = [];
  const counts = new Map();
  const stragglers = [];

  for (const item of items) {
    if (picked.length >= count) break;
    const key = sourceKeyOf(item);
    if ((counts.get(key) || 0) >= 2) {
      stragglers.push(item);
      continue;
    }
    counts.set(key, (counts.get(key) || 0) + 1);
    picked.push(item);
  }

  // Not enough variety today: fill the rest with the next best stories rather
  // than showing a short block, preferring outlets that are still rare here.
  stragglers.sort((a, b) => {
    const diff = (counts.get(sourceKeyOf(a)) || 0) - (counts.get(sourceKeyOf(b)) || 0);
    return diff !== 0 ? diff : (b.rank || 0) - (a.rank || 0);
  });
  for (const item of stragglers) {
    if (picked.length >= count) break;
    picked.push(item);
  }

  return picked;
}

export { dateValue, freshnessScore, diversify, spreadRanking };
