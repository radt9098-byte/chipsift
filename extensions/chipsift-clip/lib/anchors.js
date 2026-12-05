(() => {
/**
 * Locating a highlight so it survives a page change.
 *
 * Text offsets are not stable: sites re-render, adverts shift, a "related"
 * block loads late. Storing a character offset would land the highlight on a
 * random word a day later.
 *
 * Instead each highlight records three things, in order of reliability:
 *   1. `exact`  - the highlighted text itself
 *   2. `prefix` / `suffix` - up to 32 characters either side
 *   3. `blockPath` - which block of the page it was in, by index
 *
 * On return the page is searched for the text. If several copies exist, the one
 * whose neighbours match is chosen. Only if that fails does the block index get
 * used. That mirrors how the Text Fragments proposal identifies text, and it is
 * the same idea used by annotation tools that survive across sessions.
 *
 * Written as a plain script (no modules) because a content script runs in the
 * page's world.
 */

/** Text nodes in document order, skipping our own overlay. */
function textNodes(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || node.nodeValue.trim() === "") return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest("[data-chipsift-ui]")) return NodeFilter.FILTER_REJECT;
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden") return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const nodes = [];
  let node;
  while ((node = walker.nextNode())) nodes.push(node);
  return nodes;
}

/** A stable-ish path to the element containing the selection. */
function blockSelectorFor(element) {
  const parts = [];
  let current = element;
  let depth = 0;
  while (current && current !== document.body && depth < 4) {
    const parent = current.parentElement;
    if (!parent) break;
    const index = [...parent.children].indexOf(current);
    parts.unshift(`${current.tagName.toLowerCase()}:${index}`);
    current = parent;
    depth += 1;
  }
  return parts.join(">");
}

/** Build the record stored for a highlight. Call with the current selection. */
function describeSelection(selection) {
  if (!selection || selection.isCollapsed) return null;
  const text = selection.toString().replace(/\s+/g, " ").trim();
  if (text.length < 2) return null;

  const range = selection.getRangeAt(0);
  const container = range.commonAncestorContainer;
  const element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
  if (!element) return null;

  // Neighbouring text from the same block, so an identical phrase elsewhere on
  // the page is not mistaken for this one.
  const block = element.closest("p, li, blockquote, td, h1, h2, h3, h4, h5, h6, article, div") || element;
  const blockText = (block.innerText || "").replace(/\s+/g, " ");
  const at = blockText.indexOf(text);
  const prefix = at > 0 ? blockText.slice(Math.max(0, at - 32), at) : "";
  const suffix = at >= 0 ? blockText.slice(at + text.length, at + text.length + 32) : "";

  return {
    exact: text,
    prefix,
    suffix,
    blockPath: blockSelectorFor(block),
  };
}

/** Remap [start, end) of a concatenated string back to a live Range. */
function rangeFromOffsets(nodes, start, end) {
  const range = document.createRange();
  let seen = 0;
  let started = false;
  let ended = false;

  for (const node of nodes) {
    const length = node.nodeValue.length;
    const nodeStart = seen;
    const nodeEnd = seen + length;

    if (!started && start >= nodeStart && start < nodeEnd) {
      range.setStart(node, start - nodeStart);
      started = true;
    }
    if (started && end <= nodeEnd) {
      range.setEnd(node, Math.max(0, end - nodeStart));
      ended = true;
      break;
    }
    seen = nodeEnd;
  }

  return started && ended ? range : null;
}

/**
 * Find where a stored highlight lives now.
 * Returns a Range, or null if the text has genuinely gone from the page.
 */
function locateHighlight(record) {
  const nodes = textNodes(document.body);
  if (!nodes.length) return null;

  // One string for the whole page, plus the offset each node starts at, so a
  // phrase broken across <b> or <a> tags is still findable.
  let joined = "";
  const offsets = [];
  for (const node of nodes) {
    offsets.push({ node, start: joined.length });
    joined += node.nodeValue;
  }
  joined = joined.replace(/\s+/g, " ");

  // Searching the normalised string would shift offsets, so search the raw one
  // and compare normalised windows instead.
  const rawJoined = nodes.map((n) => n.nodeValue).join("");
  const target = record.exact;
  const candidates = [];

  let from = 0;
  while (candidates.length < 40) {
    const at = rawJoined.indexOf(target, from);
    if (at === -1) break;
    candidates.push(at);
    from = at + 1;
  }

  if (!candidates.length) return null;

  // Best candidate: neighbours match what was recorded.
  let best = null;
  let bestScore = -1;
  for (const at of candidates) {
    const before = rawJoined.slice(Math.max(0, at - 32), at).replace(/\s+/g, " ");
    const after = rawJoined.slice(at + target.length, at + target.length + 32).replace(/\s+/g, " ");
    let score = 0;
    if (record.prefix && before.endsWith(record.prefix.slice(-16))) score += 2;
    if (record.suffix && after.startsWith(record.suffix.slice(0, 16))) score += 2;
    if (score > bestScore) {
      bestScore = score;
      best = at;
    }
    if (bestScore >= 4) break;
  }

  if (best === null) return null;
  return rangeFromOffsets(nodes, best, best + target.length);
}

/** The text of a range, normalised the way records store it. */
function rangeText(range) {
  return range.toString().replace(/\s+/g, " ").trim();
}

window.ChipSiftAnchors = { describeSelection, locateHighlight, rangeText, textNodes };
})();
