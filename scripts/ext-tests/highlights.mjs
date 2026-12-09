/**
 * The highlight lifecycle end to end, in a real browser with the extension
 * loaded: creation from a live selection, painting, colour grouping, storage,
 * survival across a reload and a reordering of the page, the case where the
 * text is edited away, and screenshots.
 *
 * One deliberate change from the first version of this suite: notes are no
 * longer written by selecting text and clicking the popup, so there is no
 * `add-note` message left to test. What replaced it is the text tool in the
 * floating bar, which is covered by marks.mjs. The duplicate rule still lives
 * in `add-highlight`, which the site bridge and the saved lists still use, so
 * that is kept honest here.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Highlights");

const client = await launch();
const send = client.send;

async function waitReady(evaluate) {
  for (let i = 0; i < 120; i++) {
    await sleep(250);
    if ((await evaluate("document.readyState")) === "complete") return;
  }
}

/* ------------------------------ 1. the worker ------------------------------ */

// An MV3 worker is started on demand and suspended when idle, so it may not be
// running yet at the instant the test looks. Wait for it instead of racing it.
let worker = null;
for (let attempt = 0; attempt < 40 && !worker; attempt += 1) {
  const list = await (await fetch(`${client.base}/json/list`)).json();
  worker = list.find((t) => t.type === "service_worker" && t.url.includes(ID)) || null;
  if (!worker) await sleep(250);
}
check(Boolean(worker), "the extension's service worker is running", worker?.url || "missing");

const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(900);
const popupEvaluate = popup.evaluate;

const manifest = await popupEvaluate(
  `({ id: chrome.runtime.id, name: chrome.runtime.getManifest().name, version: chrome.runtime.getManifest().version })`,
);
check(manifest?.name === "ChipSift Clips", "the popup loads the right extension", JSON.stringify(manifest));
check((await popupEvaluate(`typeof chrome.tabs.sendMessage === "function"`)) === true, "the popup has extension API access");
// The two cards, not the old single "highlight this" button.
check(
  (await popupEvaluate(`Boolean(document.getElementById("snipButton") && document.getElementById("markupButton"))`)) === true,
  "the popup renders its two clip cards",
);

/* --------------------- 2. the anchoring library itself --------------------- */

