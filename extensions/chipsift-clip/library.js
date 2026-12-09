/**
 * The screenshot library.
 *
 * Folders, then the images inside them, then one image at a time in a viewer
 * that can go next and back, download, and edit. All of the data lives in the
 * extension's local storage; this page only asks the worker to read or write it,
 * so the popup and the site's Saved panel see exactly the same library.
 */

const DEFAULT_FOLDER = "default";
const TOAST_MS = 3000;

const view = document.getElementById("view");
const crumbCurrent = document.getElementById("crumbCurrent");
const crumbRoot = document.querySelector('[data-crumb="root"]');
const crumbSep = document.querySelector(".crumbSep");
const viewer = document.getElementById("viewer");
const viewerImage = document.getElementById("viewerImage");
const viewerCanvas = document.getElementById("viewerCanvas");
const viewerTitle = document.getElementById("viewerTitle");
const viewerSub = document.getElementById("viewerSub");
const viewerHint = document.getElementById("viewerHint");
const editBar = document.getElementById("editBar");
const stage = document.getElementById("viewerStage");
const toast = document.getElementById("toast");
const toastText = document.getElementById("toastText");
const toastAction = document.getElementById("toastAction");
const dialog = document.getElementById("dialog");
const dialogTitle = document.getElementById("dialogTitle");
const dialogText = document.getElementById("dialogText");
const dialogBody = document.getElementById("dialogBody");
const dialogOk = document.getElementById("dialogOk");

/** Folders (default first), screenshots newest first, and where we are. */
const state = {
  folders: [],
  shots: [],
  folderId: null,
  viewerIndex: -1,
  edit: null,
  dialog: null,
};

/* --------------------------------- helpers --------------------------------- */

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

function escapeHtml(value) {
  return String(value ?? "")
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
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fileLabel(shot) {
  if (shot.fileName) return shot.fileName;
  const name = String(shot.title || "page")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50);
  return `chipsift-${name || "screenshot"}.png`;
}

function folderById(id) {
  return state.folders.find((folder) => folder.id === id) || null;
}

function shotFolder(id) {
  const shot = state.shots.find((entry) => entry.id === id);
  return shot ? folderById(shot.folderId) : null;
}

/** The screenshots in the folder being shown, newest first. */
function currentShots() {
  if (!state.folderId) return state.shots;
  return state.shots.filter((shot) => shot.folderId === state.folderId);
}

function currentShot() {
  return currentShots()[state.viewerIndex] || null;
}

async function reload() {
  const response = await send({ type: "read-library" });
  if (!response?.ok) {
    view.innerHTML = `<div class="empty"><strong>Could not read the library</strong><span>${escapeHtml(
      response?.reason || "Try reopening this page.",
    )}</span></div>`;
    return;
  }
  state.folders = response.folders || [];
  state.shots = response.screenshots || [];
  render();
}

/* -------------------------------- the toast -------------------------------- */

let toastTimer = null;
let toastHandler = null;

/**
 * A small confirmation that leaves on its own.
 *
 * Three seconds, and the page stays usable while it is there - it is a receipt,
 * not a step. When there is something to do about the save ("Change" which
 * folder, "Show" where it went) that one action is offered inside the toast.
 */
function showToast(text, options = {}) {
  const { action = null, onAction = null, ms = TOAST_MS } = options;
  clearTimeout(toastTimer);
  toastText.textContent = text;

  if (action && onAction) {
    toastAction.hidden = false;
    toastAction.textContent = action;
    toastHandler = () => {
      hideToast();
      onAction();
    };
  } else {
    toastAction.hidden = true;
    toastAction.textContent = "";
    toastHandler = null;
  }

  toast.dataset.show = "true";
  if (ms > 0) toastTimer = setTimeout(hideToast, ms);
}

function hideToast() {
  clearTimeout(toastTimer);
  toast.dataset.show = "false";
  toastHandler = null;
}

toastAction.addEventListener("click", () => toastHandler?.());

/* --------------------------------- folders --------------------------------- */

function folderThumbs(folder) {
  const shots = state.shots.filter((shot) => shot.folderId === folder.id).slice(0, 4);
  if (!shots.length) return `<div class="folderThumbs"></div>`;
  const shape =
    shots.length === 1 ? " single" : shots.length === 2 ? " duo" : shots.length === 3 ? " triple" : "";
  return `<div class="folderThumbs${shape}">${shots
    .map(
      (shot) =>
        `<img src="${shot.dataUrl}" alt="" loading="lazy" />`,
    )
    .join("")}</div>`;
}

