import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { COURSE_MAX_AGE_DAYS } from "../config.js";
import { fetchText } from "../lib/http.js";
import { courseTopics } from "../lib/classify.js";
import { hashId, slugify, isoDay } from "../lib/text.js";

const ROOT = path.resolve(process.cwd());
const COURSES_FILE = path.join(ROOT, "data", "courses.json");
const LINKS_FILE = path.join(ROOT, "public", "data", "course-links.json");

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * Level ordering used by the UI filters.
 */
const LEVELS = ["beginner", "intermediate", "advanced"];

export async function loadCourses({ logger = console } = {}) {
  const raw = await readJson(COURSES_FILE, null);
  if (!Array.isArray(raw)) {
    logger.warn("  courses                   data/courses.json missing or invalid; section will be empty");
    return { items: [], status: { id: "courses", name: "Courses", items: 0, ok: false, error: "courses.json unreadable" } };
  }

  const links = await readJson(LINKS_FILE, {});
  const today = new Date();

  const items = raw
    .filter((course) => course && course.id && course.title && course.url)
    .map((course) => {
      const linkState = links[course.id] || {};
      const verifiedAt = linkState.checkedAt || "";
      const updatedAt = course.updatedAt || course.addedAt || "2026-01-01";
      const topics = courseTopics(course);
      const level = LEVELS.includes(String(course.level || "").toLowerCase())
        ? String(course.level).toLowerCase()
        : "beginner";

      return {
        id: course.id || slugify(course.title),
        title: course.title,
        url: course.url,
        source: course.provider || "Free course",
        sourceId: "courses",
        sourceKind: "course",
        summary: course.summary || "",
        image: "",
        // publishedAt drives age filtering and "newest first"; latest check wins.
        publishedAt: linkState.checkedAt || toIso(updatedAt),
        addedAt: toIso(updatedAt),
        lastCheckedAt: verifiedAt,
        category: "courses",
        tags: topics,
        topics,
        level,
        provider: course.provider || "Unknown",
        durationHours: course.durationHours ?? null,
        certificate: Boolean(course.certificate),
        free: course.free !== false,
        featured: Boolean(course.featured),
        auditNote: course.auditNote || "",
        linkOk: linkState.ok === undefined ? null : Boolean(linkState.ok),
        linkStatus: linkState.status || null,
        score: 1,
        site: new URL(course.url).origin,
      };
    })
    .sort((a, b) => {
      const byLevel = LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level);
      if (byLevel !== 0) return byLevel;
      return a.title.localeCompare(b.title);
    });

  logger.log(`  courses                   ${String(items.length).padStart(3)} items`);
  return {
    items,
    status: { id: "courses", name: "Free courses", items: items.length, ok: items.length > 0, error: null },
  };
}

function toIso(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

/**
 * Daily link check. Uses HEAD first and falls back to GET; anything that
 * needs JavaScript still counts as reachable when the server answers.
 */
export async function checkCourseLinks({ concurrency = 5, logger = console } = {}) {
  const raw = await readJson(COURSES_FILE, []);
  const previous = await readJson(LINKS_FILE, {});
  const results = {};
  let broken = 0;
  let checked = 0;

  const queue = Array.isArray(raw) ? raw : [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (cursor < queue.length) {
      const course = queue[cursor++];
      if (!course?.url || !course?.id) continue;
      checked += 1;
      let status = 0;
      let ok = false;
      let error = null;

      // A real GET is slower but avoids servers that reject HEAD.
      const res = await fetchText(course.url, { timeout: 20000, retries: 0 });
      status = res.status;
      ok = res.ok && res.text.length > 0;
      error = res.error || (res.ok ? null : `HTTP ${status}`);
      if (/<title>\s*404|not found/i.test(res.text.slice(0, 3000)) && status < 400) {
        // Some sites return 200 for a missing page; treat obvious 404 text as broken.
        if (/page not found|404 - not found/i.test(res.text.slice(0, 3000))) ok = false;
      }

      if (!ok) broken += 1;
      results[course.id] = {
        ok,
        status,
        error,
        checkedAt: new Date().toISOString(),
        daysSinceOk: ok ? 0 : (previous[course.id]?.daysSinceOk || 0) + 1,
      };
    }
  });
  await Promise.all(workers);

  const merged = { ...previous, ...results };
  // Keep entries for courses that were removed? Drop them so the file stays tidy.
  const validIds = new Set(queue.map((course) => course.id));
  for (const key of Object.keys(merged)) if (!validIds.has(key)) delete merged[key];

  await writeFile(LINKS_FILE, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  logger.log(`  course links              ${checked} checked, ${broken} unreachable`);
  return { results: merged, checked, broken, checkedAt: new Date().toISOString(), day: isoDay() };
}
