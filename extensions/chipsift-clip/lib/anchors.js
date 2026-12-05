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

/* ------------------------- blocks, for page drawings ------------------------ */

const BLOCK_TAGS = "p, li, blockquote, td, h1, h2, h3, h4, h5, h6, figcaption, article, div";

/** A block's rectangle in page coordinates (document pixels). */
function pageRect(element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + window.scrollX, y: rect.top + window.scrollY, w: rect.width, h: rect.height };
}

/**
 * An absolute child-index path from <body> down to `element`.
 *
 * `blockSelectorFor` stops after four levels, which is fine as a hint for text
 * matching but cannot be resolved from the root. Drawings need the real path, so
 * this walks all the way up. The cap of 12 keeps it sane on pathological pages.
 */
function pathFromBody(element) {
  const parts = [];
  let current = element;
  let depth = 0;
  while (current && current !== document.body && depth < 12) {
    const parent = current.parentElement;
    if (!parent) return "";
    parts.unshift(`${current.tagName.toLowerCase()}:${[...parent.children].indexOf(current)}`);
    current = parent;
    depth += 1;
  }
  return current === document.body ? parts.join(">") : "";
}

/**
 * Resolve a stored `blockPath` back to a live element.
 *
 * The path is built from child indexes (`p:2>span:0`), which are only a hint:
 * a page that gained a paragraph shifts them. So the tag is checked at each
 * step and, if the index no longer holds that tag, a same-tag sibling is used
 * instead. Null means the block is genuinely gone.
 */
function resolveBlockPath(path) {
  if (!path) return null;
  const parts = String(path).split(">");
  let current = document.body;
  if (!current) return null;

  for (const part of parts) {
    const [tag, indexText] = part.split(":");
    const index = Number(indexText);
    if (!tag || Number.isNaN(index)) return null;
    const children = [...current.children];
    const wanted = tag.toLowerCase();

    let next = children[index];
    if (!next || next.tagName.toLowerCase() !== wanted) {
      next = children.find((child) => child.tagName.toLowerCase() === wanted);
    }
    if (!next) return null;
    current = next;
  }

  return current;
}

/** The start of a block's text, used to tell two paragraphs apart. */
function blockSample(element) {
  return String(element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function sameBlock(element, sample) {
  if (!element) return false;
  if (!sample) return true;
  return String(element.textContent || "").replace(/\s+/g, " ").trim().startsWith(sample);
}

/**
 * Anchor a drawing to the block of text underneath it.
 *
 * Stores the block path, its rectangle, and the start of its text. The text is
 * what keeps the anchor honest: if a paragraph is deleted, the path now points
 * at a different sentence, and moving the mark to that sentence would be worse
 * than leaving it where it was.
 */
function blockAnchorAt(x, y) {
  const element = document.elementFromPoint(x - window.scrollX, y - window.scrollY);
  if (!element) return null;
  if (element.closest("[data-chipsift-ui]")) return null;

  const block = element.closest(BLOCK_TAGS) || document.body;
  // A point outside the article (a margin, an empty column) lands on <body>.
  // There is no meaningful block to follow there, so the mark gets no anchor
  // and stays where it was drawn. Storing body would read as "lost" instead.
  if (!block || block === document.body) return null;

  const blockPath = pathFromBody(block);
  if (!blockPath) return null;
  return { blockPath, rect: pageRect(block), sample: blockSample(block) };
}

/**
 * How far a mark anchored to `anchor` has to move now.
 * `lost` means the block is gone; the mark is left where it was, not deleted.
 */
function blockDrift(anchor) {
  if (!anchor || !anchor.rect) return { dx: 0, dy: 0, lost: false };

  let block = resolveBlockPath(anchor.blockPath);
  if (!sameBlock(block, anchor.sample)) {
    // The index moved to a different paragraph. Look for the original text by
    // tag, which is what happens when a sibling is inserted or removed above it.
    const tag = String(anchor.blockPath || "").split(">").pop()?.split(":")[0];
    const candidates = tag ? [...document.body.querySelectorAll(tag)] : [];
    const matches = candidates.filter((element) => sameBlock(element, anchor.sample));
    block = matches.length === 1 ? matches[0] : null;
  }

  if (!block) return { dx: 0, dy: 0, lost: true };
  const now = pageRect(block);
  return { dx: now.x - anchor.rect.x, dy: now.y - anchor.rect.y, lost: false };
}

window.ChipSiftAnchors = {
  describeSelection,
  locateHighlight,
  rangeText,
  textNodes,
  blockSelectorFor,
  pathFromBody,
  blockAnchorAt,
  blockDrift,
  resolveBlockPath,
};
})();
