import { useEffect } from "react";

/**
 * Per-page search metadata.
 *
 * The site is a single HTML file, so every route would otherwise share one
 * <title> and one canonical URL. That makes search engines treat the section
 * pages as duplicates of the homepage, or skip them entirely. This hook writes
 * a distinct title, description and canonical URL for whichever page is open.
 *
 * Search engines that execute JavaScript pick these up; the defaults in
 * index.html cover the case where they do not.
 */

export const ORIGIN = "https://chipsift.pages.dev";

const SITE_NAME = "ChipSift";
const TAGLINE = "Your daily bit of what's next in tech.";

/** Create or update a <meta> tag, or remove it when content is empty. */
function upsertMeta(attribute, key, content) {
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!content) {
    if (element) element.remove();
    return;
  }
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

/** Create or update <link rel="canonical">. */
function upsertCanonical(href) {
  let element = document.head.querySelector('link[rel="canonical"]');
  if (!href) {
    if (element) element.remove();
    return;
  }
  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", "canonical");
    document.head.appendChild(element);
  }
  element.setAttribute("href", href);
}

/**
 * @param {object} options
 * @param {string} options.title       Full <title> text.
 * @param {string} [options.description]
 * @param {string} [options.path]      Root-relative path, e.g. "/devices".
 * @param {boolean} [options.noindex]  Keep the page out of search results.
 */
export function useSeo({ title, description = TAGLINE, path = "/", noindex = false }) {
  useEffect(() => {
    const url = `${ORIGIN}${path}`;

    document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:url", url);
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:type", "website");
    upsertMeta("name", "twitter:card", "summary");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    upsertMeta("name", "robots", noindex ? "noindex, follow" : "index, follow");
    upsertCanonical(noindex ? null : url);
  }, [title, description, path, noindex]);
}
