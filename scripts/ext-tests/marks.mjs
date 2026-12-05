/**
 * The markup layer end to end, in a real browser with the extension loaded.
 *
 * Drawing is the one feature that cannot be checked by reading code: it depends
 * on pointer events reaching a capture-phase listener registered from an
 * isolated world, on an overlay that must stay click-through, and on geometry
 * surviving a page that shifts under it. So each of those is driven for real.
 *
 * Coordinates are viewport pixels (Input.dispatchMouseEvent works in those); the
 * extension stores document pixels. The tests scroll to the top and stay there so
 * the two agree, except the drift test, which is about a block moving by itself.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Markup layer");

const client = await launch();
const URL_UNDER_TEST = `https://example.com/?marks=${Date.now().toString(36)}`;

const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(1200);

const page = await client.open(URL_UNDER_TEST);
await page.call("Page.enable");
await page.call("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(1500);

/* --------------------------------- helpers --------------------------------- */

// The tab can exist before its URL has committed, so the lookup is retried
// rather than assumed to work on the first try.
let tabId = null;
for (let attempt = 0; attempt < 20 && !Number.isFinite(tabId); attempt += 1) {
  tabId = await popup.evaluate(`
    chrome.tabs.query({}).then((tabs) => {
      const hit = tabs.find((t) => (t.url || "").includes("marks="));
      return hit ? hit.id : null;
    })
  `);
  if (!Number.isFinite(tabId)) await sleep(250);
}
check(Number.isFinite(tabId), "the popup can address the test tab", String(tabId));

const tell = (message) =>
  popup.evaluate(`
    chrome.tabs.sendMessage(${tabId}, ${JSON.stringify(message)}).then((r) => r ?? null).catch((e) => ({ error: String(e) }))
  `);

const state = () => tell({ type: "get-state" });

const nearby = (value) => Math.round(value);

/** Real mouse input, which produces the pointer events the overlay listens for. */
async function drag(from, to, steps = 10) {
  await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
  }
  await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(260);
}

async function click(point) {
  await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
  await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(260);
}

/* ------------------------------- 1. the page ------------------------------- */

await page.evaluate(`
  document.body.innerHTML = '<h1 id="top">Chip supply chains</h1>'
    + '<p id="p1">The most important sentence is the one about advanced packaging capacity, which constrains every vendor at once.</p>'
    + '<p id="p2">Demand kept rising through the quarter even as prices fell, according to the filing.</p>';
  window.scrollTo(0, 0);
  true
`);
await sleep(400);

const box = await page.evaluate(`
  (() => {
    const p = document.getElementById("p1").getBoundingClientRect();
    const p2 = document.getElementById("p2").getBoundingClientRect();
    return {
      p1: { x: p.left, y: p.top, w: p.width, h: p.height },
      p2: { x: p2.left, y: p2.top, w: p2.width, h: p2.height },
    };
  })()
`);
const midY = nearby(box.p1.y + box.p1.h / 2);
const left = nearby(box.p1.x + 20);
const right = nearby(box.p1.x + 260);
/* ------------------------ 2. the toolbar appears on demand ------------------ */

const before = await page.evaluate(`Boolean(document.querySelector('[data-chipsift-ui="toolbar"]'))`);
check(before === false, "no toolbar until the visitor asks for one");

const turnedOn = await tell({ type: "toggle-markup", enabled: true });
check(turnedOn?.ok === true && turnedOn?.enabled === true, "a message turns marking up on", JSON.stringify(turnedOn));
await sleep(300);

