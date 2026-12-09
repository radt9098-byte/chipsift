/**
 * ChipSift Clips - content script.
 *
 * Owns the page's saved data and wires the ink engine to the floating toolbar.
 *
 * What changed from the first version, and why: marking up used to mean
 * "select text, then open the extension". That is a strange gesture for a pen,
 * so now the popup puts a toolbar on the page and everything is done there.
 * Text highlighting is still available, but as a tool you drag over text, which
 * is how a highlighter actually behaves.
 *
 * Two rules still shape the storage:
 *   - The page is never modified for storage. Highlights use the CSS Custom
 *     Highlight API and drawings live in one overlay, so nothing has to be
 *     undone and the site's own scripts never trip on injected elements.
 *   - A record is re-found by its text or its paragraph, not by a saved offset.
 *     If it cannot be placed it is kept, shown dimmed, and reported - never
 *     silently deleted.
 */

// Content scripts from one extension share a single global scope, so this file
// is wrapped to keep its names from colliding with the libraries it loads.
(() => {
// The popup can inject this file again when a page loaded too recently for the
// manifest's document_idle run to have happened yet. Re-running the whole file
// would register a second message listener and paint twice, so a marker in this
// isolated world short-circuits the second run before it reads anything.
if (window.__chipsiftContentReady) return;
window.__chipsiftContentReady = true;

const { describeSelection, locateHighlight, blockAnchorAt, blockDrift } = window.ChipSiftAnchors;

const PAGE_KEY = () => `page:${location.href.split("#")[0]}`;
const SUPPORTS_HIGHLIGHT =
  typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function";

const HIGHLIGHT_COLOURS = {
  yellow: "#facc15",
  green: "#4ade80",
  blue: "#60a5fa",
  pink: "#f472b6",
  orange: "#fb923c",
  purple: "#c084fc",
};

let store = { highlights: [], notes: [], marks: [] };
let missingCount = 0;
let ink = null;
let toolbar = null;
// Undo/redo only covers marks (drawings and text boxes), which is what the
// toolbar's own buttons promise. Highlights have their own remove button in the
// popup's saved list.
const history = { undo: [], redo: [] };

/* ------------------------------- highlighting ------------------------------ */

function paint() {
  if (!SUPPORTS_HIGHLIGHT) return;
  CSS.highlights.clear();

  const groups = {};
  let missing = 0;

  for (const record of store.highlights) {
    const range = locateHighlight(record);
    if (!range) {
      missing += 1;
      continue;
    }
    const group = groups[record.color] || (groups[record.color] = []);
    group.push(range);
  }

  for (const [color, ranges] of Object.entries(groups)) {
    if (!ranges.length) continue;
    CSS.highlights.set(`chipsift-${color}`, new Highlight(...ranges));
  }

  missingCount = missing;
}

function anchorReport() {
  return {
    missing: missingCount,
    total: store.highlights.length,
    goneIds: store.highlights.filter((record) => !locateHighlight(record)).map((record) => record.id),
    marksTotal: store.marks.length,
    marksLost: store.marks.filter((mark) => mark.anchor && blockDrift(mark.anchor).lost).length,
  };
}

/* --------------------------------- storage -------------------------------- */

async function load() {
  try {
    const data = await chrome.storage.local.get([PAGE_KEY(), "inkStyles", "toolbarConfig"]);
    const page = data[PAGE_KEY()] || {};
    store = {
      highlights: page.highlights || [],
      notes: page.notes || [],
      marks: page.marks || [],
    };
    return { styles: data.inkStyles || null, config: data.toolbarConfig || null };
  } catch {
    store = { highlights: [], notes: [], marks: [] };
    return { styles: null, config: null };
  }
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

  const { pages = {} } = await chrome.storage.local.get("pages");
  pages[key] = {
    url: location.href,
    title: document.title,
    count: store.highlights.length + store.notes.length + store.marks.length,
    updatedAt: payload.updatedAt,
  };
  await chrome.storage.local.set({ pages });
}

/* -------------------------------- ink engine ------------------------------- */

function pushHistory(entry) {
  history.undo.push(entry);
  // A fresh edit invalidates the redo branch, as in any editor.
  history.redo.length = 0;
  if (history.undo.length > 100) history.undo.shift();
  toolbar?.refresh();
}

function ensureInk() {
  if (ink) return ink;
  if (!window.ChipSiftInk) return null;

  ink = window.ChipSiftInk.create({
    anchorAt: blockAnchorAt,
    deltaFor: blockDrift,

    async onMark(mark) {
      store.marks.push(mark);
      ink.setMarks(store.marks, blockDrift);
      pushHistory({ type: "add", mark });
      await persist();
    },

    async onDelete(id) {
      const index = store.marks.findIndex((mark) => mark.id === id);
      if (index < 0) return;
      const [removed] = store.marks.splice(index, 1);
      ink.setMarks(store.marks, blockDrift);
      pushHistory({ type: "remove", mark: removed, index });
      await persist();
    },

    async onMove(moved) {
      const before = store.marks.find((mark) => mark.id === moved.id);
      store.marks = store.marks.map((mark) => (mark.id === moved.id ? moved : mark));
      if (before) pushHistory({ type: "move", before, after: moved });
      await persist();
    },

    async onHighlight(range, style) {
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      const described = describeSelection(selection);
      selection?.removeAllRanges();
      if (!described) {
        toast("Drag across some text to highlight it.", "warn");
        return;
      }
      const duplicate = store.highlights.some((record) => record.exact === described.exact);
      if (duplicate) {
        toast("That passage is already highlighted.", "warn");
        return;
      }
      store.highlights.push({
        id: `hl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
        ...described,
        // The highlight palette is named, not hex, because the CSS rules that
        // paint it are keyed by name.
        color: colourNameFor(style.color),
        createdAt: new Date().toISOString(),
      });
      paint();
      await persist();
      toast(`Highlighted · ${store.highlights.length} on this page`);
    },
  });

  ink.setMarks(store.marks, blockDrift);
  return ink;
}

/** Map an arbitrary picker colour onto one of the painted highlight names. */
function colourNameFor(hex) {
  const wanted = String(hex || "").toLowerCase();
  let best = "yellow";
  let bestDistance = Infinity;
  const parse = (value) => {
    const clean = value.replace("#", "");
    return [0, 2, 4].map((at) => parseInt(clean.slice(at, at + 2), 16));
  };
  const [r, g, b] = parse(wanted.length === 7 ? wanted : "#facc15");
  for (const [name, value] of Object.entries(HIGHLIGHT_COLOURS)) {
    const [r2, g2, b2] = parse(value);
    const distance = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = name;
    }
  }
  return best;
}

/* ------------------------------- undo / redo ------------------------------- */

async function undo() {
  const entry = history.undo.pop();
  if (!entry) {
    toast("Nothing to undo.", "warn");
    return;
  }
  if (entry.type === "add") {
    store.marks = store.marks.filter((mark) => mark.id !== entry.mark.id);
    history.redo.push(entry);
  } else if (entry.type === "remove") {
    store.marks.splice(Math.min(entry.index, store.marks.length), 0, entry.mark);
    history.redo.push(entry);
  } else if (entry.type === "move") {
    store.marks = store.marks.map((mark) => (mark.id === entry.before.id ? entry.before : mark));
    history.redo.push(entry);
  }
  ink?.setMarks(store.marks, blockDrift);
  toolbar?.refresh();
  await persist();
}

async function redo() {
  const entry = history.redo.pop();
  if (!entry) return;
  if (entry.type === "add") {
    store.marks.push(entry.mark);
    history.undo.push(entry);
  } else if (entry.type === "remove") {
    store.marks = store.marks.filter((mark) => mark.id !== entry.mark.id);
    history.undo.push(entry);
  } else if (entry.type === "move") {
    store.marks = store.marks.map((mark) => (mark.id === entry.after.id ? entry.after : mark));
    history.undo.push(entry);
  }
  ink?.setMarks(store.marks, blockDrift);
  toolbar?.refresh();
  await persist();
}

/* -------------------------------- the toolbar ------------------------------ */

function saveStyles() {
  if (!ink) return;
  chrome.storage.local.set({ inkStyles: ink.allStyles() }).catch(() => {});
}

function saveToolbarConfig(config) {
  chrome.storage.local.set({ toolbarConfig: config }).catch(() => {});
}

function ensureToolbar(config, styles) {
  if (toolbar) return toolbar;
  if (!window.ChipSiftToolbar) return null;

  if (styles) ink?.loadStyles(styles);

  toolbar = window.ChipSiftToolbar.create({
    ink,
    initial: {
      edge: config?.edge || "bottom",
      offset: typeof config?.offset === "number" ? config.offset : 0.5,
      tool: config?.tool || "pen",
    },
    historyDepth: () => ({ undo: history.undo.length, redo: history.redo.length }),
    onUndo: undo,
    onRedo: redo,
    onStyleChange: saveStyles,
    onConfigChange: saveToolbarConfig,
    onClose: () => {
      // Closing the bar keeps every mark and the page state; it only puts the
      // tools away.
      ink?.enable(false);
      toolbar?.hide();
      toast("Toolbar closed. Your marks are kept.");
    },
  });
  return toolbar;
}

async function openToolbar(tool) {
  const engine = ensureInk();
  if (!engine) return { ok: false, reason: "The drawing layer did not load. Reload the page and try again." };

  const saved = await chrome.storage.local.get(["toolbarConfig", "inkStyles"]);
  const bar = ensureToolbar(saved.toolbarConfig, saved.inkStyles);
  if (!bar) return { ok: false, reason: "The toolbar did not load. Reload the page and try again." };

  engine.enable(true, tool || saved.toolbarConfig?.tool || "pen");
  bar.show(tool || saved.toolbarConfig?.tool || "pen");
  return { ok: true, open: true, tool: engine.getTool() };
}

/* ---------------------------------- toast ---------------------------------- */

let toastTimer = null;

/**
 * A short receipt for something that just happened.
 *
 * `actions` are the couple of things worth doing about it right now - undo a
 * save, put it in a different folder. They exist only while the toast is on
 * screen; after that the message is just a message.
 */
function toast(message, options = {}) {
  // Old callers pass a tone string; keeping that shape avoids rewriting every
  // "warn" at the call sites.
  const { tone = "ok", ms = 2600, actions = [] } =
    typeof options === "string" ? { tone: options } : options || {};

  let element = document.querySelector("[data-chipsift-ui='toast']");
  if (!element) {
    element = document.createElement("div");
    element.dataset.chipsiftUi = "toast";
    document.documentElement.appendChild(element);
  }

  const body = document.createElement("span");
  body.textContent = message;
  element.replaceChildren(body);

  if (actions.length) {
    const group = document.createElement("span");
    group.dataset.toastActions = "";
    for (const action of actions) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.toastAction = "";
      button.textContent = action.label;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        hideToast();
        action.run();
      });
      group.appendChild(button);
    }
    element.appendChild(group);
  }

  element.dataset.tone = tone;
  element.dataset.hasActions = String(actions.length > 0);
  element.dataset.show = "true";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  const element = document.querySelector("[data-chipsift-ui='toast']");
  if (element) element.dataset.show = "false";
}

/* --------------------------------- capture -------------------------------- */

/**
 * Ask the worker for a screenshot of this tab.
 *
 * The content script cannot call `captureVisibleTab` itself. Going through the
 * worker also means the capture happens here, at the point where the toolbar is
 * already off-screen, rather than in the popup before it closes.
 */
async function captureViaPopup() {
  try {
    const reply = await chrome.runtime.sendMessage({ type: "capture-visible" });
    return reply?.ok ? reply.dataUrl : null;
  } catch {
    return null;
  }
}

/**
 * Ask which folder, before saving.
 *
 * The popup has closed by the time a snip is cropped, so the question has to be
 * asked on the page. If the list cannot be read the snip still saves, into the
 * default folder: losing a capture to a slow worker would be the worse failure.
 */
async function chooseFolder({ current, title } = {}) {
  if (!window.ChipSiftFolderPick) return { id: "default", name: "Screenshots" };

  let folders = [];
  let lastFolderId = "default";
  try {
    const reply = await chrome.runtime.sendMessage({ type: "list-folders" });
    if (reply?.ok) {
      folders = reply.folders || [];
      lastFolderId = reply.lastFolderId || "default";
    }
  } catch {
    /* use the default */
  }

  return window.ChipSiftFolderPick.open({
    folders,
    current: current || lastFolderId,
    title,
  });
}

/** Store a finished image. The worker owns naming, the size cap and the list. */
async function saveShot(dataUrl) {
  try {
    const choice = await chooseFolder();
    if (!choice) {
      toast("Snip discarded. Nothing was saved.", { tone: "warn" });
      return;
    }

    const saved = await chrome.runtime.sendMessage({
      type: "save-screenshot",
      dataUrl,
      url: location.href,
      title: document.title,
      mode: "snip",
      folderId: choice.id,
    });

    if (!saved?.ok) {
      toast(saved?.reason || "Could not save the screenshot.", { tone: "warn" });
      return;
    }
    offerSaveActions(saved.screenshot, choice.name);
  } catch {
    toast("Could not save the screenshot.", { tone: "warn" });
  }
}

/**
 * For three seconds the save can be undone, or filed somewhere else.
 *
 * Undo is offered because a save is the one action here with no visible result
 * on the page; being able to say "not that" without hunting for the library is
 * what makes saving into a folder safe to do quickly.
 */
function offerSaveActions(shot, folderName) {
  toast(`Saved to ${folderName}`, {
    ms: 3000,
    actions: [
      {
        label: "Undo",
        run: async () => {
          const result = await chrome.runtime.sendMessage({ type: "delete-screenshot", id: shot.id });
          toast(result?.ok === false ? "Could not undo the save." : "Screenshot removed.", {
            tone: result?.ok === false ? "warn" : "ok",
          });
        },
      },
      { label: "Change", run: () => moveSavedShot(shot, folderName) },
    ],
  });
}

async function moveSavedShot(shot, fromName) {
  const choice = await chooseFolder({ current: shot.folderId, title: "Move screenshot" });
  if (!choice) return;
  if (choice.id === shot.folderId) {
    toast(`Still in ${choice.name}`);
    return;
  }

  const moved = await chrome.runtime.sendMessage({
    type: "move-screenshot",
    id: shot.id,
    folderId: choice.id,
  });
  if (!moved?.ok) {
    toast(moved?.reason || "Could not move the screenshot.", { tone: "warn" });
    return;
  }

  toast(`Moved to ${choice.name}`, {
    ms: 3000,
    actions: [
      {
        label: "Undo",
        run: async () => {
          await chrome.runtime.sendMessage({
            type: "move-screenshot",
            id: shot.id,
            folderId: shot.folderId,
          });
          toast(`Back in ${fromName}`);
        },
      },
    ],
  });
}

/* --------------------------------- messages -------------------------------- */

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  switch (message?.type) {
    case "open-toolbar":
      openToolbar(message.tool).then(respond);
      return true;

    case "start-snip": {
      if (!window.ChipSiftSnip) {
        respond({ ok: false, reason: "The snip layer did not load. Reload the page and try again." });
        return true;
      }

      // Order matters: the bar and its panel must leave the screen *and* the
      // browser must repaint before the tab is captured, or the frozen image
      // includes the extension's own chrome. Two animation frames is the
      // smallest reliable wait for that repaint.
      ink?.enable(false);
      toolbar?.hide();
      const nextPaint = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      nextPaint()
        .then(() => captureViaPopup())
        .then((dataUrl) => {
          if (!dataUrl) {
            toast("Could not capture this page. Try a normal web page.", "warn");
            return;
          }
          respond({ ok: true, started: true });
          window.ChipSiftSnip.create({
            dataUrl,
            onDone: (result) => {
              if (result.cancelled) {
                toast("Snip cancelled.");
                return;
              }
              saveShot(result.dataUrl);
            },
          });
        })
        .catch(() => {
          respond({ ok: false, reason: "Could not capture this page." });
        });
      return true;
    }

    case "set-toolbar-config":
      if (toolbar) {
        toolbar.setConfig(message.config || {});
        saveToolbarConfig(toolbar.getConfig() || {});
      }
      respond({ ok: true });
      return true;

    case "close-toolbar":
      ink?.enable(false);
      toolbar?.hide();
      respond({ ok: true });
      return true;

    case "set-tool":
      ink?.setTool(message.tool);
      toolbar?.refresh();
      respond({ ok: true });
      return true;

    case "set-ink-style": {
      const which = message.which || "highlight";
      const style = message.style || {};

      // The engine only exists once something has been drawn or the bar opened.
      // A colour chosen in the popup before that must still take effect, so the
      // style is written to storage as well as applied, and the stored per-tool
      // styles are what the next page load reads.
      const engine = ink || ensureInk();
      if (engine) {
        engine.setStyle(style, which);
        saveStyles();
      } else {
        chrome.storage.local
          .get("inkStyles")
          .then(({ inkStyles }) => {
            const next = { ...(inkStyles || {}) };
            next[which] = { ...(next[which] || {}), ...style };
            return chrome.storage.local.set({ inkStyles: next });
          })
          .catch(() => {});
      }
      respond({ ok: true });
      return true;
    }

    case "get-state": {
      const active = ink?.getTool() || null;
      respond({
        url: location.href,
        title: document.title,
        highlights: store.highlights,
        notes: store.notes,
        marks: store.marks,
        supported: SUPPORTS_HIGHLIGHT,
        toolbarOpen: Boolean(toolbar?.isOpen()),
        tool: active,
        styles: ink?.allStyles() || null,
        config: toolbar?.getConfig() || null,
        history: { undo: history.undo.length, redo: history.redo.length },
        anchor: anchorReport(),
      });
      return true;
    }

    case "remove-highlight":
      store.highlights = store.highlights.filter((record) => record.id !== message.id);
      store.notes = store.notes.filter((record) => record.id !== message.id);
      paint();
      persist().then(() => respond({ ok: true }));
      return true;

    case "remove-mark":
      store.marks = store.marks.filter((mark) => mark.id !== message.id);
      ink?.removeMark(message.id);
      persist().then(() => respond({ ok: true }));
      return true;

    // Kept so older popups and the site bridge do not break; highlighting is
    // now done with the highlighter tool, not by selecting text first.
    case "add-highlight": {
      const selection = window.getSelection();
      const described = describeSelection(selection);
      if (!described) {
        respond({ ok: false, reason: "Use the highlighter tool on the page, or drag over text and pick a colour." });
        return true;
      }

      // One passage, one record. Re-highlighting the same words in another
      // colour would stack two bands on top of each other and double the entry
      // in every saved list, so the second attempt is declined with a reason.
      if (store.highlights.some((record) => record.exact === described.exact)) {
        respond({ ok: false, reason: "That passage is already highlighted." });
        return true;
      }

      store.highlights.push({
        id: `hl_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
        ...described,
        color: colourNameFor(HIGHLIGHT_COLOURS[message.color] ? HIGHLIGHT_COLOURS[message.color] : message.color),
        createdAt: new Date().toISOString(),
      });
      selection?.removeAllRanges();
      paint();
      persist().then(() => respond({ ok: true, count: store.highlights.length }));
      return true;
    }

    default:
      return false;
  }
});

/* ---------------------------------- boot ---------------------------------- */

// A page that changes after load (infinite scroll, a route change) needs its
// highlights and marks repainted, or they vanish mid-session.
let repaintTimer = null;
const observer = new MutationObserver(() => {
  clearTimeout(repaintTimer);
  repaintTimer = setTimeout(() => {
    paint();
    if (store.marks.length) ink?.redraw();
  }, 600);
});

function start() {
  load().then(async () => {
    paint();
    if (store.marks.length) await ensureInk();

    // Restore the saved per-tool styles so the pen remembers its colour and
    // size between visits, even before the bar is opened.
    const { inkStyles } = await chrome.storage.local.get("inkStyles");
    if (inkStyles) ink?.loadStyles(inkStyles);

    // Whether the bar is waiting or only appears on request is the visitor's
    // choice; both are stored, and the default is "only on request" so a page
    // with old marks is not covered in chrome.
    const { openToolbarOnLoad } = await chrome.storage.local.get("openToolbarOnLoad");
    if (openToolbarOnLoad && store.marks.length) {
      await openToolbar();
    }

    observer.observe(document.body, { childList: true, subtree: true });
    // Escape closes the bar, the same as its X button: tools go away, marks and
    // the page state stay.
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && toolbar?.isOpen()) {
        ink?.enable(false);
        toolbar.hide();
      }
    });
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}
})();