function renderFolders() {
  const cards = state.folders
    .map((folder) => {
      const custom = folder.id !== DEFAULT_FOLDER;
      return `
        <div class="folderCard" data-folder="${escapeHtml(folder.id)}">
          <button type="button" class="folderOpen" data-open="${escapeHtml(folder.id)}">
            <div class="folderTab">${folderThumbs(folder)}</div>
            <div class="folderName">
              <span>${escapeHtml(folder.name)}</span>
              <em class="count">${folder.count}</em>
            </div>
          </button>
          ${
            custom
              ? `<div class="folderTools">
                   <button type="button" class="linkish" data-rename="${escapeHtml(folder.id)}">Rename</button>
                   <button type="button" class="linkish danger" data-remove-folder="${escapeHtml(folder.id)}">Delete</button>
                 </div>`
              : `<div class="folderTools"><span class="folderHint">Everything goes here by default</span></div>`
          }
        </div>`;
    })
    .join("");

  view.innerHTML = `
    <div class="sectionHead">
      <h2>Folders</h2>
      <p class="fine">${state.shots.length} screenshot${state.shots.length === 1 ? "" : "s"} in ${state.folders.length} folder${
        state.folders.length === 1 ? "" : "s"
      }</p>
    </div>
    <div class="grid folders">${cards}</div>`;
}

function renderShots() {
  const folder = folderById(state.folderId);
  if (!folder) {
    openFolder(null);
    return;
  }

  const shots = currentShots();
  if (!shots.length) {
    view.innerHTML = `
      <div class="empty">
        <strong>${escapeHtml(folder.name)} is empty</strong>
        <span>Take a screenshot with the Clips icon, then save it here.</span>
      </div>`;
    return;
  }

  view.innerHTML = `
    <div class="sectionHead">
      <h2>${escapeHtml(folder.name)}</h2>
      <p class="fine">${shots.length} screenshot${shots.length === 1 ? "" : "s"}</p>
    </div>
    <div class="grid shots">
      ${shots
        .map(
          (shot) => `
        <button type="button" class="shotCard" data-shot="${escapeHtml(shot.id)}">
          <div class="shotThumb">
            <img src="${shot.dataUrl}" alt="${escapeHtml(shot.title || "Screenshot")}" loading="lazy" />
            ${shot.editedAt ? `<span class="badge">Edited</span>` : ""}
          </div>
          <div class="shotBody">
            <p class="shotTitle">${escapeHtml(shot.title || shot.url || "Screenshot")}</p>
            <p class="fine">${escapeHtml(shot.label || stampLabel(shot.createdAt))}</p>
          </div>
        </button>`,
        )
        .join("")}
    </div>`;
}

function render() {
  const folder = folderById(state.folderId);
  crumbCurrent.textContent = folder ? folder.name : "All screenshots";
  crumbRoot.hidden = !folder;
  crumbSep.hidden = !folder;
  if (folder) renderShots();
  else renderFolders();
}

function openFolder(id) {
  state.folderId = id || null;
  state.viewerIndex = -1;
  const next = id ? `#${id}` : "";
  if (location.hash !== next) {
    history.pushState(null, "", `${location.pathname}${location.search}${next}`);
  }
  render();
}

/* --------------------------------- viewer ---------------------------------- */

function openViewer(id) {
  const shots = currentShots();
  const index = shots.findIndex((shot) => shot.id === id);
  if (index < 0) return;
  state.viewerIndex = index;
  stopEdit(true);
  paintViewer();
  viewer.hidden = false;
  document.body.style.overflow = "hidden";
  document.querySelector('[data-act="close"]')?.focus();
}

function closeViewer() {
  stopEdit(true);
  viewer.hidden = true;
  state.viewerIndex = -1;
  document.body.style.overflow = "";
}

function stepViewer(delta) {
  if (viewer.hidden || state.edit) return;
  const shots = currentShots();
  if (shots.length < 2) return;
  const next = (state.viewerIndex + delta + shots.length) % shots.length;
  state.viewerIndex = next;
  paintViewer();
}

