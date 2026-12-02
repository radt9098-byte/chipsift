/**
 * Small JSON loader for the generated data files.
 *
 * The site is static: every file in public/data/ is written by the daily job.
 * Results are cached in memory so moving between routes does not re-download a
 * section, but `no-store` keeps a hard refresh honest.
 */

const cache = new Map();

export function dataUrl(file) {
  const base = import.meta.env.BASE_URL || "/";
  return `${base}data/${file}`;
}

export async function loadJson(file, { signal, force = false } = {}) {
  if (!force && cache.has(file)) return cache.get(file);

  const response = await fetch(dataUrl(file), { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status})`);

  const data = await response.json();
  cache.set(file, data);
  return data;
}

/** Drop one cached file, or all of them, before a reload. */
export function clearCache(file) {
  if (file) cache.delete(file);
  else cache.clear();
}
