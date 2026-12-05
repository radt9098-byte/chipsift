(() => {
/**
 * The markup layer: pencil, arrow, box, text note and eraser, drawn on top of
 * any page.
 *
 * Ground rules, for the same reasons the highlighter has them:
 *
 *   1. The page is never edited. Everything lives in one overlay element that is
 *      click-through unless a tool is picked, so a page with a hundred old marks
 *      still scrolls and clicks normally.
 *   2. Coordinates are page coordinates (document pixels, not viewport pixels),
 *      so a drawing stays on its paragraph when the page scrolls.
 *   3. A mark records the block of text under it and that block's rectangle.
 *      When the page re-renders, the block is found again and the mark is moved
 *      by the difference. That is what keeps a circle around a word circling the
 *      word after an advert loads. If the block cannot be found the mark stays
 *      where it was, dimmed, and is never deleted.
 *
 * While a tool is active the page must not react to drags, and text must not be
 * selected instead of drawn on. That is handled by one capture-phase listener on
 * window that stops pointer/click events, except over our own toolbar and notes.
 *
 * Plain script, IIFE-wrapped: content scripts from one extension share a global
 * scope, so an unwrapped file collides with the others.
 */

const PEN_COLORS = {
  red: "#ef4444",
  blue: "#2563eb",
  green: "#16a34a",
  black: "#111827",
};

const TOOLS = ["ink", "arrow", "box", "text", "erase"];
const MIN_STROKE = 4; // page px; shorter than this is a stray click
const ERASE_RADIUS = 10;

const UI = '[data-chipsift-ui]';

function newId() {
  return `mk_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function svgEl(name, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

function pagePoint(event) {
  return { x: event.clientX + window.scrollX, y: event.clientY + window.scrollY };
}

/** Distance from a point to a segment, for the eraser. */
function distanceToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/**
 * Build the overlay. Returns a small API; the caller owns the data and storage.
 *
 * @param {object} options
 * @param {(mark: object) => Promise<void>} options.onMark    a finished drawing
 * @param {(id: string) => Promise<void>}   options.onDelete  an erased mark
 * @param {() => Promise<void>}             options.onUndo    remove the last mark
 * @param {(x: number, y: number) => (object|null)} options.anchorAt page point -> anchor
 * @param {(anchor: object|null) => {dx: number, dy: number, lost: boolean}} options.deltaFor
 */
function create(options = {}) {
  const { onMark, onDelete, onUndo, onMove, anchorAt } = options;

  let root = null;
  let svg = null;
  let noteLayer = null;
  let toolbar = null;
  let enabled = false;
  let tool = null;
  let color = "red";
  let marks = [];
  let deltaFor = () => ({ dx: 0, dy: 0, lost: false });
  let draft = null;
  let draftNode = null;
  let editing = null;

  if (typeof options.deltaFor === "function") deltaFor = options.deltaFor;

  /* ------------------------------- the layers ------------------------------ */

  function ensureRoot() {
    if (root && root.isConnected) return root;

    root = document.createElement("div");
    root.setAttribute("data-chipsift-ui", "marks");
    root.dataset.enabled = "false";

    svg = svgEl("svg", { xmlns: "http://www.w3.org/2000/svg" });

    const defs = svgEl("defs");
    for (const [name, fill] of Object.entries(PEN_COLORS)) {
      const marker = svgEl("marker", {
        id: `chipsift-arrow-${name}`,
        viewBox: "0 0 10 10",
        refX: "8",
        refY: "5",
        markerWidth: "6",
        markerHeight: "6",
        orient: "auto-start-reverse",
      });
      marker.appendChild(svgEl("path", { d: "M 0 0 L 10 5 L 0 10 z", fill }));
      defs.appendChild(marker);
    }
    svg.appendChild(defs);

    noteLayer = document.createElement("div");
    noteLayer.setAttribute("data-chipsift-notes", "");

    root.appendChild(svg);
    root.appendChild(noteLayer);
    // documentElement, not body: body has the site's margins, and observing
    // body for repaints must not see our own redraw.
    document.documentElement.appendChild(root);
    return root;
  }

  function applyState() {
    if (root) {
      root.dataset.enabled = String(enabled);
      root.dataset.tool = tool || "";
    }
    if (toolbar) {
      toolbar.hidden = !enabled;
      for (const button of toolbar.querySelectorAll("[data-tool]")) {
        const on = button.dataset.tool === tool;
        button.dataset.active = String(on);
        button.setAttribute("aria-pressed", String(on));
      }
      for (const button of toolbar.querySelectorAll("[data-pen]")) {
        button.dataset.active = String(button.dataset.pen === color);
      }
    }
  }

  /* -------------------------------- toolbar -------------------------------- */

  const TOOL_LABELS = [
    { id: "ink", label: "Pencil", hint: "Draw freehand" },
    { id: "arrow", label: "Arrow", hint: "Drag to point at something" },
    { id: "box", label: "Box", hint: "Drag to outline an area" },
    { id: "text", label: "Text", hint: "Click to place a note" },
    { id: "erase", label: "Eraser", hint: "Click a mark to remove it" },
  ];

  function buildToolbar() {
    const bar = document.createElement("div");
    bar.setAttribute("data-chipsift-ui", "toolbar");
    bar.hidden = !enabled;
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Mark up this page");

    const title = document.createElement("span");
    title.className = "cs-title";
    title.textContent = "Mark up";
    bar.appendChild(title);

    for (const entry of TOOL_LABELS) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.tool = entry.id;
      button.title = `${entry.label} - ${entry.hint}`;
      button.setAttribute("aria-label", entry.label);
      button.textContent = entry.label;
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        // Clicking the active tool puts it down, so the page becomes usable
        // again without closing the bar.
        tool = tool === entry.id ? null : entry.id;
        applyState();
      });
      bar.appendChild(button);
    }

    const sep = document.createElement("span");
    sep.className = "cs-sep";
    bar.appendChild(sep);

    for (const [name, pen] of Object.entries(PEN_COLORS)) {
      const swatch = document.createElement("button");
      swatch.type = "button";
      swatch.dataset.pen = name;
      swatch.className = "cs-pen";
      swatch.title = `${name} pen`;
      swatch.setAttribute("aria-label", `${name} pen`);
      swatch.style.setProperty("--pen", pen);
      swatch.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        color = name;
        // Picking a colour while the eraser is active should start drawing, not
        // recolour an eraser that has no colour.
        if (!tool || tool === "erase") tool = "ink";
        applyState();
      });
      bar.appendChild(swatch);
    }

    const undo = document.createElement("button");
    undo.type = "button";
    undo.dataset.act = "undo";
    undo.textContent = "Undo";
    undo.title = "Remove the last mark";
    undo.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (onUndo) await onUndo();
    });
    bar.appendChild(undo);

    const close = document.createElement("button");
    close.type = "button";
    close.dataset.act = "close";
    close.className = "cs-close";
    close.textContent = "Done";
    close.title = "Finish marking up (marks are kept)";
    close.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      enable(false);
    });
    bar.appendChild(close);

    return bar;
  }

  /* -------------------------------- drawing -------------------------------- */

  /** True for events over our toolbar or a note being typed in. */
  function isOwnUi(target) {
    if (!target || typeof target.closest !== "function") return false;
    if (!target.closest(UI)) return false;
    return Boolean(target.closest('[data-chipsift-ui="toolbar"], [data-chipsift-ui="note"]'));
  }

  // Capture phase on window: runs before the page's own handlers, so a drag with
  // a tool picked never selects text or follows a link. The overlay itself is
  // click-through (pointer-events: none), which keeps elementFromPoint honest.
  function swallow(event) {
    // No tool picked means the visitor put the pen down: the page must behave
    // normally even though the toolbar is still open.
    if (!enabled || !tool) return;
    if (isOwnUi(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function onPointerDown(event) {
    if (!enabled || !tool) return;
    if (event.button !== 0) return;
    if (isOwnUi(event.target)) return;

    swallow(event);
    commitEditing();
    const point = pagePoint(event);

    if (tool === "erase") {
      eraseAt(point);
      return;
    }
    if (tool === "text") {
      placeText(point);
      return;
    }

    draft = { tool, color, points: [point], start: point, rect: { x: point.x, y: point.y, w: 0, h: 0 } };
    draftNode = svgEl(tool === "box" ? "rect" : "path", {
      stroke: PEN_COLORS[color],
      "stroke-width": "3",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      fill: "none",
      opacity: "0.65",
    });
    if (tool === "box") {
      draftNode.setAttribute("x", String(point.x));
      draftNode.setAttribute("y", String(point.y));
      draftNode.setAttribute("width", "0");
      draftNode.setAttribute("height", "0");
      draftNode.setAttribute("rx", "4");
    } else {
      draftNode.setAttribute("d", `M ${point.x} ${point.y}`);
    }
    ensureRoot().querySelector("svg").appendChild(draftNode);
    window.addEventListener("pointermove", onPointerMove, true);
  }

  function onPointerMove(event) {
    if (!draft) return;
    event.preventDefault();
    const point = pagePoint(event);
    const last = draft.points[draft.points.length - 1];
    if (Math.hypot(point.x - last.x, point.y - last.y) < 1.5) return;

    if (draft.tool === "box") {
      draft.rect = {
        x: Math.min(draft.start.x, point.x),
        y: Math.min(draft.start.y, point.y),
        w: Math.abs(point.x - draft.start.x),
        h: Math.abs(point.y - draft.start.y),
      };
      draftNode.setAttribute("x", String(draft.rect.x));
      draftNode.setAttribute("y", String(draft.rect.y));
      draftNode.setAttribute("width", String(draft.rect.w));
      draftNode.setAttribute("height", String(draft.rect.h));
      return;
    }

    draft.points.push(point);
    if (draft.tool === "arrow") {
      // An arrow is only its two ends; keeping the intermediate points would
      // make the line wobble under the cursor.
      draftNode.setAttribute("d", `M ${draft.start.x} ${draft.start.y} L ${point.x} ${point.y}`);
      draftNode.setAttribute("marker-end", `url(#chipsift-arrow-${draft.color})`);
    } else {
      draftNode.setAttribute("d", `${draftNode.getAttribute("d")} L ${point.x} ${point.y}`);
    }
  }

  async function onPointerUp(event) {
    if (!draft) return;
    event.preventDefault();
    window.removeEventListener("pointermove", onPointerMove, true);

    const finished = draft;
    draft = null;
    draftNode?.remove();
    draftNode = null;

    let record = null;
    if (finished.tool === "box") {
      if (finished.rect.w < MIN_STROKE || finished.rect.h < MIN_STROKE) return;
      record = { tool: "box", color: finished.color, rect: finished.rect };
    } else if (finished.tool === "arrow") {
      const end = finished.points[finished.points.length - 1];
      if (Math.hypot(end.x - finished.start.x, end.y - finished.start.y) < MIN_STROKE * 2) return;
      record = { tool: "arrow", color: finished.color, points: [finished.start, end] };
    } else {
      if (finished.points.length < 2) return;
      record = { tool: "ink", color: finished.color, points: finished.points };
    }

    if (onMark) {
      await onMark({
        id: newId(),
        ...record,
        anchor: anchorAt ? anchorAt(finished.start.x, finished.start.y) : null,
        createdAt: new Date().toISOString(),
      });
    }
  }

  function cancelDraft() {
    draft = null;
    draftNode?.remove();
    draftNode = null;
    window.removeEventListener("pointermove", onPointerMove, true);
  }

  /* ------------------------------- text notes ------------------------------ */

  function placeText(point) {
    ensureRoot();
    const box = document.createElement("div");
    box.setAttribute("data-chipsift-ui", "note");
    box.setAttribute("contenteditable", "true");
    box.setAttribute("role", "textbox");
    box.setAttribute("aria-label", "Note on this page");
    box.dataset.draft = "true";
    box.style.left = `${point.x}px`;
    box.style.top = `${point.y}px`;
    box.style.setProperty("--pen", PEN_COLORS[color]);
    noteLayer.appendChild(box);
    editing = { box, point, color };

    // Let the caret land inside the box before typing.
    box.focus();

    box.addEventListener("keydown", (event) => {
      // Enter finishes, Shift+Enter breaks the line, Escape throws it away.
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        commitEditing();
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancelEditing();
      }
      event.stopPropagation();
    });
    box.addEventListener("blur", () => commitEditing());
  }

  /**
   * Move a saved note by dragging it.
   *
   * Note boxes are click-through so old notes never block reading. The one
   * exception is a note being dragged with the text tool selected, which is the
   * only time the visitor can reasonably mean "this box, not the page".
   */
  function attachNoteDrag(box, mark) {
    box.addEventListener("pointerdown", (event) => {
      if (!enabled || tool !== "text") return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startX = event.clientX;
      const startY = event.clientY;
      const origin = { x: mark.rect.x, y: mark.rect.y };
      box.dataset.dragging = "true";
      box.setPointerCapture?.(event.pointerId);

      const move = (moveEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        box.style.left = `${origin.x + dx}px`;
        box.style.top = `${origin.y + dy}px`;
        box.dataset.pendingX = String(origin.x + dx);
        box.dataset.pendingY = String(origin.y + dy);
      };

      const finish = async () => {
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", finish, true);
        delete box.dataset.dragging;
        const x = Number(box.dataset.pendingX);
        const y = Number(box.dataset.pendingY);
        delete box.dataset.pendingX;
        delete box.dataset.pendingY;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x === origin.x && y === origin.y) return;

        const moved = { ...mark, rect: { ...mark.rect, x, y }, anchor: anchorAt ? anchorAt(x, y) : null };
        const index = marks.findIndex((entry) => entry.id === mark.id);
        if (index >= 0) marks[index] = moved;
        redraw();
        if (onMove) await onMove(moved);
      };

      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", finish, true);
    });
  }

  async function commitEditing() {
    const current = editing;
    if (!current) return;
    editing = null;

    const { box, point, color: pen } = current;
    if (!box.isConnected) return;
    const text = String(box.innerText || "").replace(/\u00a0/g, " ").trim();
    const w = Math.max(80, Math.round(box.offsetWidth || 120));
    const h = Math.max(24, Math.round(box.offsetHeight || 28));
    box.remove();
    if (!text) return;

    if (onMark) {
      await onMark({
        id: newId(),
        tool: "text",
        color: pen,
        text: text.slice(0, 600),
        rect: { x: point.x, y: point.y, w, h },
        anchor: anchorAt ? anchorAt(point.x, point.y) : null,
        createdAt: new Date().toISOString(),
      });
    }
  }

  function cancelEditing() {
    const current = editing;
    editing = null;
    current?.box.remove();
  }

  /* --------------------------------- erasing ------------------------------- */

  function hitTest(point, mark) {
    if (mark.tool === "text" || mark.tool === "box") {
      const { x, y, w, h } = mark.rect || {};
      if (typeof w !== "number" || typeof h !== "number") return false;
      return point.x >= x - 4 && point.x <= x + w + 4 && point.y >= y - 4 && point.y <= y + h + 4;
    }
    const points = mark.points || [];
    for (let i = 1; i < points.length; i += 1) {
      if (distanceToSegment(point, points[i - 1], points[i]) <= ERASE_RADIUS) return true;
    }
    return false;
  }

  async function eraseAt(point) {
    // Newest first: the mark drawn last is the one on top.
    for (let i = marks.length - 1; i >= 0; i -= 1) {
      const mark = marks[i];
      if (hitTest(point, shiftMark(mark, deltaFor(mark.anchor)))) {
        if (onDelete) await onDelete(mark.id);
        return;
      }
    }
  }

  /* -------------------------------- painting ------------------------------- */

  function shiftMark(mark, delta) {
    if (!delta || (!delta.dx && !delta.dy)) return mark;
    if (mark.tool === "text" || mark.tool === "box") {
      return { ...mark, rect: { ...mark.rect, x: mark.rect.x + delta.dx, y: mark.rect.y + delta.dy } };
    }
    return { ...mark, points: (mark.points || []).map((p) => ({ x: p.x + delta.dx, y: p.y + delta.dy })) };
  }

  function drawMark(mark, delta) {
    const shifted = shiftMark(mark, delta);
    const pen = PEN_COLORS[mark.color] || PEN_COLORS.red;

    if (mark.tool === "text") {
      if (!mark.rect) return;
      const box = document.createElement("div");
      box.setAttribute("data-chipsift-ui", "note");
      box.dataset.markId = mark.id;
      box.style.left = `${shifted.rect.x}px`;
      box.style.top = `${shifted.rect.y}px`;
      box.style.setProperty("--pen", pen);
      box.textContent = mark.text || "";
      if (delta?.lost) box.dataset.lost = "true";
      if (mark.tool === "text") attachNoteDrag(box, mark);
      noteLayer.appendChild(box);
      return;
    }

    if (mark.tool === "box") {
      if (!mark.rect) return;
      const rect = svgEl("rect", {
        x: String(shifted.rect.x),
        y: String(shifted.rect.y),
        width: String(shifted.rect.w),
        height: String(shifted.rect.h),
        rx: "4",
        stroke: pen,
        "stroke-width": "3",
        fill: "none",
      });
      rect.dataset.markId = mark.id;
      if (delta?.lost) rect.dataset.lost = "true";
      svg.appendChild(rect);
      return;
    }

    const points = shifted.points || [];
    if (points.length < 2) return;
    const d = points.map((p, index) => `${index === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
    const path = svgEl("path", {
      d,
      stroke: pen,
      "stroke-width": "3",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      fill: "none",
    });
    if (mark.tool === "arrow") {
      path.setAttribute("marker-end", `url(#chipsift-arrow-${mark.color in PEN_COLORS ? mark.color : "red"})`);
    }
    path.dataset.markId = mark.id;
    if (delta?.lost) path.dataset.lost = "true";
    svg.appendChild(path);
  }

  function redraw() {
    // Saved marks must be visible on a page the visitor has not opened the
    // toolbar on, so the overlay is created here rather than only in enable().
    ensureRoot();
    if (!root) return;
    for (const node of [...svg.querySelectorAll("[data-mark-id]")]) node.remove();
    for (const node of [...noteLayer.children]) node.remove();
    // The note being typed in is not a stored mark; it must survive a redraw.
    if (editing?.box?.isConnected) noteLayer.appendChild(editing.box);

    const width = Math.max(document.documentElement.scrollWidth, window.innerWidth);
    const height = Math.max(document.documentElement.scrollHeight, window.innerHeight);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    root.style.width = `${width}px`;
    root.style.height = `${height}px`;

    for (const mark of marks) drawMark(mark, deltaFor(mark.anchor));
  }

  /* ---------------------------------- api ---------------------------------- */

  function attachListeners() {
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", cancelDraft, true);
    // A plain click with a tool selected would otherwise follow a link or press
    // a button on the page.
    window.addEventListener("click", swallow, true);
    window.addEventListener("mousedown", swallow, true);
    window.addEventListener("resize", redraw);
  }

  function detachListeners() {
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("pointercancel", cancelDraft, true);
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("mousedown", swallow, true);
    window.removeEventListener("resize", redraw);
  }

  function enable(next = true) {
    enabled = Boolean(next);
    ensureRoot();
    if (enabled) {
      if (!toolbar) toolbar = buildToolbar();
      if (!toolbar.isConnected) document.documentElement.appendChild(toolbar);
      if (!tool) tool = "ink";
      attachListeners();
    } else {
      detachListeners();
      cancelDraft();
      commitEditing();
    }
    applyState();
    redraw();
    return { ok: true, enabled, marks: marks.length };
  }

  function destroy() {
    detachListeners();
    cancelDraft();
    cancelEditing();
    root?.remove();
    toolbar?.remove();
    root = null;
    toolbar = null;
    svg = null;
    noteLayer = null;
  }

  const api = {
    enable,
    isEnabled: () => enabled,
    getTool: () => tool,
    setTool(next) {
      tool = TOOLS.includes(next) ? next : null;
      applyState();
    },
    setColor(next) {
      if (next in PEN_COLORS) color = next;
      applyState();
    },
    /** `marks` is the stored array; `resolver` turns an anchor into a drift. */
    setMarks(next, resolver) {
      marks = Array.isArray(next) ? next : [];
      if (typeof resolver === "function") deltaFor = resolver;
      redraw();
    },
    replaceMark(mark) {
      const index = marks.findIndex((entry) => entry.id === mark.id);
      if (index >= 0) marks[index] = mark;
      else marks.push(mark);
      redraw();
    },
    removeMark(id) {
      marks = marks.filter((entry) => entry.id !== id);
      redraw();
    },
    redraw,
    destroy,
  };

  return api;
}

window.ChipSiftOverlay = { create, PEN_COLORS, TOOLS };
})();