function paintViewer() {
  const shot = currentShot();
  if (!shot) {
    closeViewer();
    return;
  }
  const shots = currentShots();
  const folder = folderById(shot.folderId);

  viewerImage.hidden = false;
  viewerImage.src = shot.dataUrl;
  viewerImage.alt = shot.title ? `Screenshot of ${shot.title}` : "Screenshot";
  viewerCanvas.hidden = true;

  viewerTitle.textContent = shot.title || shot.url || "Screenshot";
  const bits = [
    `${state.viewerIndex + 1} of ${shots.length}`,
    shot.label || stampLabel(shot.createdAt),
    folder?.name || "Screenshots",
  ];
  if (shot.editedAt) bits.push("edited");
  viewerSub.textContent = bits.filter(Boolean).join(" · ");

  viewerHint.textContent =
    shots.length > 1 ? "Use the arrows or the ← → keys to move between screenshots." : "";
  editBar.hidden = true;
  stage.classList.remove("editing");

  const prev = viewer.querySelector('[data-act="prev"]');
  const next = viewer.querySelector('[data-act="next"]');
  prev.disabled = shots.length < 2;
  next.disabled = shots.length < 2;
}

/* --------------------------------- editing --------------------------------- */

/**
 * Editing works on one canvas.
 *
 * Rotating and cropping both produce a new bitmap, so the canvas is the working
 * copy and the original image is kept beside it for Reset. The preview draws the
 * crop rectangle onto the canvas instead of positioning an element over it,
 * which keeps the box exactly on the pixels however the image is scaled.
 */
function canvasFrom(source) {
  const canvas = document.createElement("canvas");
  canvas.width = source.naturalWidth || source.width;
  canvas.height = source.naturalHeight || source.height;
  canvas.getContext("2d").drawImage(source, 0, 0);
  return canvas;
}

function startEdit() {
  const shot = currentShot();
  if (!shot) return;

  const image = new Image();
  image.onload = () => {
    const working = canvasFrom(image);
    state.edit = {
      shotId: shot.id,
      base: working,
      canvas: working,
      dirty: false,
      crop: null,
      drag: null,
    };
    viewerImage.hidden = true;
    viewerCanvas.hidden = false;
    editBar.hidden = false;
    stage.classList.add("editing");
    viewerHint.textContent = "Drag on the image to choose a crop, or rotate it. Save writes it back to this folder.";
    drawEditPreview();
    updateEditButtons();
  };
  image.onerror = () => showToast("That image could not be opened.", { ms: TOAST_MS });
  image.src = shot.dataUrl;
}

function stopEdit(quiet = false) {
  if (!state.edit) return;
  state.edit = null;
  viewerCanvas.hidden = true;
  viewerImage.hidden = false;
  editBar.hidden = true;
  stage.classList.remove("editing");
  viewerHint.textContent = "";
  if (!quiet) paintViewer();
}

function drawEditPreview() {
  const edit = state.edit;
  if (!edit) return;
  const { canvas } = edit;
  viewerCanvas.width = canvas.width;
  viewerCanvas.height = canvas.height;
  const context = viewerCanvas.getContext("2d");
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(canvas, 0, 0);

  if (edit.crop) {
    const { x, y, w, h } = edit.crop;
    const line = Math.max(2, Math.round(canvas.width / 320));
    context.save();
    context.fillStyle = "rgba(0, 0, 0, 0.45)";
    context.beginPath();
    context.rect(0, 0, canvas.width, canvas.height);
    context.rect(x, y, w, h);
    context.fill("evenodd");
    context.strokeStyle = "#a3e635";
    context.lineWidth = line;
    context.setLineDash([line * 2, line * 1.4]);
    context.strokeRect(x, y, w, h);
    context.restore();
  }
}

function updateEditButtons() {
  const edit = state.edit;
  const crop = viewer.querySelector('[data-act="crop-apply"]');
  const reset = viewer.querySelector('[data-act="reset"]');
  const save = viewer.querySelector('[data-act="save-edit"]');
  if (crop) crop.disabled = !edit?.crop || edit.crop.w < 4 || edit.crop.h < 4;
  if (reset) reset.disabled = !edit?.dirty;
  if (save) save.disabled = !edit?.dirty;
}

