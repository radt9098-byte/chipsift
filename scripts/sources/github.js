import { GITHUB, GITHUB_QUERIES } from "../config.js";
import { fetchJson, sleep } from "../lib/http.js";
import { hashId, isoDay, truncate } from "../lib/text.js";
import { extractTags } from "../lib/classify.js";

const API = "https://api.github.com/search/repositories";
const DAY = 86400000;

const TOPIC_LABELS = {
  ai: "ai",
  ml: "machine-learning",
  embedded: "embedded",
  electronics: "electronics",
  "game-development": "gamedev",
  security: "security",
  web: "web",
  android: "mobile",
};

function daysAgo(days) {
  return isoDay(new Date(Date.now() - days * DAY));
}

function buildQuery(template) {
  return template
    .replaceAll("{date}", daysAgo(GITHUB.newRepoDays))
    .replaceAll("{stars}", String(GITHUB.minStarsNew))
    .replaceAll("{activeStars}", String(GITHUB.minStarsActive));
}

function scoreForStars(stars, ageDays, isNew) {
  // Log scale so a 40k-star project is not the only thing that ever shows.
  const base = Math.log10((stars || 0) + 1) / 5; // 0..1 around 100k
  const freshness = isNew ? 0.35 : 0.1;
  const recency = ageDays <= 7 ? 0.15 : 0;
  return Math.round((base + freshness + recency) * 100) / 100;
}

/**
 * Fetch several GitHub searches. Uses GITHUB_TOKEN when provided to stay under
 * the 30 requests/minute authenticated limit (10/minute anonymous).
 */
export async function collectGithub({ token = process.env.GITHUB_TOKEN, logger = console } = {}) {
  const headers = {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
  };
  if (token) headers.authorization = `Bearer ${token}`;

  const delay = token ? GITHUB.delayMsWithToken : GITHUB.delayMsWithoutToken;
  const repos = new Map();
  const errors = [];
  let requests = 0;
  let rateRemaining = null;

  for (const query of GITHUB_QUERIES) {
    const q = buildQuery(query.q);
    const params = new URLSearchParams({
      q,
      sort: query.sort || "stars",
      order: "desc",
      per_page: String(GITHUB.perQuery),
    });

    if (requests > 0) await sleep(delay);
    requests += 1;

    const res = await fetchJson(`${API}?${params}`, { headers, timeout: 25000, retries: 1 });
    if (!res.ok) {
      const reason = res.data?.message || res.error || `HTTP ${res.status}`;
      errors.push(`${query.id}: ${reason}`);
      logger.warn(`  github ${query.id.padEnd(16)} FAILED  ${reason}`);
      // Back off harder when rate limited.
      if (res.status === 403 || res.status === 429) await sleep(delay * 3);
      continue;
    }

    rateRemaining = res.data?.rate?.remaining ?? rateRemaining;
    const items = Array.isArray(res.data?.items) ? res.data.items : [];
    let added = 0;
    for (const repo of items) {
      if (!repo.full_name || repo.fork) continue;
      const ageDays = Math.max(0, (Date.now() - new Date(repo.created_at).getTime()) / DAY);
      const isNew = ageDays <= GITHUB.newRepoDays;
      if (isNew && (repo.stargazers_count || 0) < GITHUB.minStarsNew) continue;
      if (!isNew && (repo.stargazers_count || 0) < GITHUB.minStarsActive) continue;

      const existing = repos.get(repo.full_name);
      const tags = new Set(existing?.tags || []);
      for (const topic of repo.topics || []) if (TOPIC_LABELS[topic]) tags.add(TOPIC_LABELS[topic]);
      if (query.label) tags.add(query.id);
      if (isNew) tags.add("new");
      const language = repo.language || (repo.topics || []).includes("rust") ? repo.language : repo.language;

      repos.set(repo.full_name, {
        id: hashId(`gh-${repo.full_name}`),
        fullName: repo.full_name,
        title: repo.full_name,
        url: repo.html_url,
        source: "GitHub",
        sourceId: "github",
        sourceKind: "github",
        summary: truncate(repo.description || "No description provided.", 220),
        image: repo.owner?.avatar_url || "",
        publishedAt: repo.pushed_at || repo.created_at,
        createdAt: repo.created_at,
        pushedAt: repo.pushed_at,
        updatedAt: repo.updated_at,
        category: "opensource",
        tags: [...tags].slice(0, 8),
        language: repo.language || "Unknown",
        topics: (repo.topics || []).slice(0, 8),
        stars: repo.stargazers_count || 0,
        forks: repo.forks_count || 0,
        openIssues: repo.open_issues_count || 0,
        license: repo.license?.spdx_id || repo.license?.name || "",
        homepage: repo.homepage || "",
        isNew,
        ageDays: Math.round(ageDays),
        score: scoreForStars(repo.stargazers_count, ageDays, isNew),
        site: "https://github.com",
        stats: { stars: repo.stargazers_count || 0, forks: repo.forks_count || 0 },
      });
      added += 1;
    }
    logger.log(`  github ${query.id.padEnd(16)} ${String(added).padStart(3)} new  (total ${repos.size})`);
  }

  const items = [...repos.values()];
  return {
    items,
    status: {
      id: "github",
      name: "GitHub",
      items: items.length,
      ok: items.length > 0,
      error: errors.length ? errors.join("; ") : null,
      authenticated: Boolean(token),
      remaining: rateRemaining,
      queries: GITHUB_QUERIES.length,
    },
  };
}

/**
 * Star growth uses a local history file the daily job commits alongside the
 * data, so "+stars this week" is a real measurement after a few runs.
 */
export function applyStarHistory(items, history = {}, now = new Date()) {
  const today = isoDay(now);
  const windowStart = new Date(now.getTime() - 7 * DAY).toISOString().slice(0, 10);
  const nextHistory = { ...history };

  for (const item of items) {
    if (item.sourceKind !== "github") continue;
    const key = item.fullName;
    const series = { ...(nextHistory[key] || {}) };
    series[today] = item.stars;

    // Keep only the last 30 days of points.
    const cutoff = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
    for (const day of Object.keys(series)) if (day < cutoff) delete series[day];
    nextHistory[key] = series;

    const priorDays = Object.keys(series)
      .filter((day) => day < today)
      .sort();
    let baseline = null;
    for (const day of priorDays) {
      if (day >= windowStart) {
        baseline = series[day];
        break;
      }
    }
    // Brand new repos have no baseline: all their stars arrived this week.
    if (baseline === null && item.isNew) baseline = 0;

    item.starsGained = baseline === null ? null : Math.max(0, item.stars - baseline);
    item.starsGainedMeasured = baseline !== null;
    item.historyDays = priorDays.length;
  }

  pruneHistory(nextHistory, now);
  return { items, history: nextHistory };
}

function pruneHistory(history, now) {
  const cutoff = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
  for (const key of Object.keys(history)) {
    const series = history[key];
    for (const day of Object.keys(series)) if (day < cutoff) delete series[day];
    if (!Object.keys(series).length) delete history[key];
  }
  // Bound the file size.
  const keys = Object.keys(history);
  if (keys.length > 800) {
    const sorted = keys.sort((a, b) => {
      const aLatest = Object.keys(history[a]).sort().pop() || "";
      const bLatest = Object.keys(history[b]).sort().pop() || "";
      return bLatest.localeCompare(aLatest);
    });
    for (const key of sorted.slice(800)) delete history[key];
  }
}
