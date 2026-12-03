#!/usr/bin/env node
/**
 * ChipSift daily collector.
 *
 * Writes plain JSON into public/data/ so the React site can be a static
 * build. Designed to be run by .github/workflows/daily-update.yml, but you
 * can run it locally with `npm run fetch`.
 *
 * Output files (all committed by the daily job):
 *   feed.json              full dataset, every section
 *   home.json              what the homepage needs (hero + top 5 per section)
 *   <section>.json         full list for one section page
 *   home-<section>.json    top 5 for one section, used by the homepage
 *   github-history.json    star measurements for "+stars this week"
 *
 * Guarantees:
 *   - One failing source never fails the job. Each is isolated in try/catch
 *     and reported in meta.sources.
 *   - The previous good dataset is kept if a run collects nothing at all.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { collectRss } from "./sources/rss.js";
import { collectHackerNews } from "./sources/hackernews.js";
import { collectGithub, applyStarHistory } from "./sources/github.js";
import { collectDevto } from "./sources/devto.js";
import { collectReddit } from "./sources/reddit.js";
import { collectVideos } from "./sources/youtube.js";
import { loadCourses } from "./sources/courses.js";
import { buildFeed, HOME_COUNT, homePreview } from "./lib/aggregate.js";
import { isoDay } from "./lib/text.js";

const ROOT = path.resolve(process.cwd());
const OUT_DIR = path.join(ROOT, "public", "data");
const FEED_FILE = path.join(OUT_DIR, "feed.json");
const HOME_FILE = path.join(OUT_DIR, "home.json");
const HISTORY_FILE = path.join(OUT_DIR, "github-history.json");

/** Sections that get their own page and their own pair of files. */
const PAGE_SECTIONS = ["devices", "semiconductors", "news", "games", "opensource", "videos", "dev", "courses"];

/**
 * Homepage block order, exactly as specified. The UI reads this order from
 * src/lib/sections.js, but writing home.json in the same order keeps the data
 * file readable on its own.
 */
const HOME_ORDER = ["news", "devices", "semiconductors", "games", "opensource", "videos", "dev", "courses"];

const startedAt = Date.now();
const log = (...args) => console.log(...args);
const warn = (...args) => console.warn(...args);

async function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tmp, file);
}

async function runSource(name, fn, logger) {
  const start = Date.now();
  try {
    const result = await fn();
    return { name, ...result, ms: Date.now() - start, failed: false };
  } catch (error) {
    logger.error(`  ${name} FAILED: ${error.stack || error.message}`);
    return {
      name,
      items: [],
      status: { id: name, name, items: 0, ok: false, error: error.message },
      ms: Date.now() - start,
      failed: true,
    };
  }
}