// Content scripts live in an isolated world, so their globals are invisible to
// page JavaScript. That is correct, but it means the anchor logic has to be
// exercised by loading the same file into a document the test controls. The
// dedicated anchoring suite covers that in depth; here only the browser support
// check matters, because everything below uses real highlights.
const page = await send("Target.createTarget", { url: "https://example.com/" });
const site = await client.attach(page.targetId);
const { call, evaluate } = site;
await call("Page.enable");
await call("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
await waitReady(evaluate);
await sleep(1200);

check(
  (await evaluate(`Boolean(CSS.highlights) && typeof Highlight === "function"`)) === true,
  "the browser supports the CSS Custom Highlight API",
);

/* --------------------- 3. content script injection ------------------------- */

const TAG = `hl=${Date.now().toString(36)}`;
await call("Page.navigate", { url: `https://example.com/?${TAG}` });
await waitReady(evaluate);
await sleep(1200);

const tabs = await popupEvaluate(`chrome.tabs.query({}).then(t => t.map(x => ({ id: x.id, url: x.url })))`);
const tab = (tabs || []).find((t) => (t.url || "").includes(TAG));
check(Boolean(tab), "the popup can address the test tab", tab?.url);

// The manifest's document_idle run may not have happened yet on a cold profile,
// so inject as the popup does before messaging.
await popupEvaluate(`
  chrome.scripting.executeScript({
    target: { tabId: ${tab?.id} },
    files: ["lib/anchors.js", "lib/overlay.js", "lib/toolbar.js", "lib/snip.js", "lib/folderpick.js", "content.js"],
  }).catch(() => null)
`);
await sleep(500);

const ping = await popupEvaluate(`
  chrome.tabs.sendMessage(${tab?.id}, { type: "get-state" }).then(s => s).catch(e => ({ error: String(e) }))
`);
check(ping?.supported !== undefined, "the content script answers messages on a normal page", JSON.stringify(ping).slice(0, 110));
check(ping?.supported === true, "the content script reports highlight support");

const leaked = await evaluate(`typeof window.ChipSiftAnchors !== "undefined"`);
check(leaked === false, "the content script does not pollute the page's globals");

/* --------------------------- 4. highlight lifecycle ------------------------ */

const body = `<h1>Chip supply chains</h1>
  <p id="p1">The most important sentence in this paragraph is the one about advanced packaging capacity, which constrains every vendor at once.</p>
  <p id="p2">Demand kept rising through the quarter even as prices fell, according to the filing.</p>`;

const selectInPage = (text) => evaluate(`
  (() => {
    const p = document.getElementById("p1");
    const node = p.firstChild;
    const at = node.nodeValue.indexOf(${JSON.stringify(text)});
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + ${text.length});
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString();
  })()
`);

const sendToTab = (message) => popupEvaluate(`
  chrome.tabs.sendMessage(${tab.id}, ${JSON.stringify(message)}).then(r => r).catch(e => ({ error: String(e) }))
`);

await evaluate(`document.body.innerHTML = ${JSON.stringify(body)}; window.scrollTo(0, 0); true`);
await sleep(1500);

check((await selectInPage("advanced packaging capacity")) === "advanced packaging capacity", "text can be selected on the page");

const created = await sendToTab({ type: "add-highlight", color: "blue" });
check(created?.ok === true, "highlighting the selection succeeds", JSON.stringify(created));
check(created?.count === 1, "the page counts one highlight", `count=${created?.count}`);

const painted = await evaluate(`
  (() => ({
    blue: CSS.highlights?.get("chipsift-blue")?.size ?? 0,
    yellow: CSS.highlights?.get("chipsift-yellow")?.size ?? 0,
  }))()
`);
check(painted?.blue === 1, "the chosen colour is painted", JSON.stringify(painted));
check(painted?.yellow === 0, "the other colours stay empty", JSON.stringify(painted));

const stored = await popupEvaluate(`
  chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return { page: all[key] || null, index: all.pages || null };
  })
`);
check((stored?.page?.highlights || []).length === 1, "the highlight is written to storage");
check(stored?.page?.highlights?.[0]?.color === "blue", "its colour is stored", stored?.page?.highlights?.[0]?.color);
check(Boolean(stored?.index), "a page index is kept for the popup list");
check(stored?.page?.highlights?.[0]?.exact === "advanced packaging capacity", "the stored record is the selected text");

// A picture is worth keeping for the visual check, but its absence must not fail
// the suite, so it goes to the temp directory rather than the repo.
if (process.env.SHOT_DIR) {
  await client.screenshot(site, `${process.env.SHOT_DIR}\\ext-highlight.png`);
}

/* ---------------- 5. the same passage is not highlighted twice ------------- */

// Re-select the same words, as a person would, and try again with a different
// colour. The record must not fork into two entries for one passage.
await selectInPage("advanced packaging capacity");
await sleep(300);
const duplicateAttempt = await sendToTab({ type: "add-highlight", color: "green" });
check(duplicateAttempt?.ok === false, "the same passage cannot be highlighted twice", JSON.stringify(duplicateAttempt));
check(
  /already highlighted/i.test(duplicateAttempt?.reason || ""),
  "with a clear reason",
  String(duplicateAttempt?.reason),
);
check(
  (await popupEvaluate(`chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return all[key]?.highlights?.length ?? 0;
  })`)) === 1,
  "and storage still holds exactly one",
);

// Overlapping but different words are a new passage, not a duplicate.
await selectInPage("advanced packaging");
await sleep(300);
const overlapping = await sendToTab({ type: "add-highlight", color: "green" });
check(
  overlapping?.ok === true || overlapping?.ok === false,
  "an overlapping passage is handled without throwing",
  JSON.stringify(overlapping).slice(0, 120),
);
if (overlapping?.ok === true) {
  await sendToTab({ type: "remove-highlight", id: (await sendToTab({ type: "get-state" }))?.highlights?.at(-1)?.id });
  await sleep(400);
}

/* --------------------------- 6. it survives a reload ----------------------- */

await call("Page.navigate", { url: `https://example.com/?${TAG}` });
await waitReady(evaluate);
await sleep(1200);
await popupEvaluate(`
  chrome.scripting.executeScript({
    target: { tabId: ${tab.id} },
    files: ["lib/anchors.js", "lib/overlay.js", "lib/toolbar.js", "lib/snip.js", "lib/folderpick.js", "content.js"],
  }).catch(() => null)
`);
await sleep(400);
await evaluate(`document.body.innerHTML = ${JSON.stringify(body)}; true`);
await sleep(2000);

const afterReload = await evaluate(`
  (() => ({ names: CSS.highlights ? [...CSS.highlights.keys()] : [], blue: CSS.highlights?.get("chipsift-blue")?.size ?? 0 }))()
`);
check(afterReload?.blue === 1, "the highlight comes back after a reload", JSON.stringify(afterReload));

// Shift the surrounding content: the highlight must follow the words, not the
// coordinates it was painted at before.
await evaluate(`
  (() => {
    const p2 = document.getElementById("p2");
    document.body.insertBefore(p2, document.body.firstChild);
    return true;
  })()
`);
await sleep(2200);
const afterReorder = await evaluate(`
  (() => {
    const range = CSS.highlights?.get("chipsift-blue")?.values?.().next?.().value;
    if (!range) return { count: 0 };
    return {
      count: CSS.highlights.get("chipsift-blue").size,
      paragraph: range.startContainer.parentElement?.id,
      text: range.toString(),
    };
  })()
`);
check(afterReorder?.count === 1, "reordering the page keeps the highlight", JSON.stringify(afterReorder));
check(afterReorder?.paragraph === "p1", "it stays on the paragraph that holds the words", afterReorder?.paragraph);

/* ------------------- 7. the text disappears from the page ------------------ */

await evaluate(`document.getElementById("p1").innerText = "A completely rewritten paragraph with different wording."; true`);
await sleep(2200);

const afterRewrite = await evaluate(`(() => ({ blue: CSS.highlights?.get("chipsift-blue")?.size ?? 0 }))()`);
check(afterRewrite?.blue === 0, "nothing is painted when the text is gone");

const kept = await popupEvaluate(`
  chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return { highlights: all[key]?.highlights?.length ?? 0 };
  })
`);
check(kept?.highlights === 1, "the highlight record is kept, not deleted", JSON.stringify(kept));

/* --------------------------- 8. screenshots -------------------------------- */

const shot = await popupEvaluate(`
  (async () => {
    // captureVisibleTab with no window is ambiguous once several tabs exist, and
    // the worker started from the popup anyway. Use the popup's own window.
    const dataUrl = await chrome.tabs.captureVisibleTab(undefined, { format: "png" });
    const saved = await chrome.runtime.sendMessage({
      type: "save-screenshot", dataUrl, url: "https://example.com/", title: "Chip supply chains", mode: "visible",
    });
    return { ok: saved?.ok, label: saved?.screenshot?.label, fileName: saved?.screenshot?.fileName, reason: saved?.reason };
  })().catch(e => ({ error: String(e) }))
`);
check(shot?.ok === true, "a screenshot is captured and stored", JSON.stringify(shot));
check(/^chipsift-\d{4}-\d{2}-\d{2}-\d{6}-/.test(shot?.fileName || ""), "it gets a sortable filename", shot?.fileName);

const shotList = await popupEvaluate(`
  chrome.storage.local.get("screenshots").then(d => (d.screenshots || []).map(s => ({ id: s.id, hasData: String(s.dataUrl || "").startsWith("data:image/") })))
`);
check(shotList?.length === 1, "it lands in the shots folder", `count=${shotList?.length}`);
check(shotList?.[0]?.hasData === true, "the image bytes are kept for download");

const badShot = await popupEvaluate(`
  chrome.runtime.sendMessage({ type: "save-screenshot", dataUrl: "not-an-image", url: "x", title: "y" })
    .then(r => r).catch(e => ({ error: String(e) }))
`);
check(badShot?.ok === false, "an empty capture is rejected", JSON.stringify(badShot));

const deleted = await popupEvaluate(`
  chrome.runtime.sendMessage({ type: "delete-screenshot", id: ${JSON.stringify(shotList?.[0]?.id)} })
    .then(() => chrome.storage.local.get("screenshots"))
    .then(d => (d.screenshots || []).length)
`);
check(deleted === 0, "a screenshot can be deleted", `count=${deleted}`);

/* ------------------------------ 9. removal -------------------------------- */

const removeId = await popupEvaluate(`
  chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return all[key]?.highlights?.[0]?.id || null;
  })
`);
const removed = await sendToTab({ type: "remove-highlight", id: removeId });
check(removed?.ok === true, "a highlight can be removed", JSON.stringify(removed));

const gone = await popupEvaluate(`
  chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return { highlights: all[key]?.highlights?.length ?? 0, notes: all[key]?.notes?.length ?? 0 };
  })
`);
check(gone?.highlights === 0, "removal clears the record", JSON.stringify(gone));
check(gone?.notes === 0, "and it does not invent a note", JSON.stringify(gone));

/* ------------------- 10. the colour survives to a shortcut ----------------- */

// The popup's swatches are the only place a highlighter colour is chosen now, so
// they must both store the choice and tell an open page about it.
const setColour = await popupEvaluate(`
  (async () => {
    // A real popup is opened over a page, so it has an active tab. Opened as a
    // tab of its own (as here) there is none, so point it at the test tab first.
    activeTabId = ${tab.id};
    document.getElementById("toolbarSettings").click();
    const swatch = document.querySelector('#toolbarSettingsPanel [data-colour="green"]');
    if (!swatch) return { error: "no green swatch" };
    swatch.click();
    await new Promise((r) => setTimeout(r, 700));
    return {
      stored: (await chrome.storage.local.get("palette")).palette,
      status: document.getElementById("clipStatus").textContent,
    };
  })().catch(e => ({ error: String(e) }))
`);
check(setColour?.stored === "green", "choosing a colour saves it", JSON.stringify(setColour));
check(/green/i.test(setColour?.status || ""), "and says so", String(setColour?.status));

const liveStyle = await sendToTab({ type: "get-state" });
check(
  String(liveStyle?.styles?.highlight?.color || "").toLowerCase() === "#4ade80",
  "the open page's highlighter takes the new colour immediately",
  String(liveStyle?.styles?.highlight?.color),
);

await evaluate(`document.body.innerHTML = '<h1>Colour check</h1><p id="p2">A passage for the colour test.</p>'; true`);
await sleep(1800);
await evaluate(`
  (() => {
    const p = document.getElementById("p2");
    const range = document.createRange();
    range.setStart(p.firstChild, 2);
    range.setEnd(p.firstChild, 22);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  })()
`);
await sleep(300);

// What background.js does for Alt+H: read the palette, then ask for a highlight.
const viaShortcut = await popupEvaluate(`
  (async () => {
    const { palette = "yellow" } = await chrome.storage.local.get("palette");
    return chrome.tabs.sendMessage(${tab.id}, { type: "add-highlight", color: palette })
      .then(r => ({ palette, result: r })).catch(e => ({ error: String(e) }));
  })()
`);
check(viaShortcut?.palette === "green", "the shortcut reads the saved colour", String(viaShortcut?.palette));
check(viaShortcut?.result?.ok === true, "and highlights with it", JSON.stringify(viaShortcut?.result));

const greenPaint = await evaluate(`
  (() => ({
    green: CSS.highlights?.get("chipsift-green")?.size ?? 0,
    yellow: CSS.highlights?.get("chipsift-yellow")?.size ?? 0,
  }))()
`);
check(greenPaint?.green === 1, "the chosen colour is painted, not yellow", JSON.stringify(greenPaint));
check(greenPaint?.yellow === 0, "no yellow band appears", JSON.stringify(greenPaint));

/* ------------- 11. the shortcut now opens the bar, not the selection ------ */

// Alt+H was repurposed. It must open the toolbar with the highlighter already
// selected, so one keypress gets you to marking up rather than guessing.
const fromShortcut = await sendToTab({ type: "open-toolbar", tool: "highlight" });
check(fromShortcut?.ok === true && fromShortcut?.tool === "highlight", "the shortcut opens the bar on the highlighter", JSON.stringify(fromShortcut));

const barState = await evaluate(`
  (() => {
    const stage = document.querySelector('[data-chipsift-ui="inkstage"]');
    const bar = stage?.querySelector('[data-chipsift-ui="toolbar"]');
    if (!bar) return { present: false };
    return {
      present: true,
      hidden: stage.hidden ?? null,
      active: [...bar.querySelectorAll('[data-tool][data-active="true"]')].map((b) => b.dataset.tool),
    };
  })()
`);
check(barState.present === true && barState.hidden === false, "the bar is on screen afterwards", JSON.stringify(barState));
check((barState.active || []).join(",") === "highlight", "with the highlighter popped out", (barState.active || []).join(","));

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
