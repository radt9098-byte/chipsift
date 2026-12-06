(() => {
/**
 * Freeze-frame snip, like Snipping Tool.
 *
 * The flow is: capture the visible tab -> show that image full-screen under a
 * dimmer -> drag a box -> crop the image to exactly that box.
 *
 * Why freeze first instead of cropping the live page: the crop has to match what
 * the visitor saw. If the page keeps scrolling or animating under the selection,
 * the saved image is not the rectangle that was chosen. Freezing removes that
 * whole class of bug, and it lets the selection be cut in page pixels without
 * asking the page's layout anything.
 *
 * Plain script, IIFE-wrapped: content scripts share one global scope.
 */

const MIN_SIZE = 8; // screen px; a click without a drag is not a snip

const UI = '[data-chipsift-ui="snip"]';

function el(tag, attrs = {}) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  return node;
}

/**
 * @param {object} options
 * @param {string} options.dataUrl  the frozen image of the visible tab
 * @param {(result: object) => void} options.onDone  { dataUrl, rect } or { cancelled: true }
 */
function create(options) {
  let root = null;
  let canvas = null;
  let selection = null;
  let actions = null;
  let hint = null;
  let start = null;
  let rect = null;
  let done = false;

  function finish(result) {
    if (done) return;
    done = true;
    window.removeEventListener("keydown", onKey, true);
    root?.remove();
    root = null;
    options.onDone?.(result);
  }

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish({ cancelled: true });
    }
    if (event.key === "Enter" && rect && rect.w >= MIN_SIZE && rect.h >= MIN_SIZE) {
      event.preventDefault();
      event.stopPropagation();
      save();
    }
  }

  /** Crop the frozen image to `rect` (screen pixels) and hand it back. */
  async function cropTo(r) {
    const scaleX = canvas.width / window.innerWidth;
    const scaleY = canvas.height / window.innerHeight;
    const sx = Math.max(0, Math.round(r.x * scaleX));
    const sy = Math.max(0, Math.round(r.y * scaleY));
    const sw = Math.min(canvas.width - sx, Math.round(r.w * scaleX));
    const sh = Math.min(canvas.height - sy, Math.round(r.h * scaleY));
    if (sw < 1 || sh < 1) return null;

    const out = document.createElement("canvas");
    out.width = sw;
    out.height = sh;
    const context = out.getContext("2d");
    context.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
    return { dataUrl: out.toDataURL("image/png"), width: sw, height: sh };
  }

  async function save() {
    if (!rect || rect.w < MIN_SIZE || rect.h < MIN_SIZE) {
      if (hint) hint.textContent = "Drag a box first, then press Enter.";
      return;
    }
    const cropped = await cropTo(rect);
    if (!cropped) {
      if (hint) hint.textContent = "That area was too small. Drag a bigger box.";
      return;
    }
    finish({ ...cropped, rect });
  }

  function paintSelection(r) {
    if (!selection) return;
    selection.style.left = `${r.x}px`;
    selection.style.top = `${r.y}px`;
    selection.style.width = `${r.w}px`;
    selection.style.height = `${r.h}px`;
    selection.dataset.size = `${Math.round(r.w)} x ${Math.round(r.h)}`;
    positionActions(r);
  }

  /**
   * Keep the Save/Cancel buttons inside the viewport and clear of the box, so
   * they never sit on the thing being captured.
   */
  function positionActions(r) {
    if (!actions) return;
    const gap = 10;
    const below = r.y + r.h + gap;
    const fitsBelow = below + 44 < window.innerHeight;
    actions.style.top = fitsBelow ? `${below}px` : `${Math.max(8, r.y - 44)}px`;
    actions.style.left = `${Math.min(Math.max(8, r.x), Math.max(8, window.innerWidth - 200))}px`;
  }

  function normalise(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    return { x, y, w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }

  /**
   * Four rectangles around the hole: a dimmer that leaves the selection crisp.
   * `r === null` means nothing is selected yet, so one band covers everything.
   */
  function bandsFor(state, r) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const set = (node, x, y, w, h) => {
      if (!node) return;
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.style.width = `${Math.max(0, w)}px`;
      node.style.height = `${Math.max(0, h)}px`;
    };
    if (!r) {
      set(state.top, 0, 0, width, height);
      set(state.bottom, 0, 0, 0, 0);
      set(state.left, 0, 0, 0, 0);
      set(state.right, 0, 0, 0, 0);
      return;
    }
    set(state.top, 0, 0, width, r.y);
    set(state.bottom, 0, r.y + r.h, width, height - (r.y + r.h));
    set(state.left, 0, r.y, r.x, r.h);
    set(state.right, r.x + r.w, r.y, width - (r.x + r.w), r.h);
  }

  function mount() {
    root = el("div", { "data-chipsift-ui": "snip" });

    canvas = el("canvas");
    const image = new Image();
    image.onload = () => {
      // Backing store at native resolution so the crop is not upscaled.
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(image.naturalWidth) || Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(image.naturalHeight) || Math.round(window.innerHeight * dpr);
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    };
    image.src = options.dataUrl;
    root.appendChild(canvas);

    const top = el("div", { "data-band": "top" });
    const bottom = el("div", { "data-band": "bottom" });
    const left = el("div", { "data-band": "left" });
    const right = el("div", { "data-band": "right" });
    root.append(top, bottom, left, right);

    selection = el("div", { "data-selection": "" });
    selection.hidden = true;
    root.appendChild(selection);

    hint = el("div", { "data-hint": "" });
    hint.textContent = "Drag a box to snip. Esc to cancel.";
    root.appendChild(hint);

    actions = el("div", { "data-actions": "" });
    const saveButton = el("button", { type: "button", "data-primary": "true" });
    saveButton.textContent = "Save";
    saveButton.addEventListener("click", (event) => {
      event.stopPropagation();
      save();
    });
    const cancelButton = el("button", { type: "button" });
    cancelButton.textContent = "Cancel";
    cancelButton.addEventListener("click", (event) => {
      event.stopPropagation();
      finish({ cancelled: true });
    });
    actions.append(saveButton, cancelButton);
    actions.hidden = true;
    root.appendChild(actions);

    const state = { top, bottom, left, right };
    bandsFor(state, null);
    // Recompute bands on resize so the dimmer still covers the page.
    const onResize = () => bandsFor(state, rect);
    window.addEventListener("resize", onResize);

    root.addEventListener("pointerdown", (event) => {
      if (event.target.closest("[data-actions]")) return;
      event.preventDefault();
      start = { x: event.clientX, y: event.clientY };
      rect = { ...start, w: 0, h: 0 };
      selection.hidden = false;
      actions.hidden = false;
      paintSelection(rect);
      bandsFor(state, rect);
      root.setPointerCapture?.(event.pointerId);
    });

    root.addEventListener("pointermove", (event) => {
      if (!start) return;
      rect = normalise(start, { x: event.clientX, y: event.clientY });
      paintSelection(rect);
      bandsFor(state, rect);
    });

    root.addEventListener("pointerup", (event) => {
      if (!start) return;
      // Use the drag that was already tracked; recomputing from the release
      // point would shrink a correct box to a sliver if the pointer moved off.
      start = null;
      if (!rect || rect.w < MIN_SIZE || rect.h < MIN_SIZE) {
        rect = null;
        selection.hidden = true;
        actions.hidden = true;
        bandsFor(state, null);
        hint.textContent = "Drag a box to snip. Esc to cancel.";
        return;
      }
      if (event.target === root) {
        /* released over the dimmer; the tracked rect stands */
      }
      hint.textContent = "Enter to save, Esc to cancel.";
      paintSelection(rect);
      bandsFor(state, rect);
    });

    document.documentElement.appendChild(root);
    window.addEventListener("keydown", onKey, true);
  }

  mount();
  return {
    destroy: () => finish({ cancelled: true }),
  };
}

window.ChipSiftSnip = { create, MIN_SIZE };
})();
