/**
 * Popup logic.
 *
 * The popup is the only context allowed to capture the visible tab, so the
 * screenshot button lives here rather than in the content script. Everything
 * else is a thin layer over messages to the page and the background worker.
 */

const tabButtons = [...document.querySelectorAll("[data-tab]")];
const panels = [...document.querySelectorAll("[data-panel]")];
const status = document.getElementById("clipStatus");
const selectionHint = document.getElementById("selectionHint");

let activeTabId = null;
let pageState = null;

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

/* -------------------------------- clipping --------------------------------- */

document.querySelectorAll("[data-colour]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (!activeTabId) return;
    const color = button.dataset.colour;
    await chrome.storage.local.set({ palette: color });
    // Keep the page's copy in step so the Alt+H shortcut uses this colour too.
    await send(activeTabId, { type: "set-palette", color });
    document.querySelectorAll("[data-colour]").forEach((other) => {
      other.dataset.active = String(other === button);
    });
    const result = await send(activeTabId, { type: "add-highlight", color });
    if (!result) {
      say("This page cannot be highlighted. Try a normal web page.", "warn");
      return;
    }
    if (result.ok) {
      say(`Highlighted. ${result.count} on this page.`);
      await refreshPageState();
    } else {
      say(result.reason || "Could not highlight that.", "warn");
    }
  });
});

document.getElementById("saveNote").addEventListener("click", async () => {
  const text = document.getElementById("noteText").value.trim();
  if (!activeTabId) return;
  if (!text) {
    say("Write something first.", "warn");
    return;
  }
  const result = await send(activeTabId, { type: "add-note", text });
  if (!result?.ok) {
    say(result?.reason || "Could not save the note.", "warn");
    return;
  }
  document.getElementById("noteText").value = "";
  say("Note saved to this page.");
  await refreshPageState();
});

document.getElementById("drawOnPage").addEventListener("click", async () => {
  if (!activeTabId) return;
  const result = await send(activeTabId, { type: "toggle-markup", enabled: true });
  if (!result?.ok) {
    say("This page cannot be marked up. Try a normal web page.", "warn");
    return;
  }
  // The popup closes when the user clicks the page, which is exactly what
  // happens next. Say what to do before that.
  say("Toolbar is on the page. Pick a tool, then draw. Done closes it.");
  window.close();
});

/* ------------------------------ screenshots -------------------------------- */

async function saveScreenshot(dataUrl, mode) {
  const tab = await activeTab();
  const response = await chrome.runtime.sendMessage({
    type: "save-screenshot",
    dataUrl,
    url: tab?.url || "",
    title: tab?.title || "",
    mode,
  });
  if (!response?.ok) {
    say(response?.reason || "Could not save the screenshot.", "warn");
    return;
  }
  say(`Saved to Shots · ${response.screenshot.label}`);
  await renderScreenshots();
}

document.getElementById("shotVisible").addEventListener("click", async () => {
  const tab = await activeTab();
  if (!tab?.id) return;
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  await saveScreenshot(dataUrl, "visible");
});

document.getElementById("shotFull").addEventListener("click", async () => {
  // A full-page capture needs the debugger protocol. It is more invasive than a
  // normal extension API, so it is only used when the visitor explicitly asks.
  const tab = await activeTab();
  if (!tab?.id) return;

  try {
    await chrome.debugger.attach({ tabId: tab.id }, "1.3");
    const metrics = await chrome.debugger.sendCommand({ tabId: tab.id }, "Page.getLayoutMetrics");
    const width = Math.ceil(metrics.cssContentSize?.width || metrics.contentSize?.width || 1280);
    const height = Math.ceil(metrics.cssContentSize?.height || metrics.contentSize?.height || 800);

    // Browsers refuse very tall captures; cap so the result is still usable.
    const cappedHeight = Math.min(height, 12000);
    const result = await chrome.debugger.sendCommand({ tabId: tab.id }, "Page.captureScreenshot", {
      format: "png",
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width, height: cappedHeight, scale: 1 },
    });
    await chrome.debugger.detach({ tabId: tab.id });
    await saveScreenshot(`data:image/png;base64,${result.data}`, "full");
  } catch (error) {
    try {
      await chrome.debugger.detach({ tabId: tab.id });
    } catch {
      /* already detached */
    }
    say("Full page capture is not allowed on this page. Use Screenshot instead.", "warn");
  }
});

async function renderScreenshots() {
  const { screenshots = [] } = await chrome.storage.local.get("screenshots");
  const list = document.getElementById("shotList");
  document.getElementById("shotCount").textContent = screenshots.length
    ? `${screenshots.length} saved`
    : "none yet";

  if (!screenshots.length) {
    list.innerHTML = `<li class="empty">No screenshots yet. Capture one from any page.</li>`;
    return;
  }

  list.innerHTML = screenshots
    .map(
      (shot) => `
      <li class="shot">
        <img src="${shot.dataUrl}" alt="Screenshot of ${escapeHtml(shot.title || "page")}" loading="lazy" />
        <div class="shotBody">
          <p class="shotTitle">${escapeHtml(shot.title || shot.url || "Screenshot")}</p>
          <p class="fine">${escapeHtml(shot.label || stampLabel(shot.createdAt))}</p>
          <div class="row">
            <button class="ghost" data-download="${shot.id}">Download</button>
            <button class="danger" data-delete="${shot.id}">Delete</button>
          </div>
        </div>
      </li>`,
    )
    .join("");
}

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
    link.download = `chipsift-${name || "screenshot"}.png`;
    link.click();
  }

  if (remove) {
    await chrome.runtime.sendMessage({ type: "delete-screenshot", id: remove.dataset.delete });
    await renderScreenshots();
  }
});