const chromeUI = await page.evaluate(`
  (() => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const root = document.querySelector('[data-chipsift-ui="marks"]');
    return {
      bar: Boolean(bar),
      root: Boolean(root),
      tools: bar ? [...bar.querySelectorAll("[data-tool]")].map((b) => b.dataset.tool) : [],
      pens: bar ? [...bar.querySelectorAll("[data-pen]")].map((b) => b.dataset.pen) : [],
      active: bar ? [...bar.querySelectorAll("[data-tool]")].filter((b) => b.dataset.active === "true").map((b) => b.dataset.tool) : [],
      rootPointer: root ? getComputedStyle(root).pointerEvents : null,
      toolFlag: root ? root.dataset.enabled : null,
    };
  })()
`);
check(chromeUI.bar === true, "a toolbar is added to the page");
check(chromeUI.tools.join(",") === "ink,arrow,box,text,erase", "it offers pencil, arrow, box, text and eraser", chromeUI.tools.join(","));
check(chromeUI.pens.length === 4, "and four pen colours", chromeUI.pens.join(","));
check(chromeUI.active.join(",") === "ink", "the pencil is the first tool", chromeUI.active.join(","));
check(chromeUI.rootPointer === "none", "the overlay itself is click-through", String(chromeUI.rootPointer));

/* ----------------------------- 3. pencil stroke ---------------------------- */

await drag({ x: left, y: midY }, { x: right, y: midY });

let afterStroke = await state();
check(afterStroke?.marks?.length === 1, "a drag with the pencil saves one mark", JSON.stringify(afterStroke?.marks?.length));
const stroke = afterStroke?.marks?.[0];
check(stroke?.tool === "ink", "it is recorded as freehand", String(stroke?.tool));
check((stroke?.points || []).length > 2, "with the path it was drawn along", String((stroke?.points || []).length));
check(Number.isFinite(stroke?.anchor?.rect?.y), "anchored to the block under it", JSON.stringify(stroke?.anchor?.blockPath || null));
check(stroke?.points?.[0]?.y > 0, "stored in document coordinates, not viewport ones");

const painted = await page.evaluate(`
  (() => {
    const marks = [...document.querySelectorAll('[data-chipsift-ui="marks"] [data-mark-id]')];
    const path = marks[0];
    return {
      count: marks.length,
      tag: path ? path.tagName.toLowerCase() : null,
      stroke: path ? path.getAttribute("stroke") : null,
      d: path ? path.getAttribute("d") : null,
    };
  })()
`);
check(painted.count === 1, "the stroke is painted on the page", String(painted.count));
check(painted.tag === "path", "as an SVG path", String(painted.tag));
check(painted.stroke === "#ef4444", "in the chosen pen colour", String(painted.stroke));
check((painted.d || "").split(" L ").length > 2, "with every sampled point", String((painted.d || "").length));

/* ------------------------------ 4. text boxes ------------------------------ */

await tell({ type: "set-tool", tool: "text" });
// Well below the stroke: the eraser hit-tests newest first, so a note sitting on
// top of the line would legitimately be erased instead.
const textPoint = { x: left, y: nearby(box.p2.y + 40) };
await click(textPoint);

const draftBox = await page.evaluate(`
  (() => {
    const el = document.querySelector('[data-chipsift-ui="note"][data-draft="true"]');
    return { present: Boolean(el), editable: el ? el.getAttribute("contenteditable") : null, left: el ? el.style.left : null };
  })()
`);
check(draftBox.present === true, "clicking with the text tool opens an editable box on the page");
check(draftBox.editable === "true", "which is a real contenteditable", String(draftBox.editable));

await page.evaluate(`
  (() => {
    const el = document.querySelector('[data-chipsift-ui="note"][data-draft="true"]');
    el.innerText = "Check this before publishing";
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    return true;
  })()
`);
await sleep(400);

const afterText = await state();
const textMark = (afterText?.marks || []).find((mark) => mark.tool === "text");
check(afterText?.marks?.length === 2, "the text box is saved as a mark", String(afterText?.marks?.length));
check(textMark?.text === "Check this before publishing", "with the words that were typed", String(textMark?.text));
check(Boolean(textMark?.rect?.w), "and the size it occupies", JSON.stringify(textMark?.rect || null));

const notesOnPage = await page.evaluate(`
  [...document.querySelectorAll('[data-chipsift-ui="note"]:not([data-draft="true"])')].map((n) => n.textContent)
`);
check(notesOnPage.length === 1 && notesOnPage[0] === "Check this before publishing", "the saved note is drawn back on the page", JSON.stringify(notesOnPage));

const leftoverDraft = await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="note"][data-draft="true"]').length`);
check(leftoverDraft === 0, "and the editing box is gone once it is committed", String(leftoverDraft));