function rotateEdit(direction) {
  const edit = state.edit;
  if (!edit) return;
  const source = edit.canvas;
  const rotated = document.createElement("canvas");
  rotated.width = source.height;
  rotated.height = source.width;
  const context = rotated.getContext("2d");
  context.translate(rotated.width / 2, rotated.height / 2);
  context.rotate((direction === "left" ? -1 : 1) * (Math.PI / 2));
  context.drawImage(source, -source.width / 2, -source.height / 2);

  edit.canvas = rotated;
  edit.crop = null;
  edit.dirty = true;
  drawEditPreview();
  updateEditButtons();
}

function applyCrop() {
  const edit = state.edit;
  if (!edit?.crop) return;
  const { x, y, w, h } = edit.crop;
  const cropped = document.createElement("canvas");
  cropped.width = Math.max(1, Math.round(w));
  cropped.height = Math.max(1, Math.round(h));
  cropped.getContext("2d").drawImage(edit.canvas, x, y, w, h, 0, 0, cropped.width, cropped.height);

  edit.canvas = cropped;
  edit.crop = null;
  edit.dirty = true;
  drawEditPreview();
  updateEditButtons();
}

function resetEdit() {
  const edit = state.edit;
  if (!edit) return;
  edit.canvas = edit.base;
  edit.crop = null;
  edit.dirty = false;
  drawEditPreview();
  updateEditButtons();
}

async function saveEdit() {
  const edit = state.edit;
  if (!edit?.dirty) return;
  const save = viewer.querySelector('[data-act="save-edit"]');
  save.disabled = true;
  save.textContent = "Saving…";

  const dataUrl = edit.canvas.toDataURL("image/png");
  const response = await send({ type: "update-screenshot", id: edit.shotId, dataUrl });

  save.textContent = "Save";
  if (!response?.ok) {
    save.disabled = false;
    showToast(response?.reason || "Could not save the edit.", { ms: TOAST_MS });
    return;
  }

  const folder = shotFolder(edit.shotId);
  state.edit = null;
  await reload();
  paintViewer();
  showToast(`Saved to ${folder?.name || "Screenshots"}`, {
    action: "Show folder",
    onAction: () => {
      closeViewer();
      openFolder(folder?.id || DEFAULT_FOLDER);
    },
  });
}

/* -------------------------------- crop drag -------------------------------- */

function canvasPoint(event) {
  const canvas = viewerCanvas;
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * canvas.width;
  const y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  return {
    x: Math.max(0, Math.min(canvas.width, x)),
    y: Math.max(0, Math.min(canvas.height, y)),
  };
}

viewerCanvas.addEventListener("pointerdown", (event) => {
  const edit = state.edit;
  if (!edit || event.button !== 0) return;
  event.preventDefault();
  const point = canvasPoint(event);
  edit.drag = point;
  edit.crop = { x: point.x, y: point.y, w: 0, h: 0 };
  viewerCanvas.setPointerCapture(event.pointerId);
  drawEditPreview();
});

viewerCanvas.addEventListener("pointermove", (event) => {
  const edit = state.edit;
  if (!edit?.drag) return;
  const point = canvasPoint(event);
  const start = edit.drag;
  edit.crop = {
    x: Math.min(start.x, point.x),
    y: Math.min(start.y, point.y),
    w: Math.abs(point.x - start.x),
    h: Math.abs(point.y - start.y),
  };
  drawEditPreview();
});

function endCropDrag() {
  const edit = state.edit;
  if (!edit?.drag) return;
  edit.drag = null;
  if (edit.crop && (edit.crop.w < 4 || edit.crop.h < 4)) edit.crop = null;
  drawEditPreview();
  updateEditButtons();
}

viewerCanvas.addEventListener("pointerup", endCropDrag);
viewerCanvas.addEventListener("pointercancel", endCropDrag);

/* --------------------------------- actions --------------------------------- */

async function downloadShot(shot) {
  const link = document.createElement("a");
  link.href = shot.dataUrl;
  link.download = fileLabel(shot);
  document.body.appendChild(link);
  link.click();
  link.remove();
  showToast("Download started");
}

async function deleteShot(id) {
  const shot = state.shots.find((entry) => entry.id === id);
  if (!shot) return;
  const confirmed = await askConfirm({
    title: "Delete this screenshot?",
    text: "It will be removed from this device. This cannot be undone.",
    submit: "Delete",
    danger: true,
  });
  if (!confirmed) return;

  await send({ type: "delete-screenshot", id });
  const wasOpen = !viewer.hidden && currentShot()?.id === id;
  await reload();
  if (wasOpen) {
    const shots = currentShots();
    if (!shots.length) closeViewer();
    else {
      state.viewerIndex = Math.min(state.viewerIndex, shots.length - 1);
      paintViewer();
    }
  }
  showToast("Screenshot deleted");
}

