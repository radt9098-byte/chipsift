/**
 * ChipSift Clips - content script.
 *
 * Draws stored highlights onto the page and lets the visitor make new ones.
 *
 * Two rules shape everything here:
 *   - The page is never modified for storage. Highlights are painted with the
 *     CSS Custom Highlight API, which styles ranges without wrapping them in
 *     elements. Nothing to undo, nothing for the site's own scripts to trip on.
 *   - A highlight is re-found by its text, not by a saved position, so it lands
 *     in the right place after the page updates. If the text is gone the record
 *     is kept and shown in the popup as "text no longer on this page" rather
 *     than silently deleted.
 */

// Content scripts from one extension share a single global scope, so this file
// is wrapped in a function to keep its names from colliding with anchors.js
// (which declares `describeSelection` as a global). Without the wrapper the
// browser throws "Identifier 'describeSelection' has already been declared" and
// the whole script silently fails to run.
(() => {
const { describeSelection, locateHighlight, blockAnchorAt, blockDrift } = window.ChipSiftAnchors;

const PAGE_KEY = () => `page:${location.href.split("#")[0]}`;
const SUPPORTS_HIGHLIGHT =
  typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function";

let store = { highlights: [], notes: [], marks: [] };
let palette = "yellow";
// How many records could not be placed on this visit; reported to the popup.
let missingCount = 0;
// The last passage that was highlighted. Highlighting clears the browser's
// selection, so without this a note written straight after highlighting would
// have no quote to attach itself to.
let lastAnchor = null;
let overlay = null;

/* ------------------------------- highlighting ------------------------------ */

function paint() {
  if (!SUPPORTS_HIGHLIGHT) return;
  CSS.highlights.clear();

  const groups = { yellow: [], green: [], blue: [], pink: [] };
  let missing = 0;

  for (const record of store.highlights) {
    const range = locateHighlight(record);
    if (!range) {
      missing += 1;
      continue;
    }
    (groups[record.color] || groups.yellow).push(range);
  }

  for (const [color, ranges] of Object.entries(groups)) {
    if (!ranges.length) continue;
    CSS.highlights.set(`chipsift-${color}`, new Highlight(...ranges));
  }

  // Keep the count on the record so the popup can report it without needing a
  // message that may arrive before it is listening.
  missingCount = missing;
}

/**
 * The popup asks for this so it can say "this passage is no longer on the page"
 * for records that could not be placed. Highlighting is advisory: a record whose
 * text has gone is kept, never dropped.
 */
function anchorReport() {
  return {
    missing: missingCount,
    total: store.highlights.length,
    goneIds: store.highlights.filter((record) => !locateHighlight(record)).map((record) => record.id),
    marksTotal: store.marks.length,
    marksLost: store.marks.filter((mark) => mark.anchor && blockDrift(mark.anchor).lost).length,
  };
}

/* -------------------------------- page marks ------------------------------- */

function markOverlay() {
  if (!overlay) {
    // If the overlay script did not load there is nothing to draw with. Say so
    // instead of throwing an error the popup would read as a silent failure.
    if (!window.ChipSiftOverlay) return null;
    overlay = window.ChipSiftOverlay.create({
      anchorAt: blockAnchorAt,
      deltaFor: blockDrift,
      async onMark(mark) {
        store.marks.push(mark);
        overlay.setMarks(store.marks, blockDrift);
        await persist();
        toast(`Mark saved · ${store.marks.length} on this page`);
      },
      async onDelete(id) {
        store.marks = store.marks.filter((mark) => mark.id !== id);
        overlay.setMarks(store.marks, blockDrift);
        await persist();
      },
      async onUndo() {
        const last = store.marks[store.marks.length - 1];
        if (!last) return toast("Nothing to undo.", "warn");
        store.marks = store.marks.slice(0, -1);
        overlay.setMarks(store.marks, blockDrift);
        await persist();
        toast("Removed the last mark.");
      },
      async onMove(moved) {
        store.marks = store.marks.map((mark) => (mark.id === moved.id ? moved : mark));
        await persist();
      },
    });
  }
  overlay.setMarks(store.marks, blockDrift);
  return overlay;
}

async function removeMark(id) {
  store.marks = store.marks.filter((mark) => mark.id !== id);
  overlay?.removeMark(id);
  await persist();
  return { ok: true };
}

async function load() {
  try {
    const data = await chrome.storage.local.get([PAGE_KEY(), "palette"]);
    const page = data[PAGE_KEY()] || {};
    store = {
      highlights: page.highlights || [],
      notes: page.notes || [],
      marks: page.marks || [],
    };
    // The popup saves the last colour used here. Without reading it the Alt+H
    // shortcut would always paint yellow, whatever was picked.
    palette = data.palette || "yellow";
  } catch {
    store = { highlights: [], notes: [], marks: [] };
  }
  paint();
  if (store.marks.length) markOverlay();
}

async function persist() {
  const key = PAGE_KEY();
  const payload = {
    url: location.href,
    title: document.title,
    highlights: store.highlights,
    notes: store.notes,
    marks: store.marks,
    updatedAt: new Date().toISOString(),
  };
  await chrome.storage.local.set({ [key]: payload });
  // Mirror into an index so the popup can list every highlighted page without
  // walking all of storage.
  const { pages = {} } = await chrome.storage.local.get("pages");
  pages[key] = {
    url: location.href,
    title: document.title,
    count: store.highlights.length + store.notes.length + store.marks.length,
    updatedAt: payload.updatedAt,
  };
  await chrome.storage.local.set({ pages });
}

function currentSelection() {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed) return null;
  return selection;
}

async function addHighlight(color = palette) {
  const selection = currentSelection();
  const described = describeSelection(selection);
  if (!described) return { ok: false, reason: "Select some text first." };

  // Overlapping highlights would fight over the same characters.
  const duplicate = store.highlights.some((record) => record.exact === described.exact);
  if (duplicate) return { ok: false, reason: "That passage is already highlighted." };

  store.highlights.push({
    id: `hl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    ...described,
    color,
    createdAt: new Date().toISOString(),
  });
  lastAnchor = described;

  selection.removeAllRanges();
  paint();
  await persist();
  return { ok: true, count: store.highlights.length };
}

async function addNote(noteText) {
  const text = String(noteText || "").trim();
  if (!text) return { ok: false, reason: "Write something first." };

  const selection = currentSelection();
  // Prefer a live selection, but fall back to the passage just highlighted so
  // the common "highlight, then write about it" flow keeps its quote.
  const described = describeSelection(selection) || lastAnchor;

  store.notes.push({
    id: `nt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    ...(described || { exact: "", prefix: "", suffix: "", blockPath: "" }),
    text,
    createdAt: new Date().toISOString(),
  });

  window.getSelection()?.removeAllRanges();
  paint();
  await persist();
  return { ok: true, count: store.notes.length };
}

async function removeHighlight(id) {
  store.highlights = store.highlights.filter((record) => record.id !== id);
  store.notes = store.notes.filter((record) => record.id !== id);
  paint();
  await persist();
  return { ok: true };
}

/* ---------------------------------- toast ---------------------------------- */

let toastTimer = null;

function toast(message, tone = "ok") {
  let element = document.querySelector("[data-chipsift-ui='toast']");
  if (!element) {
    element = document.createElement("div");
    element.dataset.chipsiftUi = "toast";
    document.documentElement.appendChild(element);
  }
  element.textContent = message;
  element.dataset.tone = tone;
  element.dataset.show = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    element.dataset.show = "false";
  }, 2600);
}

