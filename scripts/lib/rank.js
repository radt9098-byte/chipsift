/**
 * Importance ranking.
 *
 * Every item gets a `rank` score, and each section is sorted by it. The
 * homepage shows only the head of that sorted list, so the score decides what
 * a visitor sees first.
 *
 * The formulas per section:
 *   news / devices / semiconductors / dev
 *       how many different sources cover the same story
 *     + how recent the story is
 *     + Hacker News points when the story is also on Hacker News
 *   opensource (GitHub)
 *       stars gained in the last 7 days + total stars (log scaled) + recency
 *   videos
 *       recency + view count (computed in sources/youtube.js)
 *   courses
 *       manually marked `featured` in data/courses.json
 */
import { daysBetween, youtubeIdOf } from "./text.js";

/** Recency decays from 1.0 today towards 0 over roughly two weeks. */
export function recencyScore(publishedAt, now = new Date(), { halfLifeDays = 4 } = {}) {
  const age = daysBetween(publishedAt, now);
  if (!Number.isFinite(age)) return 0;
  const clamped = Math.max(0, age);
  return Math.exp((-Math.LN2 * clamped) / halfLifeDays);
}

/**
 * How many distinct publishers carried the same story. `alsoOn` is filled by
 * dedupe(); the item's own source counts as the first publisher.
 */
export function coverageCount(item) {
  const publishers = new Set();
  if (item.source) publishers.add(String(item.source).toLowerCase());
  for (const name of item.alsoOn || []) {
    if (name) publishers.add(String(name).toLowerCase());
  }
  // An aggregator is a witness, not a publisher: HN points are scored
  // separately so one HN thread cannot fake "three outlets covered this".
  // Drop a Hacker News/Reddit entry from the publisher count.
  for (const aggregator of ["hacker news", "reddit"]) publishers.delete(aggregator);
  return Math.max(1, publishers.size);
}

function hnPoints(item) {
  if (item.sourceKind === "hackernews") return item.stats?.points || 0;
  return item.hnPoints || 0;
}

/**
 * Score a news-style story. Range is roughly 0..3, higher is more important.
 */
export function rankStory(item, now = new Date()) {
  const coverage = coverageCount(item);
  // 1 publisher = 0, each extra independent outlet adds 0.55 (capped at 4).
  const coverageScore = Math.min(4, coverage - 1) * 0.55;
  const recency = recencyScore(item.publishedAt, now) * 0.85;

  // Hacker News interest: ~10k points is the practical ceiling, log scaled.
  const points = hnPoints(item);
  const hn = points > 0 ? Math.min(0.7, Math.log10(points + 1) / 5) : 0;

  // A story with a picture and a real summary reads better on the homepage.
  const presentation = (item.image ? 0.12 : 0) + (item.summary && item.summary.length > 60 ? 0.08 : 0);

  // Research preprints are useful but never the day's biggest news.
  const preprint = (item.tags || []).includes("paper") ? -0.35 : 0;

  // Editorial weight is a small nudge, not a ranking of its own.
  const editorial = Math.min(0.15, ((item.score || 1) - 1) * 0.15);

  const total = coverageScore + recency + hn + presentation + preprint + editorial;
  return {
    rank: Math.round(total * 1000) / 1000,
    rankParts: {
      coverage,
      coverageScore: Math.round(coverageScore * 1000) / 1000,
      recency: Math.round(recency * 1000) / 1000,
      hnPoints: points,
      hn: Math.round(hn * 1000) / 1000,
      presentation: Math.round(presentation * 1000) / 1000,
      preprint,
      editorial: Math.round(editorial * 1000) / 1000,
    },
  };
}

/**
 * Score a GitHub repository: stars gained this week matter most, total stars
 * break ties, recency of activity keeps it current.
 */
export function rankRepo(item, now = new Date()) {
  const gained = item.starsGained;
  const gainedValue = Number.isFinite(gained) ? gained : item.isNew ? item.stars || 0 : 0;

  // log10 so 500 new stars beats 50 but neither hides a 20-star gem entirely.
  const growth = Math.min(1.5, Math.log10(gainedValue + 1) / 2.4);
  const total = Math.min(1.0, Math.log10((item.stars || 0) + 1) / 6);
  const active = recencyScore(item.pushedAt || item.publishedAt, now, { halfLifeDays: 10 }) * 0.25;
  const isNew = item.isNew ? 0.12 : 0;

  const rank = growth * 1.35 + total * 0.9 + active + isNew;
  return {
    rank: Math.round(rank * 1000) / 1000,
    rankParts: {
      starsGained: gainedValue,
      growth: Math.round(growth * 1000) / 1000,
      total: Math.round(total * 1000) / 1000,
      active: Math.round(active * 1000) / 1000,
      isNew,
    },
  };
}

