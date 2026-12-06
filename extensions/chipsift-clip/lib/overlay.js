(() => {
/**
 * The ink engine: pens, shapes, text and erasing drawn on top of any page.
 *
 * It does no UI. The toolbar (lib/toolbar.js) calls in and this file reports
 * finished marks back through callbacks, so the two can be tested apart.
 *
 * Ground rules, unchanged from the first version:
 *
 *   1. The page is never edited. Everything lives in one overlay element that is
 *      click-through unless a tool is picked, so a page with a hundred marks
 *      still scrolls and clicks normally.
 *   2. Coordinates are page coordinates (document pixels), so ink stays put when
 *      the page scrolls.
 *   3. A mark records the block of text under it and that block's rectangle.
 *      When the page re-renders the block is found again and the mark is moved
 *      by the difference. A mark whose block is gone stays drawn, dimmed, and is
 *      reported as lost, never deleted.
 *
 * Plain script, IIFE-wrapped: content scripts share one global scope.
 */

/* ------------------------------- constants ------------------------------- */

const INK_TOOLS = ["pen", "pencil", "crayon", "marker", "arrow", "box"];
const TOOLS = [...INK_TOOLS, "highlight", "text", "eraser"];

/** Six swatches, like a drawing app. A custom colour is added on top of these. */
const PALETTE = ["#111827", "#2563eb", "#ef4444", "#d97706", "#0d9488", "#7c3aed"];

/** Stroke widths, thin to fat. Index maps to the dot picker in the toolbar. */
const SIZES = [1.5, 3, 5, 8, 12, 18];

const MIN_DRAG = 3;
const ERASE_RADIUS = 12;

const UI = "[data-chipsift-ui]";

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function svgEl(name, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) node.setAttribute(key, value);
  }
  return node;
}

function pagePoint(event) {
  return { x: event.clientX + window.scrollX, y: event.clientY + window.scrollY };
}

/** Distance from a point to a segment, for hit-testing. */
function distanceToSegment(point, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - a.x, point.y - a.y);
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}

/**
 * A smoothed path through every sampled point.
 *
 * Joining raw samples with straight lines makes a stroke look faceted at speed.
 * Quadratic curves through the midpoints of each pair round the corners while
 * still passing through the data, which is the cheapest smoothing that looks
 * like real ink.
 */
function smoothPath(points) {
  if (!points.length) return "";
  if (points.length < 3) {
    return points.map((p, i) => `${i ? "L" : "M"} ${p.x} ${p.y}`).join(" ");
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i += 1) {
    const mid = {
      x: (points[i].x + points[i + 1].x) / 2,
      y: (points[i].y + points[i + 1].y) / 2,
    };
    d += ` Q ${points[i].x} ${points[i].y} ${mid.x} ${mid.y}`;
  }
  const last = points[points.length - 1];
  return `${d} L ${last.x} ${last.y}`;
}

/** How each ink tool differs: opacity multiplier and any texture. */
function inkLook(tool, style) {
  const opacity = typeof style.opacity === "number" ? style.opacity : 1;
  if (tool === "marker") return { opacity: opacity * 0.34, width: style.size * 3.2, blend: "multiply" };
  if (tool === "crayon") return { opacity: opacity * 0.82, width: style.size * 1.55, dash: "3 1.6" };
  if (tool === "pencil") return { opacity: opacity * 0.9, width: Math.max(1.2, style.size * 0.85) };
  return { opacity, width: style.size };
}

/**
 * @param {object} options
 * @param {(mark: object) => Promise<void>} options.onMark
 * @param {(id: string) => Promise<void>} options.onDelete
 * @param {(id: string) => Promise<void>} options.onMove
 * @param {(range: Range, style: object) => Promise<void>} options.onHighlight
 * @param {(x: number, y: number) => (object|null)} options.anchorAt
 * @param {(anchor: object|null) => {dx: number, dy: number, lost: boolean}} options.deltaFor
 */