/* --------------------------------- messages -------------------------------- */

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  switch (message?.type) {
    case "add-highlight":
      addHighlight(message.color).then((result) => {
        if (result.ok) toast(`Highlighted · ${result.count} on this page`);
        else toast(result.reason, "warn");
        respond(result);
      });
      return true;

    case "add-note":
      addNote(message.text).then(respond);
      return true;

    case "remove-highlight":
      removeHighlight(message.id).then(respond);
      return true;

    case "get-state":
      respond({
        url: location.href,
        title: document.title,
        highlights: store.highlights,
        notes: store.notes,
        marks: store.marks,
        supported: SUPPORTS_HIGHLIGHT,
        drawing: Boolean(overlay?.isEnabled()),
        hasSelection: Boolean(window.getSelection() && !window.getSelection().isCollapsed),
        anchor: anchorReport(),
      });
      return true;

    case "toggle-markup": {
      const api = markOverlay();
      if (!api) {
        respond({ ok: false, reason: "The drawing layer did not load. Reload the page and try again." });
        return true;
      }
      respond(api.enable(message.enabled));
      return true;
    }

    case "set-tool":
      markOverlay()?.setTool(message.tool);
      respond({ ok: true });
      return true;

    case "set-pen":
      markOverlay()?.setColor(message.color);
      respond({ ok: true });
      return true;

    case "remove-mark":
      removeMark(message.id).then(respond);
      return true;

    case "set-palette":
      palette = message.color || "yellow";
      respond({ ok: true });
      return true;

    default:
      return false;
  }
});

// A page that changes after load (infinite scroll, a route change) needs its
// highlights repainted, otherwise they vanish mid-session. Saved drawings are
// re-placed too, because the block they are anchored to may have moved.
let repaintTimer = null;
const observer = new MutationObserver(() => {
  clearTimeout(repaintTimer);
  repaintTimer = setTimeout(() => {
    paint();
    if (store.marks.length) overlay?.redraw();
  }, 600);
});

function start() {
  load().then(() => {
    observer.observe(document.body, { childList: true, subtree: true });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}
})();