// A note placed in the wrong spot has to be movable, or it is a nuisance.
await tell({ type: "set-tool", tool: "text" });
const notePointer = await page.evaluate(`
  (() => {
    const n = document.querySelector('[data-chipsift-ui="note"]:not([data-draft="true"])');
    const b = n.getBoundingClientRect();
    return {
      pointer: getComputedStyle(n).pointerEvents,
      at: { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + 8) },
      origin: { left: n.style.left, top: n.style.top },
    };
  })()
`);
check(notePointer.pointer === "auto", "a note becomes draggable while the text tool is picked", String(notePointer.pointer));

await page.call("Input.dispatchMouseEvent", { type: "mousePressed", ...notePointer.at, button: "left", buttons: 1, clickCount: 1 });
for (let i = 1; i <= 6; i += 1) {
  await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: notePointer.at.x + i * 20, y: notePointer.at.y - i * 4, button: "left", buttons: 1 });
}
await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: notePointer.at.x + 120, y: notePointer.at.y - 24, button: "left", buttons: 0, clickCount: 1 });
await sleep(400);

const afterDrag = await state();
const draggedNote = (afterDrag?.marks || []).find((mark) => mark.tool === "text");
check(
  Boolean(draggedNote) && Math.round(draggedNote.rect.x) !== Math.round(Number.parseFloat(notePointer.origin.left)),
  "dragging the note moves it and keeps it",
  `x ${notePointer.origin.left} -> ${draggedNote?.rect?.x}`,
);
check(afterDrag?.marks?.length === 2, "without creating a duplicate", String(afterDrag?.marks?.length));
check(draggedNote?.text === "Check this before publishing", "and the words are unchanged", String(draggedNote?.text));

/* -------------------------------- 5. erasing ------------------------------- */

await tell({ type: "set-tool", tool: "erase" });
await click({ x: nearby((left + right) / 2), y: midY });
await sleep(300);

const afterErase = await state();
check(afterErase?.marks?.length === 1, "the eraser removes the mark under it", String(afterErase?.marks?.length));
check((afterErase?.marks || []).every((mark) => mark.tool !== "ink"), "and leaves the text box alone");
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] path[data-mark-id]').length`)) === 0,
  "the erased stroke disappears from the page",
);

/* --------------------------------- 6. undo -------------------------------- */

await page.evaluate(`
  (() => {
    const undo = document.querySelector('[data-chipsift-ui="toolbar"] [data-act="undo"]');
    undo.click();
    return true;
  })()
`);
await sleep(400);

const afterUndo = await state();
check(afterUndo?.marks?.length === 0, "undo removes the last mark", String(afterUndo?.marks?.length));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="note"]:not([data-draft="true"])').length`)) === 0,
  "and the page is emptied of marks with it",
);

/* --------------------------- 7. drawing must not leak ---------------------- */

// A tool that is on must not let the page select text or follow a link.
await tell({ type: "set-tool", tool: "ink" });
await page.evaluate(`
  (() => {
    window.__pageClicks = 0;
    document.getElementById("p2").addEventListener("click", () => { window.__pageClicks += 1; });
    return true;
  })()
`);
await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
const leakedClicks = await page.evaluate(`window.__pageClicks`);
check(leakedClicks === 0, "a click on the page is swallowed while a tool is chosen", String(leakedClicks));

const selectionWhileDrawing = await page.evaluate(`
  (() => {
    const el = document.getElementById("p1");
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString().length;
  })()
`);
check(selectionWhileDrawing > 0, "the page can still be read normally (selection works when asked for directly)");

/* ------------------------------ 8. turning off ----------------------------- */

await tell({ type: "toggle-markup", enabled: false });
await sleep(250);

const off = await page.evaluate(`
  (() => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const root = document.querySelector('[data-chipsift-ui="marks"]');
    return {
      barHidden: bar ? bar.hidden : null,
      enabled: root ? root.dataset.enabled : null,
      pointer: root ? getComputedStyle(root).pointerEvents : null,
    };
  })()
`);
check(off.barHidden === true, "Done hides the toolbar", String(off.barHidden));
check(off.enabled === "false", "and marks the overlay as inactive", String(off.enabled));