/**
 * Courses are hand-curated, so importance is editorial: `featured: true` in
 * data/courses.json puts them first, then level (beginner first) and whether
 * the link currently resolves.
 */
export function rankCourse(item) {
  const featured = item.featured ? 1 : 0;
  const linkOk = item.linkOk === false ? -0.35 : 0.1;
  const levelBonus = item.level === "beginner" ? 0.25 : item.level === "intermediate" ? 0.15 : 0.05;
  const topics = (item.topics || []).length ? 0.05 : 0;

  const rank = featured * 2 + linkOk + levelBonus + topics;
  return {
    rank: Math.round(rank * 1000) / 1000,
    rankParts: { featured, linkOk, level: item.level, levelBonus },
  };
}

/** Dispatch to the right formula for a section. */
export function rankItem(item, sectionId, now = new Date()) {
  if (sectionId === "opensource") return rankRepo(item, now);
  if (sectionId === "courses") return rankCourse(item);
  if (sectionId === "videos") {
    return { rank: item.videoScore || 0, rankParts: { videoScore: item.videoScore || 0, views: item.views || 0 } };
  }
  return rankStory(item, now);
}

/**
 * Apply ranking to every item in a section and return a new sorted list.
 * Ties fall back to newest first so the order is always deterministic.
 */
export function rankSection(items, sectionId, now = new Date()) {
  const scored = items.map((item) => {
    const { rank, rankParts } = rankItem(item, sectionId, now);
    return { ...item, rank, rankParts };
  });

  scored.sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    const aTime = new Date(a.publishedAt || a.pushedAt || 0).getTime() || 0;
    const bTime = new Date(b.publishedAt || b.pushedAt || 0).getTime() || 0;
    return bTime - aTime;
  });

  return scored;
}

/**
 * Mark stories that Hacker News also covered, so the story ranking can give
 * them the HN points boost.
 *
 * Matches on the normalised URL first, then falls back to comparing titles:
 * an outlet often publishes the same story as HN with the same headline, and
 * HN frequently links a different page of the same article.
 */
export function applyHackerNewsBuzz(items) {
  const byUrl = new Map();
  const byTitle = new Map();

  for (const item of items) {
    if (item.sourceKind !== "hackernews") continue;
    const points = item.stats?.points || 0;
    const urlKey = urlKeyOf(item.url);
    if (urlKey) {
      if (!byUrl.has(urlKey) || byUrl.get(urlKey) < points) byUrl.set(urlKey, points);
    }
    const titleKey = titleKeyOf(item.title);
    if (titleKey) {
      if (!byTitle.has(titleKey) || byTitle.get(titleKey) < points) byTitle.set(titleKey, points);
    }
  }

  let matched = 0;
  for (const item of items) {
    if (item.sourceKind === "hackernews") continue;

    let points = byUrl.get(urlKeyOf(item.url)) || 0;
    if (!points) {
      // Same headline on a different URL is the usual case for a syndicated
      // story. Require a near-exact title match so unrelated posts do not
      // pick up points from a lookalike headline.
      points = byTitle.get(titleKeyOf(item.title)) || 0;
    }
    if (!points) {
      points = nearTitleMatch(item.title, byTitle);
    }

    if (points) {
      item.hnPoints = points;
      matched += 1;
    }
  }
  return matched;
}

function urlKeyOf(url = "") {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    if (/(^|\.)youtube\.com$/.test(host) || host === "youtu.be") {
      const id = youtubeIdOf(url);
      if (id) return `youtube.com/watch?v=${id}`;
    }
    return `${host}${path}`;
  } catch {
    return "";
  }
}

/** Words that carry no meaning for matching two headlines. */
const STOP_WORDS = new Set([
  "the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "is", "are",
  "was", "were", "with", "at", "by", "from", "as", "its", "it", "this", "that",
  "new", "now", "how", "why", "what", "you", "your", "we", "our", "his", "her",
]);

function titleKeyOf(title = "") {
  return String(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titleWords(title = "") {
  return new Set(
    titleKeyOf(title)
      .split(" ")
      .filter((word) => word.length > 2 && !STOP_WORDS.has(word)),
  );
}

/** Share of meaningful words in common, requiring a strong overlap. */
function nearTitleMatch(title, byTitle) {
  const words = titleWords(title);
  if (words.size < 4) return 0;

  for (const [candidate, points] of byTitle) {
    const other = titleWords(candidate);
    if (!other.size) continue;
    let shared = 0;
    for (const word of words) if (other.has(word)) shared += 1;
    const overlap = shared / Math.max(words.size, other.size);
    if (overlap >= 0.8) return points;
  }
  return 0;
}