async function moveShot(id) {
  const shot = state.shots.find((entry) => entry.id === id);
  if (!shot) return;
  const from = shot.folderId;
  const target = await askFolder({
    title: "Move to folder",
    text: "The screenshot keeps its date and its name; only the folder changes.",
    current: shot.folderId,
  });
  if (!target || target === shot.folderId) return;

  const response = await send({ type: "move-screenshot", id, folderId: target });
  if (!response?.ok) {
    showToast(response?.reason || "Could not move it.");
    return;
  }

  const folder = folderById(target);
  await reload();

  // Follow the screenshot into its new folder. Leaving the viewer on the old
  // folder would silently swap the image for whichever one took its index.
  if (!viewer.hidden) {
    state.folderId = target;
    const hash = `#${target}`;
    if (location.hash !== hash) {
      history.pushState(null, "", `${location.pathname}${location.search}${hash}`);
    }
    state.viewerIndex = Math.max(
      0,
      currentShots().findIndex((entry) => entry.id === id),
    );
    render();
    paintViewer();
  }

  showToast(`Moved to ${folder?.name || "Screenshots"}`);
}

/* --------------------------------- dialogs --------------------------------- */

function openDialog({ title, text = "", submit = "Create", body, onSubmit, showOk = true, danger = false }) {
  dialogTitle.textContent = title;
  dialogText.textContent = text;
  dialogBody.innerHTML = "";
  if (body) dialogBody.appendChild(body);
  dialogOk.textContent = submit;
  dialogOk.className = `btn primary${danger ? " danger" : ""}`;
  dialogOk.hidden = !showOk;

  const cancel = dialog.querySelector('[data-dialog="cancel"]');
  cancel.textContent = showOk ? "Cancel" : "Close";

  dialog.hidden = false;
  const focusable = dialogBody.querySelector("input, button");
  focusable?.focus();
  if (focusable?.select) focusable.select();

  return new Promise((resolve) => {
    state.dialog = { resolve, onSubmit };
  });
}

function closeDialog(result) {
  const current = state.dialog;
  state.dialog = null;
  dialog.hidden = true;
  current?.resolve(result ?? null);
}

function askText({ title, text, value = "", submit = "Create", placeholder = "" }) {
  const input = document.createElement("input");
  input.type = "text";
  input.maxLength = 40;
  input.value = value;
  input.placeholder = placeholder;
  input.setAttribute("aria-label", title);

  return openDialog({
    title,
    text,
    submit,
    body: input,
    onSubmit: () => {
      const name = input.value.replace(/\s+/g, " ").trim();
      if (!name) {
        input.focus();
        return;
      }
      closeDialog(name);
    },
  });
}

function askConfirm({ title, text, submit, danger = false }) {
  return openDialog({
    title,
    text,
    submit,
    danger,
    onSubmit: () => closeDialog(true),
    showOk: true,
  }).then((result) => result === true);
}

function askFolder({ title, text, current }) {
  const list = document.createElement("div");
  list.className = "dialogList";

  const buttons = state.folders.map((folder) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.active = String(folder.id === current);
    button.innerHTML = `<span>${escapeHtml(folder.name)}</span><em class="count">${folder.count}</em>`;
    button.addEventListener("click", () => closeDialog(folder.id));
    list.appendChild(button);
    return button;
  });

  return openDialog({
    title,
    text,
    submit: "Cancel",
    body: list,
    showOk: false,
  }).then((value) => value);
}

async function newFolder() {
  const name = await askText({
    title: "New folder",
    text: "Name it something you will recognise later. Screenshots can be moved in at any time.",
    submit: "Create",
    placeholder: "For example: Chip shortages",
  });
  if (!name) return;

  const response = await send({ type: "create-folder", name });
  if (!response?.ok) {
    showToast(response?.reason || "Could not create the folder.");
    return;
  }
  await reload();
  showToast(`Folder "${name}" created`, {
    action: "Open",
    onAction: () => openFolder(response.folder.id),
  });
}

