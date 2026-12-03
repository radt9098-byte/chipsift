// Generates public/sitemap.xml for the Cloudflare-hosted site.
//
// The site now uses real paths ("/videos", not "#/videos"), and the host serves
// index.html for any unknown path. So each section really is its own address,
// and search engines can list all eight pages.
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { SECTIONS } from "../src/lib/sections.js";

const ORIGIN = "https://chipsift.pages.dev";
const today = new Date().toISOString().slice(0, 10);

const urls = [
  { loc: `${ORIGIN}/`, priority: "1.0", changefreq: "daily" },
  ...SECTIONS.map((section) => ({
    loc: `${ORIGIN}/${section.slug}`,
    priority: "0.8",
    changefreq: "daily",
  })),
  // Legal pages are linked from the footer on every page, so they belong in the
  // sitemap even though they never change.
  { loc: `${ORIGIN}/privacy`, priority: "0.3", changefreq: "yearly" },
  { loc: `${ORIGIN}/terms`, priority: "0.3", changefreq: "yearly" },
];

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (entry) => `  <url>
    <loc>${entry.loc}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;

const target = path.join(process.cwd(), "public", "sitemap.xml");
await writeFile(target, xml, "utf8");
console.log(`sitemap: ${urls.length} URLs -> public/sitemap.xml`);
