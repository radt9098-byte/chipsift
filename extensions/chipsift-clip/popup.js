/**
 * Popup logic.
 *
 * The popup offers exactly two actions - screenshot and mark up - plus the saved
 * items list. Highlighting is not here any more: it is a tool in the on-page
 * toolbar, so a colour is picked where the pen is, not in a separate window.
 *
 * The popup is the only context allowed to capture the visible tab, so the
 * screenshot buttons live here. Everything else is a message to the page.
 */

const tabButtons = [...document.querySelectorAll("[data-tab]")];
const panels = [...document.querySelectorAll("[data-panel]")];
const status = document.getElementById("clipStatus");
const toolbarHint = document.getElementById("toolbarHint");

let activeTabId = null;
let pageState = null;
let toolbarConfig = { edge: "bottom", offset: 0.5 };

/* --------------------------------- helpers --------------------------------- */

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

function send(tabId, message) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(response);
    });
  });
}

const CONTENT_FILES = [
  "lib/anchors.js",
  "lib/overlay.js",
  "lib/toolbar.js",
  "lib/snip.js",
  "lib/folderpick.js",
  "content.js",
];

/**
 * Send a message, injecting the content script first if the page has not run it
 * yet.
 *
 * A tab that was opened a moment ago may still be before document_idle, so its
 * content script is not listening and the first message fails. Rather than tell
 * the visitor their page cannot be marked up, inject the script and retry once.
 * Re-injection is safe: content.js returns early on a second run.
 */
async function sendToPage(tabId, message) {
  if (!tabId) return null;
  const first = await send(tabId, message);
  if (first !== null) return first;

  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: CONTENT_FILES });
  } catch {
    // A restricted page (settings, the web store, a PDF viewer). The caller's
    // null answer turns into a plain explanation.
    return null;
  }
  return send(tabId, message);
}