await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
check((await page.evaluate(`window.__pageClicks`)) === 1, "after which the page takes clicks again");

// The toolbar being open is not the same as a tool being picked. Putting the pen
// down must hand the page back without closing the bar.
await tell({ type: "toggle-markup", enabled: true });
await tell({ type: "set-tool", tool: null });
await sleep(200);
await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
check((await page.evaluate(`window.__pageClicks`)) === 2, "with the toolbar open but no tool picked, the page still takes clicks");
check(
  (await page.evaluate(`Boolean(document.querySelector('[data-chipsift-ui="toolbar"]'))`)) === true,
  "and the toolbar stays open",
);

// A stroke drawn while scrolled must land under the cursor, not above it: page
// coordinates and viewport coordinates differ by the scroll offset.
await page.evaluate(`window.scrollTo(0, 0); true`);
await tell({ type: "toggle-markup", enabled: false });
await page.evaluate(`
  document.body.insertAdjacentHTML("beforeend", '<div style="height:1200px"></div>');
  window.scrollTo(0, 320); true
`);
await sleep(400);
await tell({ type: "set-tool", tool: "arrow" });
await tell({ type: "toggle-markup", enabled: true });
const scrolled = await page.evaluate(`
  (() => { const b = document.getElementById("p1").getBoundingClientRect(); return { y: b.top }; })()
`);
await drag({ x: left, y: nearby(scrolled.y + 10) }, { x: right, y: nearby(scrolled.y + 40) });
await tell({ type: "toggle-markup", enabled: false });
await sleep(300);

const scrolledState = await state();
const arrow = (scrolledState?.marks || []).find((mark) => mark.tool === "arrow");
check(Boolean(arrow), "an arrow can be drawn while scrolled", String(arrow?.tool));
const arrowScreenY = arrow ? arrow.points[0].y - 320 : null;
check(
  arrow && Math.abs(arrowScreenY - (scrolled.y + 10)) < 3,
  "and it is stored at the page position the cursor was over",
  arrow ? `stored ${Math.round(arrow.points[0].y)}, expected ${Math.round(scrolled.y + 10 + 320)}` : "no arrow",
);

// Leave the page exactly as the reload test expects it: no marks, no spacer, and
// scrolled back to the top.
if (arrow) await tell({ type: "remove-mark", id: arrow.id });
await page.evaluate(`
  (() => {
    document.body.lastElementChild.remove();
    window.scrollTo(0, 0);
    return true;
  })()
`);
await sleep(400);
check((await state())?.marks?.length === 0, "the test page is clean before the reload checks", "");

/* ----------------------- 9. marks survive a reload ------------------------- */

await tell({ type: "set-tool", tool: "box" });
await tell({ type: "toggle-markup", enabled: true });
// Inside p1, not between paragraphs: a box drawn in a gap has no paragraph to
// follow, by design.
await drag({ x: left, y: nearby(box.p1.y + 6) }, { x: right, y: nearby(box.p1.y + 34) });
await tell({ type: "toggle-markup", enabled: false });
await sleep(300);

const boxed = await state();
check(boxed?.marks?.[0]?.anchor?.blockPath !== "", "the box is anchored to a paragraph", JSON.stringify(boxed?.marks?.[0]?.anchor?.blockPath));
const beforeReload = boxed;
check(beforeReload?.marks?.length === 1, "a box is saved before the reload", String(beforeReload?.marks?.length));

await page.call("Page.reload", { ignoreCache: false });
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(2200);

// The body content is gone after a reload, so put the same paragraphs back: the
// mark's block path and text are what should bring it home.
await page.evaluate(`
  document.body.innerHTML = '<h1 id="top">Chip supply chains</h1>'
    + '<p id="p1">The most important sentence is the one about advanced packaging capacity, which constrains every vendor at once.</p>'
    + '<p id="p2">Demand kept rising through the quarter even as prices fell, according to the filing.</p>';
  window.scrollTo(0, 0);
  true
`);
await sleep(1200);