/* -------------------------------- page list -------------------------------- */

async function refreshPageState() {
  if (!activeTabId) return;
  const response = await send(activeTabId, { type: "get-state" });
  if (!response) {
    selectionHint.textContent = "Open a normal web page to highlight and note.";
    document.querySelectorAll("[data-colour]").forEach((button) => {
      button.disabled = true;
    });
    return;
  }

  pageState = response;
  document.querySelectorAll("[data-colour]").forEach((button) => {
    button.disabled = false;
  });
  selectionHint.textContent = response.hasSelection
    ? "Text selected. Pick a colour to highlight it."
    : "Select text on the page, then choose a colour.";

  renderPage();
}

function renderPage() {
  const list = document.getElementById("pageList");

  // Nothing to describe: the popup is not pointed at a page it can read (for
  // example when opened as a tab of its own). Say so instead of leaving the
  // panel blank.
  if (!pageState) {
    document.getElementById("pageTitle").textContent = "No page to read";
    document.getElementById("pageUrl").textContent = "";
    document.getElementById("pageCount").textContent = "0";
    const warn = document.getElementById("missingWarn");
    warn.hidden = true;
    warn.textContent = "";
    list.innerHTML = `<li class="empty">Open a website, then click the ChipSift Clips icon to see what is highlighted there.</li>`;
    return;
  }

  document.getElementById("pageTitle").textContent = pageState.title || "This page";
  document.getElementById("pageUrl").textContent = pageState.url || "";

  // Say plainly when a saved passage is no longer in the article. The record is
  // kept, so this is information, not an error.
  const warn = document.getElementById("missingWarn");
  const missing = pageState.anchor?.missing || 0;
  const goneIds = new Set(pageState.anchor?.goneIds || []);
  if (missing > 0) {
    warn.hidden = false;
    warn.textContent =
      missing === 1
        ? "One saved passage is no longer on this page. It is kept, so it will return if the text comes back."
        : `${missing} saved passages are no longer on this page. They are kept, so they will return if the text comes back.`;
  } else {
    warn.hidden = true;
    warn.textContent = "";
  }

  const items = [
    ...(pageState.highlights || []).map((record) => ({ ...record, kind: "highlight" })),
    ...(pageState.notes || []).map((record) => ({ ...record, kind: "note" })),
    ...(pageState.marks || []).map((record) => ({ ...record, kind: "mark" })),
  ].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));

  document.getElementById("pageCount").textContent = String(items.length);

  if (!items.length) {
    list.innerHTML = `<li class="empty">Nothing saved on this page yet.</li>`;
    return;
  }

  const markLabel = { ink: "Drawing", arrow: "Arrow", box: "Box", text: "Text box" };

  list.innerHTML = items
    .map((item) => {
      const gone = Boolean(item.id && goneIds.has(item.id));
      const label =
        item.kind === "note"
          ? "Note"
          : item.kind === "mark"
            ? markLabel[item.tool] || "Drawing"
            : item.color || "Highlight";
      const quote =
        item.kind === "note"
          ? item.exact || ""
          : item.kind === "mark"
            ? item.text || "Drawn on the page"
            : item.exact || "";
      return `
      <li class="item"${gone ? ' data-gone="true"' : ""}>
        <span class="kind" data-kind="${item.kind}">${escapeHtml(label)}</span>
        <div class="min-w-0">
          ${item.kind === "note" ? `<p class="noteText">${escapeHtml(item.text)}</p>` : ""}
          ${item.kind === "mark" && item.tool === "text" ? `<p class="noteText">${escapeHtml(item.text || "")}</p>` : ""}
          ${item.kind === "mark" ? "" : `<p class="quote">${escapeHtml((quote || "").slice(0, 160) || "Text no longer on this page")}</p>`}
          ${item.kind === "mark" && item.tool !== "text" ? `<p class="quote">${escapeHtml(label)} on this page</p>` : ""}
          ${gone ? `<p class="gone">Not found on this page right now</p>` : ""}
        </div>
        <button class="danger icon" data-remove="${item.id}" data-kind="${item.kind}" aria-label="Remove">&times;</button>
      </li>`;
    })
    .join("");

  list.querySelectorAll("[data-remove]").forEach((button) => {
    button.addEventListener("click", async () => {
      const type = button.dataset.kind === "mark" ? "remove-mark" : "remove-highlight";
      await send(activeTabId, { type, id: button.dataset.remove });
      await refreshPageState();
    });
  });
}

/* ---------------------------------- boot ----------------------------------- */

(async function boot() {
  const tab = await activeTab();
  // When the popup is opened as a tab of its own (as a preview, or after a
  // reload), the active tab is the popup itself. There is nothing to clip
  // there, so treat it as "no page".
  const isExtensionPage = /^(chrome|edge|about)-extension:\/\//.test(tab?.url || "");
  activeTabId = tab?.id && !isExtensionPage ? tab.id : null;

  const { palette } = await chrome.storage.local.get("palette");
  document.querySelectorAll("[data-colour]").forEach((button) => {
    button.dataset.active = String(button.dataset.colour === (palette || "yellow"));
  });

  await refreshPageState();
  showTab("clip");
})();
