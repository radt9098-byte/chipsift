#!/usr/bin/env node
/**
 * Daily course link checker.
 *
 * Verifies every URL in data/courses.json and writes
 * public/data/course-links.json, which the site reads to flag dead links.
 * Run with `npm run fetch:links`.
 */
import { checkCourseLinks } from "./sources/courses.js";

const started = Date.now();

try {
  const result = await checkCourseLinks({ logger: console, concurrency: 5 });
  const broken = Object.entries(result.results).filter(([, value]) => !value.ok);
  console.log("");
  console.log(`Checked ${result.checked} course links in ${Date.now() - started} ms.`);
  if (broken.length) {
    console.log("Unreachable (left in the list, flagged in the UI):");
    for (const [id, value] of broken) console.log(`  - ${id}: ${value.error || value.status}`);
  } else {
    console.log("All course links responded.");
  }
} catch (error) {
  console.error("course link check failed:", error);
  process.exitCode = 1;
}
