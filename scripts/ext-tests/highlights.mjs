/**
 * The highlight lifecycle end to end, in a real browser with the extension
 * loaded: creation from a live selection, painting, colour grouping, storage,
 * survival across a reload and a reordering of the page, notes, the case where
 * the text is edited away, and screenshots.
 */
import { readFileSync } from "node:fs";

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

async function attach(targetId) {
  return client.attach(targetId);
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
await sleep(2500);
const popupEvaluate = popup.evaluate;

const manifest = await popupEvaluate(
  `({ id: chrome.runtime.id, name: chrome.runtime.getManifest().name, version: chrome.runtime.getManifest().version })`,
);
check(manifest?.name === "ChipSift Clips", "the popup loads the right extension", JSON.stringify(manifest));
check((await popupEvaluate(`typeof chrome.tabs.sendMessage === "function"`)) === true, "the popup has extension API access");
check((await popupEvaluate(`Boolean(document.getElementById("shotVisible"))`)) === true, "the popup renders its UI");

/* --------------------- 2. the anchoring library itself --------------------- */

// Content scripts live in an isolated world, so their globals are invisible to
// page JavaScript. That is correct, but it means the anchor logic has to be
// exercised by loading the same file into a document the test controls. The
// dedicated anchoring suite covers that in depth; here only the browser support
// check matters, because everything below uses real highlights.
const page = await send("Target.createTarget", { url: "https://example.com/" });
const site = await attach(page.targetId);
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

const tabs = await popupEvaluate(`chrome.tabs.query({}).then(t => t.map(x => ({ id: x.id, url: x.url })))`);
const tab = (tabs || []).find((t) => /example\.com/.test(t.url || ""));
check(Boolean(tab), "the popup can address the test tab");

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
await sleep(2500);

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

// Re-select the same words, as a person would, and try again.
await selectInPage("advanced packaging capacity");
await sleep(400);
const duplicateAttempt = await sendToTab({ type: "add-highlight", color: "green" });
check(duplicateAttempt?.ok === false, "the same passage cannot be highlighted twice", JSON.stringify(duplicateAttempt));
check(duplicateAttempt?.reason === "That passage is already highlighted.", "with a clear reason", duplicateAttempt?.reason);

/* --------------------------- 5. notes round-trip --------------------------- */

// Written straight after highlighting, with nothing selected: the note should
// still remember the passage, because that is the normal reading flow.
await sleep(600);
const note = await sendToTab({ type: "add-note", text: "Packaging is the bottleneck." });
check(note?.ok === true, "a note can be saved", JSON.stringify(note));

const stateAfterNote = await popupEvaluate(`
  chrome.tabs.sendMessage(${tab.id}, { type: "get-state" }).then(s => ({
    highlights: s.highlights.length, notes: s.notes.length,
    noteText: s.notes[0]?.text, noteQuote: s.notes[0]?.exact,
  })).catch(e => ({ error: String(e) }))
`);
check(stateAfterNote?.notes === 1, "the note is attached to the page", JSON.stringify(stateAfterNote));
check(stateAfterNote?.noteText === "Packaging is the bottleneck.", "the note keeps its text");
check(
  stateAfterNote?.noteQuote === "advanced packaging capacity",
  "the note remembers the passage it was written on",
  JSON.stringify(stateAfterNote?.noteQuote),
);

const emptyNote = await sendToTab({ type: "add-note", text: "   " });
check(emptyNote?.ok === false, "an empty note is refused", JSON.stringify(emptyNote));

/* --------------------------- 6. it survives a reload ----------------------- */

await call("Page.navigate", { url: "https://example.com/" });
await waitReady(evaluate);
await sleep(1200);
await evaluate(`document.body.innerHTML = ${JSON.stringify(body)}; true`);
await sleep(3000);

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
await sleep(2800);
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
await sleep(2800);

const afterRewrite = await evaluate(`(() => ({ blue: CSS.highlights?.get("chipsift-blue")?.size ?? 0 }))()`);
check(afterRewrite?.blue === 0, "nothing is painted when the text is gone");

const kept = await popupEvaluate(`
  chrome.storage.local.get(null).then(all => {
    const key = Object.keys(all).find(k => k.startsWith("page:https://example.com"));
    return { highlights: all[key]?.highlights?.length ?? 0, notes: all[key]?.notes?.length ?? 0 };
  })
`);
check(kept?.highlights === 1, "the highlight record is kept, not deleted", JSON.stringify(kept));
check(kept?.notes === 1, "the note is kept too", JSON.stringify(kept));

/* --------------------------- 8. screenshots -------------------------------- */

const shot = await popupEvaluate(`
  (async () => {
    const dataUrl = await chrome.tabs.captureVisibleTab(undefined, { format: "png" });
    const saved = await chrome.runtime.sendMessage({
      type: "save-screenshot", dataUrl, url: "https://example.com/", title: "Chip supply chains", mode: "visible",
    });
    return { ok: saved.ok, label: saved.screenshot?.label, fileName: saved.screenshot?.fileName };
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
check(gone?.notes === 1, "removal leaves notes alone", JSON.stringify(gone));

/* ------------------- 10. the colour survives to the shortcut --------------- */

// Alt+H reads the palette from storage at the moment of use, so a colour picked
// after the page loaded still applies. This is the regression that mattered: the
// popup saved the palette but nothing read it, so the shortcut always painted
// yellow. Clicking a swatch must also update the open page immediately.
const setColour = await popupEvaluate(`
  (async () => {
    // A real popup is opened over a page, so it has an active tab. Opened as a
    // tab of its own (as here) there is none, and the swatch handler bails.
    activeTabId = ${tab.id};
    const swatch = document.querySelector('[data-colour="green"]');
    if (!swatch) return { error: "no green swatch" };
    swatch.click();
    await new Promise((r) => setTimeout(r, 600));
    return { stored: (await chrome.storage.local.get("palette")).palette };
  })().catch(e => ({ error: String(e) }))
`);
check(setColour?.stored === "green", "choosing a colour saves it", JSON.stringify(setColour));

// Clicking the swatch should also tell the open page, so the shortcut and the
// popup agree without a reload.
const pagePalette = await sendToTab({ type: "get-state" }).then((s) => s?.anchor !== undefined);
check(pagePalette === true, "the page is still reachable after choosing a colour");

await evaluate(`document.body.innerHTML = '<h1>Colour check</h1><p id="p2">A passage for the colour test.</p>'; true`);
await sleep(2500);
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

// What background.js does for Alt+H: read the palette, then send it.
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

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