async function main() {
  log(`ChipSift fetch starting ${new Date().toISOString()}`);
  log(`GitHub token: ${process.env.GITHUB_TOKEN ? "present" : "absent (lower rate limit)"}`);
  await mkdir(OUT_DIR, { recursive: true });

  const collectors = [
    runSource("rss", () => collectRss({ logger: console }), console),
    runSource("hackernews", () => collectHackerNews({ logger: console }), console),
    runSource("github", () => collectGithub({ logger: console }), console),
    runSource("devto", () => collectDevto({ logger: console }), console),
    runSource("reddit", () => collectReddit({ logger: console }), console),
    runSource("videos", () => collectVideos({ logger: console }), console),
    runSource("courses", () => loadCourses({ logger: console }), console),
  ];

  const settled = await Promise.all(collectors);
  const allItems = settled
    .flatMap((result) => result.items || [])
    .filter((item) => item && item.url && item.title);

  // GitHub star growth needs a small local history committed with the data.
  const historyFile = await readJsonSafe(HISTORY_FILE, {});
  const { items: withHistory, history } = applyStarHistory(allItems, historyFile);

  // Collect every source report, including per-channel YouTube rows.
  const statuses = settled.flatMap((result) => {
    if (result.name === "rss" && Array.isArray(result.statuses)) return result.statuses;
    if (result.name === "reddit" && Array.isArray(result.statuses)) return result.statuses;
    if (result.name === "videos") {
      const rows = [result.status, ...(result.statuses || [])].filter(Boolean);
      return rows;
    }
    return result.status ? [result.status] : [];
  });

  const videoChannels = settled.find((result) => result.name === "videos")?.channels || [];
  const failures = settled.filter((result) => result.failed);
  const emptySources = statuses.filter((status) => status.ok === false);

  const feed = buildFeed(withHistory, {
    now: new Date(),
    sourceStatuses: statuses,
    generatedInMs: Date.now() - startedAt,
  });

  // Refuse to overwrite a good dataset with an empty one.
  if (feed.totals.kept === 0) {
    const previous = await readJsonSafe(FEED_FILE, null);
    if (previous?.totals?.kept > 0) {
      warn("No items collected this run; keeping the previous feed.json untouched.");
      process.exitCode = 1;
      return;
    }
  }

  const githubStatus = statuses.find((status) => status.id === "github");
  const videoStatus = statuses.find((status) => status.id === "videos");

  feed.meta = {
    version: 2,
    generatedAt: feed.generatedAt,
    day: isoDay(),
    durationMs: Date.now() - startedAt,
    homeCount: HOME_COUNT,
    failures: failures.map((result) => ({ name: result.name, error: result.error })),
    skippedSources: emptySources.map((status) => ({ id: status.id, name: status.name, error: status.error })),
    githubAuthenticated: Boolean(githubStatus?.authenticated),
    videoChannels: videoChannels,
    stats: {
      fetched: allItems.length,
      kept: feed.totals.kept,
      duplicatesDropped: feed.totals.duplicatesDropped,
      staleDropped: feed.totals.staleDropped,
      buzzMatches: feed.totals.buzzMatches,
    },
  };

  // The homepage payload carries only what the homepage renders.
  const home = {
    generatedAt: feed.generatedAt,
    meta: feed.meta,
    hero: feed.hero,
    totals: feed.totals,
    categories: feed.categories,
    sources: feed.sources,
    sections: Object.fromEntries(
      HOME_ORDER.map((id) => [id, homePreview(feed.sections[id] || [], id)]),
    ),
    counts: Object.fromEntries(
      PAGE_SECTIONS.map((id) => [id, (feed.sections[id] || []).length]),
    ),
  };

  const written = [];
  await writeJson(FEED_FILE, feed);
  written.push(["feed.json", feed]);

  await writeJson(HOME_FILE, home);
  written.push(["home.json", home]);

  for (const id of PAGE_SECTIONS) {
    const items = feed.sections[id] || [];

    // Full section page payload: only this section's items plus shared meta.
    const sectionFile = {
      generatedAt: feed.generatedAt,
      section: id,
      meta: { version: 2, generatedAt: feed.generatedAt, day: feed.meta.day },
      facets: feed.facets,
      items,
    };
    await writeJson(path.join(OUT_DIR, `${id}.json`), sectionFile);
    written.push([`${id}.json`, sectionFile]);

    // Homepage slice for the same section. Same ordering as home.json so the
    // two files can never disagree.
    const homeSlice = {
      generatedAt: feed.generatedAt,
      section: id,
      items: homePreview(items, id),
      total: items.length,
    };
    await writeJson(path.join(OUT_DIR, `home-${id}.json`), homeSlice);
    written.push([`home-${id}.json`, homeSlice]);
  }

  await writeJson(HISTORY_FILE, history);

  const kb = (value) => Math.round(Buffer.byteLength(JSON.stringify(value)) / 1024);
  log("");
  log(`Wrote ${written.length + 1} files into ${path.relative(ROOT, OUT_DIR) || "."}`);
  log(`  items kept:  ${feed.totals.kept}  (collected ${allItems.length})`);
  log(`  duplicates:  ${feed.totals.duplicatesDropped}`);
  log(`  too old:     ${feed.totals.staleDropped}`);
  log(`  buzz match:  ${feed.totals.buzzMatches} stories also on Hacker News`);
  log(`  sections:    ${JSON.stringify(feed.totals.sections)}`);
  log(`  home size:   ${kb(home)} KB   full feed: ${kb(feed)} KB`);
  log(`  duration:    ${feed.meta.durationMs} ms`);
  if (videoStatus) {
    log(`  videos:      ${videoStatus.items} from ${videoStatus.channels}/${videoStatus.channelTotal} channels`);
  }
  if (emptySources.length) {
    log(`  degraded:    ${emptySources.map((status) => status.id).join(", ")}`);
  }
  log("");
  log("Top of the homepage:");
  for (const item of feed.hero) {
    log(`  [${item.section}] ${item.title.slice(0, 66)}`);
  }
}

main().catch((error) => {
  console.error("fatal:", error);
  process.exitCode = 1;
});