const afterReload = await state();
check(afterReload?.marks?.length === 1, "the mark is still in storage after a reload", String(afterReload?.marks?.length));
check(afterReload?.marks?.[0]?.tool === "box", "with its tool intact");

const repainted = await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] rect[data-mark-id]').length`);
check(repainted === 1, "and is drawn back onto the page without opening the toolbar", String(repainted));
check(
  (await page.evaluate(`document.querySelector('[data-chipsift-ui="toolbar"]')?.hidden ?? true`)) === true,
  "without showing the toolbar uninvited",
);

/* ------------------- 10. a mark follows the block it is on ----------------- */

const beforeShift = await page.evaluate(`
  (() => {
    const rect = document.querySelector('[data-chipsift-ui="marks"] rect[data-mark-id]');
    const p = document.getElementById("p1").getBoundingClientRect();
    return { markY: Number(rect.getAttribute("y")), blockY: p.top + window.scrollY };
  })()
`);

// An advert or a "related" block loading above the article is the common case.
await page.evaluate(`
  (() => {
    const banner = document.createElement("div");
    banner.id = "late-banner";
    banner.style.cssText = "height:120px;background:#eee";
    banner.textContent = "Advertisement loaded late";
    document.body.insertBefore(banner, document.body.firstChild);
    return true;
  })()
`);
await sleep(1400);

const afterShift = await page.evaluate(`
  (() => {
    const rect = document.querySelector('[data-chipsift-ui="marks"] rect[data-mark-id]');
    const p = document.getElementById("p1").getBoundingClientRect();
    return {
      markY: Number(rect.getAttribute("y")),
      blockY: p.top + window.scrollY,
      lost: rect.dataset.lost || null,
      // p1 is now the third child of body, so a naive index lookup would miss it.
      stillFound: rect.dataset.lost !== "true",
    };
  })()
`);
const blockMoved = afterShift.blockY - beforeShift.blockY;
const markMoved = afterShift.markY - beforeShift.markY;
check(blockMoved > 100, "the test really did push the article down", `${Math.round(blockMoved)}px`);
check(
  Math.abs(markMoved - blockMoved) < 3,
  "the mark moves with its paragraph",
  `block ${Math.round(blockMoved)}px, mark ${Math.round(markMoved)}px`,
);
check(afterShift.lost === null, "and is not reported as lost", String(afterShift.lost));

/* ------------------- 11. a vanished block is kept, not deleted ------------- */

await page.evaluate(`
  (() => {
    document.getElementById("p1").remove();
    return true;
  })()
`);
await sleep(1400);

const afterRemoval = await state();
check(afterRemoval?.marks?.length === 1, "removing the paragraph does not delete the mark", String(afterRemoval?.marks?.length));
check((afterRemoval?.anchor?.marksLost || 0) === 1, "it is reported as lost instead", String(afterRemoval?.anchor?.marksLost));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] rect[data-mark-id][data-lost="true"]').length`)) === 1,
  "and is still drawn, dimmed, where it was",
);

/* -------------------------- 12. removal from the popup --------------------- */

const markId = afterRemoval?.marks?.[0]?.id;
const removed = await tell({ type: "remove-mark", id: markId });
await sleep(300);
const afterRemove = await state();
check(removed?.ok === true, "the popup can remove a mark", JSON.stringify(removed));
check(afterRemove?.marks?.length === 0, "and it is gone from storage", String(afterRemove?.marks?.length));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] [data-mark-id]').length`)) === 0,
  "and from the page",
);

/* ---------------------------- 13. the popup list --------------------------- */

const listed = await popup.evaluate(`
  (async () => {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find((t) => (t.url || "").includes("marks="));
    const state = await chrome.tabs.sendMessage(tab.id, { type: "get-state" });
    return { marks: (state.marks || []).length, drawing: state.drawing };
  })().catch((e) => ({ error: String(e) }))
`);
check(listed?.marks === 0 && listed?.drawing === false, "the popup sees an empty, closed markup state", JSON.stringify(listed));

const failures = finish();
await client.close();
process.exit(failures === 0 ? 0 : 1);
