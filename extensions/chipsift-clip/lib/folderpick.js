(() => {
/**
 * "Save to which folder?" - the step between taking a snip and storing it.
 *
 * It lives on the page, not in the popup, because the popup has already closed
 * by the time a snip is cropped. The card is built here rather than in the snip
 * overlay so it can outlive the frozen frame.
 *
 * The visitor picks first and saves second, exactly like Save-As: the folder
 * they used last is pre-selected, so the common case is one click. A new folder
 * can be made without leaving the dialog.
 *
 * Plain script, IIFE-wrapped: content scripts share one global scope.
 */

const UI = '[data-chipsift-ui="folder-pick"]';

function el(tag, attrs = {}) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  return node;
}

function send(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) resolve({ ok: false, reason: chrome.runtime.lastError.message });
        else resolve(response ?? { ok: false, reason: "No answer." });
      });
    } catch (error) {
      resolve({ ok: false, reason: String(error) });
    }
  });
}

/**
 * @param {object} options
 * @param {Array<{id:string,name:string,count?:number,system?:boolean}>} options.folders
 * @param {string} [options.current]  folder to pre-select
 * @param {string} [options.title]
 * @param {string} [options.hint]
 * @returns {Promise<{id: string, name: string} | null>} null when cancelled
 */
function open(options = {}) {
  return new Promise((resolve) => {
    const folders = (options.folders || []).map((folder) => ({
      id: folder.id,
      name: folder.name,
      count: folder.count || 0,
      system: Boolean(folder.system),
    }));
    if (!folders.length) folders.push({ id: "default", name: "Screenshots", count: 0, system: true });

    let chosen = folders.find((folder) => folder.id === options.current) || folders[0];
    let settled = false;
    let creating = false;

    const root = el("div", { "data-chipsift-ui": "folder-pick", role: "presentation" });
    const card = el("div", { class: "cspCard", role: "dialog", "aria-modal": "true" });

    const heading = el("h2", { class: "cspTitle", text: options.title || "Save screenshot" });
    const hint = el("p", {
      class: "cspHint",
      text: options.hint || "Choose a folder. This one becomes the default next time.",
    });

    const list = el("div", { class: "cspList", role: "listbox", "aria-label": "Folders" });
    const rows = new Map();

    const error = el("p", { class: "cspError" });
    error.hidden = true;

    const newRow = el("div", { class: "cspNew" });
    const newInput = el("input", {
      type: "text",
      maxlength: "40",
      placeholder: "New folder name",
      "aria-label": "New folder name",
    });
    newInput.maxLength = 40;
    const newCreate = el("button", { type: "button", class: "cspBtn", text: "Create" });
    const newCancel = el("button", { type: "button", class: "cspBtn", text: "Cancel" });
    newRow.append(newInput, newCreate, newCancel);
    newRow.hidden = true;

    const actions = el("div", { class: "cspActions" });
    const newButton = el("button", { type: "button", class: "cspBtn", text: "New folder" });
    const spacer = el("span", { class: "cspSpacer" });
    const cancelButton = el("button", { type: "button", class: "cspBtn", text: "Cancel" });
    const saveButton = el("button", { type: "button", class: "cspBtn cspPrimary", text: "Save" });
    actions.append(newButton, spacer, cancelButton, saveButton);

    card.append(heading, hint, list, newRow, error, actions);
    root.append(card);

    function paintSelection() {
      for (const [id, row] of rows) {
        const active = id === chosen.id;
        row.dataset.active = String(active);
        row.setAttribute("aria-selected", String(active));
      }
      saveButton.textContent = `Save to ${chosen.name}`;
      saveButton.title = `Save in ${chosen.name}`;
    }

    function addRow(folder) {
      const row = el("button", { type: "button", class: "cspRow", role: "option" });
      const name = el("span", { class: "cspName", text: folder.name });
      const count = el("span", { class: "cspCount", text: String(folder.count) });
      row.append(name, count);
      row.addEventListener("click", () => {
        chosen = folder;
        paintSelection();
      });
      // Double-click is the Windows habit: open and be done.
      row.addEventListener("dblclick", () => finish(folder));
      row.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          finish(folder);
        }
      });
      list.appendChild(row);
      rows.set(folder.id, row);
      return row;
    }

    function focusSelected() {
      rows.get(chosen.id)?.focus();
    }

    function move(delta) {
      const index = Math.max(
        0,
        folders.findIndex((folder) => folder.id === chosen.id),
      );
      const next = (index + delta + folders.length) % folders.length;
      chosen = folders[next];
      paintSelection();
      focusSelected();
    }

    function finish(folder) {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      resolve(folder ? { id: folder.id, name: folder.name } : null);
    }

    function cancel() {
      finish(null);
    }

    function showNew(show) {
      creating = show;
      newRow.hidden = !show;
      newButton.hidden = show;
      saveButton.hidden = show;
      error.hidden = true;
      if (show) {
        newInput.value = "";
        newInput.focus();
      } else {
        focusSelected();
      }
    }

    async function create() {
      const name = newInput.value.replace(/\s+/g, " ").trim();
      if (!name) {
        newInput.focus();
        return;
      }
      newCreate.disabled = true;
      const response = await send({ type: "create-folder", name });
      newCreate.disabled = false;
      if (!response?.ok) {
        error.textContent = response?.reason || "Could not create the folder.";
        error.hidden = false;
        return;
      }
      const folder = { id: response.folder.id, name: response.folder.name, count: 0 };
      folders.push(folder);
      addRow(folder);
      chosen = folder;
      paintSelection();
      showNew(false);
      // Creating a folder during a save means "put it in the new one", so the
      // dialog is only a confirmation away from done.
      saveButton.focus();
    }

    newButton.addEventListener("click", () => showNew(true));
    newCancel.addEventListener("click", () => showNew(false));
    newCreate.addEventListener("click", create);
    newInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        create();
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        showNew(false);
      }
    });
    newInput.addEventListener("input", () => {
      error.hidden = true;
    });

    cancelButton.addEventListener("click", cancel);
    saveButton.addEventListener("click", () => finish(chosen));
    root.addEventListener("pointerdown", (event) => {
      if (event.target === root) cancel();
      event.stopPropagation();
    });

    function onKey(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (creating) showNew(false);
        else cancel();
        return;
      }
      if (creating) return;
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        finish(chosen);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        event.preventDefault();
        event.stopPropagation();
        move(1);
        return;
      }
      if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopPropagation();
        move(-1);
      }
    }

    for (const folder of folders) addRow(folder);
    paintSelection();
    document.documentElement.appendChild(root);
    // Capture phase: a page that listens for Enter or the arrow keys must not
    // act on the same keystroke that belongs to this dialog.
    document.addEventListener("keydown", onKey, true);
    requestAnimationFrame(() => {
      if (root.isConnected) focusSelected();
    });
  });
}

window.ChipSiftFolderPick = { open, UI };
})();