function create(options = {}) {
  const { onMark, onDelete, onMove, onHighlight, anchorAt } = options;

  let root = null;
  let svg = null;
  let noteLayer = null;
  let enabled = false;
  let tool = "pen";
  let marks = [];
  let deltaFor = () => ({ dx: 0, dy: 0, lost: false });
  let draft = null;
  let draftNode = null;
  let editing = null;

  // Ink style is per tool, like a real drawing app: switching from the pen to
  // the crayon keeps each one's own colour and width.
  const styles = {
    pen: { color: PALETTE[0], size: 3, opacity: 1 },
    pencil: { color: PALETTE[0], size: 3, opacity: 0.9 },
    crayon: { color: PALETTE[0], size: 5, opacity: 0.9 },
    marker: { color: "#facc15", size: 8, opacity: 1 },
    highlight: { color: "#facc15", size: 6, opacity: 1 },
    arrow: { color: PALETTE[2], size: 3, opacity: 1 },
    box: { color: PALETTE[1], size: 3, opacity: 1 },
    text: { color: "#111827", size: 16, opacity: 1, textBg: "none" },
    eraser: { color: PALETTE[0], size: 3, opacity: 1 },
  };

  if (typeof options.deltaFor === "function") deltaFor = options.deltaFor;

  /* -------------------------------- layers -------------------------------- */

  function ensureRoot() {
    if (root && root.isConnected) return root;

    root = document.createElement("div");
    root.setAttribute("data-chipsift-ui", "marks");
    root.dataset.enabled = "false";

    svg = svgEl("svg", { xmlns: "http://www.w3.org/2000/svg" });
    noteLayer = document.createElement("div");
    noteLayer.setAttribute("data-chipsift-notes", "");

    root.appendChild(svg);
    root.appendChild(noteLayer);
    document.documentElement.appendChild(root);
    return root;
  }

  function applyState() {
    if (!root) return;
    root.dataset.enabled = String(enabled);
    root.dataset.tool = tool || "";
  }

  /* -------------------------------- drawing ------------------------------- */

  /**
   * The extension's own chrome, which keeps working while a tool is picked.
   *
   * The toolbar, its options panel, the toast and the snip overlay must stay
   * clickable: otherwise tapping "crayon" would draw a line across the button
   * instead of selecting the tool. The ink layers are the page for this test.
   */
  const OWN_CHROME = ["toolbar", "inkpanel", "inkstage", "snip", "toast"];
  const OWN_SELECTOR = OWN_CHROME.map((name) => `[data-chipsift-ui="${name}"]`).join(", ");

  function isOwnUi(target) {
    if (!target || typeof target.closest !== "function") return false;
    if (target.closest('[data-chipsift-ui="note"]')) return true;
    return Boolean(target.closest(OWN_SELECTOR));
  }

  /**
   * Capture-phase guard.
   *
   * While a tool is picked the page must not select text, follow a link or press
   * its own buttons. Handing the pointer back is the toolbar's job, not the
   * page's, so this is deliberately blunt.
   */
  function swallow(event) {
    if (!enabled || !tool) return;
    if (isOwnUi(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function styleFor(nextTool = tool) {
    const base = styles[nextTool] || styles.pen;
    return { ...base, color: base.color, size: base.size, opacity: base.opacity };
  }

  function onPointerDown(event) {
    if (!enabled || !tool) return;
    if (event.button !== 0) return;
    if (isOwnUi(event.target)) return;

    swallow(event);
    commitEditing();
    const point = pagePoint(event);

    if (tool === "eraser") {
      eraseAt(point);
      return;
    }

    if (tool === "text") {
      placeText(point);
      return;
    }

    // The highlighter is not ink: it records a text range so the page keeps a
    // real highlight that moves with its paragraph. The drag is only how the
    // range is chosen - but it still has to be tracked, so the same move
    // listener is installed here. Returning without it left the drag with a
    // single point, and commitHighlight throws those away: the highlighter did
    // nothing at all.
    if (tool === "highlight") {
      draft = { tool, point, points: [point] };
      window.addEventListener("pointermove", onPointerMove, true);
      return;
    }

    draft = {
      tool,
      style: styleFor(),
      points: [point],
      start: point,
      rect: { x: point.x, y: point.y, w: 0, h: 0 },
    };
    const look = inkLook(tool, draft.style);
    draftNode = svgEl(tool === "box" ? "rect" : "path", {
      stroke: draft.style.color,
      "stroke-width": String(look.width),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      fill: "none",
      opacity: String(look.opacity),
      "pointer-events": "none",
    });
    if (tool === "box") {
      Object.assign(draftNode.style, {});
      draftNode.setAttribute("x", String(point.x));
      draftNode.setAttribute("y", String(point.y));
      draftNode.setAttribute("width", "0");
      draftNode.setAttribute("height", "0");
      draftNode.setAttribute("rx", "3");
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

    if (draft.tool === "highlight") {
      draft.points.push(point);
      return;
    }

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
      draftNode.setAttribute("d", `M ${draft.start.x} ${draft.start.y} L ${point.x} ${point.y}`);
      return;
    }
    draftNode.setAttribute("d", smoothPath(draft.points));
  }

  async function onPointerUp(event) {
    if (!draft) return;
    event.preventDefault();
    window.removeEventListener("pointermove", onPointerMove, true);

    const finished = draft;
    draft = null;
    draftNode?.remove();
    draftNode = null;

    if (finished.tool === "highlight") {
      commitHighlight(finished);
      return;
    }

    let record = null;
    if (finished.tool === "box") {
      if (finished.rect.w < MIN_DRAG || finished.rect.h < MIN_DRAG) return;
      record = { tool: "box", style: finished.style, rect: finished.rect };
    } else if (finished.tool === "arrow") {
      const end = finished.points[finished.points.length - 1];
      if (Math.hypot(end.x - finished.start.x, end.y - finished.start.y) < MIN_DRAG * 2) return;
      record = { tool: "arrow", style: finished.style, points: [finished.start, end] };
    } else {
      if (finished.points.length < 2) return;
      record = { tool: finished.tool, style: finished.style, points: finished.points };
    }

    if (onMark) {
      await onMark({
        id: newId("mk"),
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

  /* ------------------------------ text ranges ------------------------------ */

  /**
   * Turn the highlighter drag into a document range.
   *
   * `caretRangeFromPoint` is what a browser uses for its own text selection, so
   * the range lands inside the right text node even when the drag crosses links
   * or bold runs. Chromium exposes it unprefixed; the fallback covers Safari.
   */
  function rangeBetween(a, b) {
    const pick = (point) => {
      const x = point.x - window.scrollX;
      const y = point.y - window.scrollY;
      if (typeof document.caretRangeFromPoint === "function") return document.caretRangeFromPoint(x, y);
      if (typeof document.caretPositionFromPoint === "function") {
        const position = document.caretPositionFromPoint(x, y);
        if (!position) return null;
        const range = document.createRange();
        range.setStart(position.offsetNode, position.offset);
        return range;
      }
      return null;
    };

    const start = pick(a);
    const end = pick(b);
    if (!start || !end) return null;

    const range = document.createRange();
    try {
      range.setStart(start.startContainer, start.startOffset);
      range.setEnd(end.startContainer, end.startOffset);
    } catch {
      return null;
    }
    if (range.collapsed) return null;

    // A drag can run backwards; Range does not mind, but a collapsed result
    // above means the two points landed in the same spot.
    return range;
  }

  async function commitHighlight(finished) {
    if (finished.points.length < 2) return;
    const first = finished.points[0];
    const last = finished.points[finished.points.length - 1];
    const range = rangeBetween(first, last);
    if (!range) return;

    const text = range.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2) return;
    // Only text on the page can be highlighted; a rectangle over an image is not
    // a highlight, and saying so is friendlier than a silent no-op.
    if (onHighlight) await onHighlight(range, styleFor("highlight"));
  }

  /* -------------------------------- text ---------------------------------- */

  function placeText(point) {
    ensureRoot();
    const style = styleFor("text");
    const box = document.createElement("div");
    box.setAttribute("data-chipsift-ui", "note");
    box.setAttribute("contenteditable", "true");
    box.setAttribute("role", "textbox");
    box.setAttribute("aria-label", "Text on this page");
    box.dataset.draft = "true";
    box.style.left = `${point.x}px`;
    box.style.top = `${point.y}px`;
    box.style.setProperty("--pen", style.color);
    box.style.fontSize = `${style.size}px`;
    box.style.opacity = String(style.opacity);
    box.dataset.bg = style.textBg || "none";
    noteLayer.appendChild(box);
    editing = { box, point, style };

    box.focus();

    box.addEventListener("keydown", (event) => {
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

  async function commitEditing() {
    const current = editing;
    if (!current) return;
    editing = null;

    const { box, point, style } = current;
    if (!box.isConnected) return;
    const text = String(box.innerText || "").replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    const w = Math.max(40, Math.round(box.offsetWidth || 120));
    const h = Math.max(20, Math.round(box.offsetHeight || 28));
    box.remove();
    if (!text) return;

    if (onMark) {
      await onMark({
        id: newId("mk"),
        tool: "text",
        style: { ...style },
        text: text.slice(0, 1200),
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

  /* -------------------------------- erasing ------------------------------- */

  function hitTest(point, mark) {
    const width = (mark.style?.size || 3) + ERASE_RADIUS;
    if (mark.tool === "text" || mark.tool === "box") {
      const { x, y, w, h } = mark.rect || {};
      if (typeof w !== "number" || typeof h !== "number") return false;
      return point.x >= x - 8 && point.x <= x + w + 8 && point.y >= y - 8 && point.y <= y + h + 8;
    }
    const points = mark.points || [];
    for (let i = 1; i < points.length; i += 1) {
      if (distanceToSegment(point, points[i - 1], points[i]) <= Math.max(ERASE_RADIUS, width)) return true;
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

  /* -------------------------------- painting ------------------------------ */

  function shiftMark(mark, delta) {
    if (!delta || (!delta.dx && !delta.dy)) return mark;
    if (mark.tool === "text" || mark.tool === "box") {
      return { ...mark, rect: { ...mark.rect, x: mark.rect.x + delta.dx, y: mark.rect.y + delta.dy } };
    }
    return { ...mark, points: (mark.points || []).map((p) => ({ x: p.x + delta.dx, y: p.y + delta.dy })) };
  }

  function inkNode(mark, shifted) {
    const style = mark.style || { color: "#111827", size: 3, opacity: 1 };
    const look = inkLook(mark.tool, style);

    if (mark.tool === "box") {
      return svgEl("rect", {
        x: String(shifted.rect.x),
        y: String(shifted.rect.y),
        width: String(shifted.rect.w),
        height: String(shifted.rect.h),
        rx: "3",
        stroke: style.color,
        "stroke-width": String(look.width),
        fill: "none",
        opacity: String(look.opacity),
        "stroke-linejoin": "round",
      });
    }

    const points = shifted.points || [];
    if (points.length < 2) return null;
    const node = svgEl("path", {
      d: mark.tool === "arrow" ? `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}` : smoothPath(points),
      stroke: style.color,
      "stroke-width": String(look.width),
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      fill: "none",
      opacity: String(look.opacity),
    });
    if (look.dash) node.setAttribute("stroke-dasharray", look.dash);
    if (look.blend) node.style.mixBlendMode = look.blend;
    if (mark.tool === "arrow") {
      // A real arrowhead, drawn as a filled triangle rotated to the line, so it
      // needs no SVG marker definition and survives being moved.
      const [a, b] = points;
      const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      const head = Math.max(10, style.size * 3.4);
      node.setAttribute("stroke-linecap", "butt");
      // Shorten the shaft so the head does not show a blunt end through it.
      node.setAttribute("d", `M ${a.x} ${a.y} L ${b.x - Math.cos((angle * Math.PI) / 180) * head * 0.7} ${
        b.y - Math.sin((angle * Math.PI) / 180) * head * 0.7
      }`);
      const group = svgEl("g");
      group.appendChild(node);
      const tip = svgEl("path", {
        d: `M ${b.x} ${b.y} L ${b.x - Math.cos(((angle - 24) * Math.PI) / 180) * head} ${
          b.y - Math.sin(((angle - 24) * Math.PI) / 180) * head
        } L ${b.x - Math.cos(((angle + 24) * Math.PI) / 180) * head} ${
          b.y - Math.sin(((angle + 24) * Math.PI) / 180) * head
        } Z`,
        fill: style.color,
        opacity: String(look.opacity),
        stroke: "none",
      });
      group.appendChild(tip);
      return group;
    }
    return node;
  }

  function drawMark(mark, delta) {
    const shifted = shiftMark(mark, delta);

    if (mark.tool === "text") {
      if (!mark.rect) return;
      const style = mark.style || {};
      const box = document.createElement("div");
      box.setAttribute("data-chipsift-ui", "note");
      box.dataset.markId = mark.id;
      box.style.left = `${shifted.rect.x}px`;
      box.style.top = `${shifted.rect.y}px`;
      box.style.color = style.color || "#111827";
      box.style.fontSize = `${style.size || 16}px`;
      box.style.opacity = String(typeof style.opacity === "number" ? style.opacity : 1);
      box.dataset.bg = style.textBg || "none";
      box.textContent = mark.text || "";
      if (delta?.lost) box.dataset.lost = "true";
      attachNoteDrag(box, mark);
      noteLayer.appendChild(box);
      return;
    }

    const node = inkNode(mark, shifted);
    if (!node) return;
    node.dataset.markId = mark.id;
    if (delta?.lost) node.dataset.lost = "true";
    svg.appendChild(node);
  }

  function redraw() {
    ensureRoot();
    if (!root) return;
    for (const node of [...svg.querySelectorAll("[data-mark-id]")]) {
      node.closest("g")?.remove() ?? node.remove();
    }
    for (const node of [...noteLayer.children]) node.remove();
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

  /**
   * Moving a text box.
   *
   * Notes are click-through so old ones never block reading. The exception is
   * while the text tool is picked, which is the only time "this box, not the
   * page" is a reasonable reading of a drag.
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

  /* ---------------------------------- api --------------------------------- */

  function attach() {
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", cancelDraft, true);
    window.addEventListener("click", swallow, true);
    window.addEventListener("mousedown", swallow, true);
    window.addEventListener("resize", redraw);
  }

  function detach() {
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("pointerup", onPointerUp, true);
    window.removeEventListener("pointercancel", cancelDraft, true);
    window.removeEventListener("click", swallow, true);
    window.removeEventListener("mousedown", swallow, true);
    window.removeEventListener("resize", redraw);
  }

  function enable(next = true, nextTool) {
    enabled = Boolean(next);
    if (nextTool && TOOLS.includes(nextTool)) tool = nextTool;
    ensureRoot();
    if (enabled) attach();
    else {
      detach();
      cancelDraft();
      commitEditing();
    }
    applyState();
    redraw();
    return { ok: true, enabled, tool, marks: marks.length };
  }

  function destroy() {
    detach();
    cancelDraft();
    cancelEditing();
    root?.remove();
    root = null;
    svg = null;
    noteLayer = null;
  }

  const api = {
    enable,
    isEnabled: () => enabled,
    getTool: () => tool,
    getStyle: (which = tool) => ({ ...styles[which] }),
    allStyles: () => JSON.parse(JSON.stringify(styles)),
    setTool(next) {
      if (next === null) {
        tool = null;
        applyState();
        return;
      }
      if (!TOOLS.includes(next)) return;
      tool = next;
      applyState();
    },
    /** Patch one tool's style, or all of them with `{ all: true }`. */
    setStyle(patch = {}, which = tool) {
      if (!which || !styles[which]) return;
      const clean = { ...patch };
      if (typeof clean.size === "number") clean.size = Math.max(1, Math.min(96, clean.size));
      if (typeof clean.opacity === "number") clean.opacity = Math.max(0.05, Math.min(1, clean.opacity));
      styles[which] = { ...styles[which], ...clean };
      applyState();
      // A live text box adopts the new look as it is typed.
      if (which === "text" && editing) {
        editing.style = { ...editing.style, ...clean };
        editing.box.style.fontSize = `${editing.style.size}px`;
        editing.box.style.color = editing.style.color;
        editing.box.style.opacity = String(editing.style.opacity);
        editing.box.dataset.bg = editing.style.textBg || "none";
      }
      redraw();
    },
    /** Reapply a saved set of per-tool styles (from storage). */
    loadStyles(saved) {
      if (!saved || typeof saved !== "object") return;
      for (const [name, style] of Object.entries(saved)) {
        if (styles[name] && style && typeof style === "object") styles[name] = { ...styles[name], ...style };
      }
      redraw();
    },
    setMarks(next, resolver) {
      marks = Array.isArray(next) ? next : [];
      if (typeof resolver === "function") deltaFor = resolver;
      redraw();
    },
    getMarks: () => marks,
    removeMark(id) {
      marks = marks.filter((entry) => entry.id !== id);
      redraw();
    },
    replaceMark(mark) {
      const index = marks.findIndex((entry) => entry.id === mark.id);
      if (index >= 0) marks[index] = mark;
      else marks.push(mark);
      redraw();
    },
    redraw,
    destroy,
  };

  return api;
}

window.ChipSiftInk = { create, PALETTE, SIZES, TOOLS, INK_TOOLS };
})();