async function renameFolder(id) {
  const folder = folderById(id);
  if (!folder) return;
  const name = await askText({
    title: "Rename folder",
    text: "The screenshots inside are not moved.",
    value: folder.name,
    submit: "Rename",
  });
  if (!name || name === folder.name) return;

  const response = await send({ type: "rename-folder", id, name });
  if (!response?.ok) {
    showToast(response?.reason || "Could not rename the folder.");
    return;
  }
  await reload();
  showToast(`Renamed to "${name}"`);
}

async function removeFolder(id) {
  const folder = folderById(id);
  if (!folder) return;
  const confirmed = await askConfirm({
    title: `Delete "${folder.name}"?`,
    text: `${folder.count} screenshot${folder.count === 1 ? "" : "s"} will move to Screenshots, not be deleted.`,
    submit: "Delete folder",
    danger: true,
  });
  if (!confirmed) return;

  const response = await send({ type: "delete-folder", id });
  if (!response?.ok) {
    showToast(response?.reason || "Could not delete the folder.");
    return;
  }
  await reload();
  if (state.folderId === id) openFolder(null);
  showToast(`Folder deleted${response.moved ? ` · ${response.moved} moved to Screenshots` : ""}`);
}

/* --------------------------------- events ---------------------------------- */

view.addEventListener("click", (event) => {
  const open = event.target.closest("[data-open]");
  if (open) return openFolder(open.dataset.open);

  const shot = event.target.closest("[data-shot]");
  if (shot) return openViewer(shot.dataset.shot);

  const rename = event.target.closest("[data-rename]");
  if (rename) return renameFolder(rename.dataset.rename);

  const remove = event.target.closest("[data-remove-folder]");
  if (remove) return removeFolder(remove.dataset.removeFolder);
});

document.getElementById("newFolder").addEventListener("click", newFolder);
crumbRoot.addEventListener("click", () => openFolder(null));

viewer.addEventListener("click", (event) => {
  const action = event.target.closest("[data-act]")?.dataset.act;
  const shot = currentShot();
  if (!action) return;

  if (action === "close") return closeViewer();
  if (action === "prev") return stepViewer(-1);
  if (action === "next") return stepViewer(1);
  if (action === "download" && shot) return downloadShot(shot);
  if (action === "delete" && shot) return deleteShot(shot.id);
  if (action === "move" && shot) {
    if (state.edit) stopEdit();
    return moveShot(shot.id);
  }
  if (action === "edit") return state.edit ? stopEdit() : startEdit();
  if (action === "rotate-left") return rotateEdit("left");
  if (action === "rotate-right") return rotateEdit("right");
  if (action === "crop-apply") return applyCrop();
  if (action === "reset") return resetEdit();
  if (action === "cancel-edit") return stopEdit();
  if (action === "save-edit") return saveEdit();
});

// Clicking the dark surround closes the viewer, the way a lightbox does - but
// only the surround, so a click meant for the image never dismisses it.
stage.addEventListener("click", (event) => {
  if (event.target === stage) closeViewer();
});

dialog.addEventListener("click", (event) => {
  if (event.target === dialog) return closeDialog(null);
  if (event.target.closest('[data-dialog="cancel"]')) return closeDialog(null);
  if (event.target.closest('[data-dialog="ok"]')) {
    if (state.dialog?.onSubmit) state.dialog.onSubmit();
    else closeDialog(true);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!dialog.hidden) return closeDialog(null);
    if (state.edit) return stopEdit();
    if (!viewer.hidden) return closeViewer();
    return;
  }

  if (!dialog.hidden && event.key === "Enter" && state.dialog?.onSubmit) {
    event.preventDefault();
    state.dialog.onSubmit();
    return;
  }

  if (viewer.hidden || state.edit) return;
  if (event.key === "ArrowLeft") stepViewer(-1);
  if (event.key === "ArrowRight") stepViewer(1);
});

document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "n" && dialog.hidden) {
    event.preventDefault();
    newFolder();
  }
});

window.addEventListener("hashchange", () => {
  const id = location.hash.replace(/^#/, "");
  state.folderId = id || null;
  if (viewer.hidden === false) closeViewer();
  render();
});

// A screenshot saved from another tab, or an edit made in another window,
// should appear without a reload.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (!changes.screenshots && !changes.shotFolders) return;
  reload();
});

/* ---------------------------------- start ---------------------------------- */

function init() {
  const id = location.hash.replace(/^#/, "");
  state.folderId = id || null;
  reload();
}

init();