function say(message, tone = "ok") {
  status.textContent = message;
  status.dataset.tone = tone;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stampLabel(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ---------------------------------- tabs ----------------------------------- */

function showTab(name) {
  for (const button of tabButtons) {
    button.setAttribute("aria-selected", String(button.dataset.tab === name));
  }
  for (const panel of panels) {
    panel.hidden = panel.dataset.panel !== name;
  }
  if (name === "shots") renderScreenshots();
  if (name === "page") renderPage();
}

tabButtons.forEach((button) => {
  button.addEventListener("click", () => showTab(button.dataset.tab));
});

/* -------------------------------- the snip -------------------------------- */

/**
 * Ask the page to take over with its freeze-frame snip.
 *
 * The page captures the tab, not this popup. It has to hide its own toolbar
 * first and let a frame paint, and only then can the screenshot be taken - so
 * the capture has to happen on the page's side of the handshake. Ordering it
 * the other way round baked the toolbar into the image.
 */
async function startSnip() {
  const tab = await activeTab();
  if (!tab?.id) return;

  const started = await sendToPage(tab.id, { type: "start-snip" });
  if (!started?.ok) {
    // No content script (a browser settings page, the extension's own pages).
    // Say so rather than quietly doing nothing.
    say(started?.reason || "This page cannot be snipped. Try a normal web page.", "warn");
    return;
  }

  window.close();
}

document.getElementById("snipButton").addEventListener("click", startSnip);

/* -------------------------------- markup --------------------------------- */

document.getElementById("markupButton").addEventListener("click", async () => {
  // No tab means this is a browser page or an extension page. Say so, rather
  // than returning quietly and leaving an unrelated message on screen.
  if (!activeTabId) {
    say("This page cannot be marked up. Try a normal web page.", "warn");
    return;
  }
  const result = await sendToPage(activeTabId, { type: "open-toolbar" });
  if (!result?.ok) {
    say(result?.reason || "This page cannot be marked up. Try a normal web page.", "warn");
    return;
  }
  window.close();
});

/* ---------------------------- toolbar settings ---------------------------- */

const settingsPanel = document.getElementById("toolbarSettingsPanel");

document.getElementById("toolbarSettings").addEventListener("click", () => {
  settingsPanel.hidden = !settingsPanel.hidden;
});

function paintEdge(edge) {
  document.querySelectorAll("[data-edge]").forEach((button) => {
    button.dataset.active = String(button.dataset.edge === edge);
  });
  toolbarHint.textContent =
    edge === "left" || edge === "right"
      ? `Toolbar stands upright on the ${edge}. Drag it anywhere.`
      : `Toolbar sits at the ${edge}. Drag it anywhere.`;
}

document.querySelectorAll("[data-edge]").forEach((button) => {
  button.addEventListener("click", async () => {
    const edge = button.dataset.edge;
    toolbarConfig = { ...toolbarConfig, edge };
    paintEdge(edge);
    await chrome.storage.local.set({ toolbarConfig });
    // Apply to an already-open toolbar, so the choice is visible immediately.
    await sendToPage(activeTabId, { type: "set-toolbar-config", config: { edge } });
    say("Toolbar moved.");
  });
});

document.querySelectorAll("[data-colour]").forEach((button) => {
  button.addEventListener("click", async () => {
    const color = button.dataset.colour;
    await chrome.storage.local.set({ palette: color });
    document.querySelectorAll("[data-colour]").forEach((other) => {
      other.dataset.active = String(other === button);
    });
    // The highlighter tool reads its colour from its own style, so this sets
    // both: the stored preference and the live tool.
    await sendToPage(activeTabId, { type: "set-ink-style", which: "highlight", style: { color: HIGHLIGHT_HEX[color] } });
    say(`Highlighter set to ${color}.`);
  });
});

const HIGHLIGHT_HEX = {
  yellow: "#facc15",
  green: "#4ade80",
  blue: "#60a5fa",
  pink: "#f472b6",
  purple: "#c084fc",
  orange: "#fb923c",
};

const autoOpen = document.getElementById("openToolbarOnLoad");
autoOpen.addEventListener("change", async () => {
  await chrome.storage.local.set({ openToolbarOnLoad: autoOpen.checked });
});

/* ------------------------------ screenshots -------------------------------- */

/**
 * The popup lists a few recent screenshots; the library is where they are
 * browsed, viewed and edited. The list exists so the visitor can confirm a clip
 * landed without leaving the page they are on.
 */
async function renderScreenshots() {
  const list = document.getElementById("shotList");
  const empty = document.getElementById("shotEmpty");
  const { screenshots = [], shotFolders = [] } = await chrome.storage.local.get([
    "screenshots",
    "shotFolders",
  ]);

  if (!screenshots.length) {
    list.innerHTML = "";
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  const folderNames = new Map(shotFolders.map((folder) => [folder.id, folder.name]));
  list.innerHTML = screenshots
    .map((shot) => {
      const folder = folderNames.get(shot.folderId) || "Screenshots";
      return `
      <li class="shot">
        <img src="${shot.dataUrl}" alt="Screenshot of ${escapeHtml(shot.title || "page")}" loading="lazy" />
        <div class="shotMeta">
          <p class="shotTitle">${escapeHtml(shot.title || shot.url || "Screenshot")}</p>
          <p class="fine">${escapeHtml(shot.label || stampLabel(shot.createdAt))} · ${escapeHtml(folder)}${
            shot.editedAt ? " · edited" : ""
          }</p>
          <div class="shotActions">
            <button class="ghost" data-download="${shot.id}">Download</button>
            <button class="danger" data-delete="${shot.id}">Delete</button>
          </div>
        </div>
      </li>`;
    })
    .join("");
}

document.getElementById("openLibrary").addEventListener("click", async () => {
  const result = await chrome.runtime.sendMessage({ type: "open-library" });
  if (!result?.ok) {
    say(result?.reason || "Could not open the library.", "warn");
    return;
  }
  window.close();
});

document.addEventListener("click", async (event) => {
  const download = event.target.closest("[data-download]");
  const remove = event.target.closest("[data-delete]");

  if (download) {
    const { screenshots = [] } = await chrome.storage.local.get("screenshots");
    const shot = screenshots.find((entry) => entry.id === download.dataset.download);
    if (!shot) return;
    const name = String(shot.title || "page")
      .replace(/[\\/:*?"<>|]+/g, " ")
      .trim()
      .slice(0, 50);
    const link = document.createElement("a");
    link.href = shot.dataUrl;
    link.download = shot.fileName || `chipsift-${name || "screenshot"}.png`;
    link.click();
  }

  if (remove) {
    await chrome.runtime.sendMessage({ type: "delete-screenshot", id: remove.dataset.delete });
    await renderScreenshots();
    return;
  }

  const removeMark = event.target.closest("[data-remove-mark]");
  if (removeMark) {
    await sendToPage(activeTabId, { type: "remove-mark", id: removeMark.dataset.removeMark });
    await refreshPageState();
  }

  const removeHighlight = event.target.closest("[data-remove-highlight]");
  if (removeHighlight) {
    await sendToPage(activeTabId, { type: "remove-highlight", id: removeHighlight.dataset.removeHighlight });
    await refreshPageState();
  }
});

/* ------------------------------- this page -------------------------------- */

async function refreshPageState() {
  if (!activeTabId) {
    pageState = null;
    renderPage();
    return;
  }
  const response = await sendToPage(activeTabId, { type: "get-state" });
  pageState = response || null;
  renderPage();
}

function renderPage() {
  const list = document.getElementById("pageList");

  if (!pageState) {
    document.getElementById("pageTitle").textContent = "No page to read";
    document.getElementById("pageUrl").textContent = "";
    document.getElementById("pageCount").textContent = "0";
    const warn = document.getElementById("missingWarn");
    warn.hidden = true;
    warn.textContent = "";
    list.innerHTML = `<li class="empty">Open a website, then click the ChipSift Clips icon.</li>`;
    return;
  }

  document.getElementById("pageTitle").textContent = pageState.title || "This page";
  document.getElementById("pageUrl").textContent = pageState.url || "";

  const warn = document.getElementById("missingWarn");
  const missing = pageState.anchor?.missing || 0;
  const lostMarks = pageState.anchor?.marksLost || 0;
  const goneIds = new Set(pageState.anchor?.goneIds || []);
  if (missing > 0 || lostMarks > 0) {
    warn.hidden = false;
    const parts = [];
    if (missing > 0) {
      parts.push(`${missing} saved passage${missing === 1 ? " is" : "s are"} no longer on this page`);
    }
    if (lostMarks > 0) {
      parts.push(`${lostMarks} drawing${lostMarks === 1 ? " has" : "s have"} lost its paragraph`);
    }
    warn.textContent = `${parts.join(", and ")}. Everything is kept, so it comes back if the page does.`;
  } else {
    warn.hidden = true;
    warn.textContent = "";
  }

  const items = [
    ...(pageState.highlights || []).map((record) => ({ ...record, kind: "highlight" })),
    ...(pageState.marks || []).map((record) => ({ ...record, kind: "mark" })),
  ].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  document.getElementById("pageCount").textContent = String(items.length);

  if (!items.length) {
    list.innerHTML = `<li class="empty">Nothing saved on this page yet.</li>`;
    return;
  }

  const markLabel = {
    pen: "Pen",
    pencil: "Pencil",
    crayon: "Crayon",
    marker: "Marker",
    arrow: "Arrow",
    box: "Box",
    text: "Text",
  };

  list.innerHTML = items
    .map((item) => {
      const gone = Boolean(item.id && goneIds.has(item.id));
      const label = item.kind === "highlight" ? "Highlight" : markLabel[item.tool] || "Drawing";
      const swatch = item.kind === "highlight" ? HIGHLIGHT_HEX[item.color] || "#facc15" : item.style?.color || "#111827";
      return `
      <li class="item"${gone ? ' data-gone="true"' : ""}>
        <span class="kind" style="--swatch:${escapeHtml(swatch)}">${escapeHtml(label)}</span>
        <div class="min-w-0">
          ${
            item.kind === "highlight"
              ? `<p class="quote">${escapeHtml((item.exact || "").slice(0, 160) || "Text no longer on this page")}</p>`
              : ""
          }
          ${item.tool === "text" ? `<p class="noteText">${escapeHtml(item.text || "")}</p>` : ""}
          ${item.tool && item.tool !== "text" ? `<p class="quote">${escapeHtml(label)} on this page</p>` : ""}
          ${
            // Dimming alone does not explain itself. Say which way it drifted and
            // promise what actually happens: the record is kept.
            gone
              ? `<p class="gone">${
                  item.kind === "highlight"
                    ? "Not found on this page. Kept until the wording returns."
                    : "Its paragraph moved or went away. Kept anyway."
                }</p>`
              : ""
          }
        </div>
        <button
          class="danger icon"
          ${item.kind === "highlight" ? `data-remove-highlight="${item.id}"` : `data-remove-mark="${item.id}"`}
          aria-label="Remove"
        >&times;</button>
      </li>`;
    })
    .join("");
}

/* ---------------------------------- boot ----------------------------------- */

(async function boot() {
  const tab = await activeTab();
  const isExtensionPage = /^(chrome|edge|about)-extension:\/\//.test(tab?.url || "");
  activeTabId = tab?.id && !isExtensionPage ? tab.id : null;

  const stored = await chrome.storage.local.get(["palette", "toolbarConfig", "openToolbarOnLoad"]);
  toolbarConfig = stored.toolbarConfig || { edge: "bottom", offset: 0.5 };
  paintEdge(toolbarConfig.edge || "bottom");
  autoOpen.checked = Boolean(stored.openToolbarOnLoad);

  document.querySelectorAll("[data-colour]").forEach((button) => {
    button.dataset.active = String(button.dataset.colour === (stored.palette || "yellow"));
  });

  await refreshPageState();
  showTab("clip");
})();
