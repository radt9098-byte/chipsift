/**
 * Run the ChipSift Clips extension suites.
 *
 *   node scripts/ext-tests/run.mjs              # everything
 *   node scripts/ext-tests/run.mjs bridge       # suites whose name matches
 *
 * Each suite launches its own headless browser with the unpacked extension and
 * drives it over the DevTools protocol; nothing is mocked except the few places
 * a headless window cannot reproduce, and each of those is noted where it occurs.
 */
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const filter = process.argv.slice(2);

const suites = readdirSync(here)
  .filter((name) => name.endsWith(".mjs") && name !== "harness.mjs" && name !== "run.mjs")
  .filter((name) => filter.length === 0 || filter.some((part) => name.includes(part)))
  .sort();

if (!suites.length) {
  console.log(`No suite matches ${filter.join(", ")}`);
  process.exit(1);
}

const runOne = (file) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, [join(here, file)], { stdio: "inherit" });
    child.on("exit", (code) => resolve({ file, code: code ?? 1 }));
  });

const results = [];
for (const file of suites) {
  const result = await runOne(file);
  results.push(result);
}

console.log("\nSummary");
console.log("-------");
for (const result of results) {
  console.log(`${result.code === 0 ? "ok  " : "FAIL"}  ${result.file}`);
}

const failed = results.filter((result) => result.code !== 0).length;
console.log(`\n${results.length - failed}/${results.length} suites passed`);
process.exit(failed === 0 ? 0 : 1);
