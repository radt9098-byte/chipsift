/**
 * The snip tool: freeze the tab, drag a box, crop it.
 *
 * Two things here can only be checked in a browser: that the frozen image is the
 * page and *not* the extension's own toolbar, and that the crop dimensions match
 * the box that was dragged. The first is the bug the first pass shipped, so it
 * is checked by sampling pixels rather than by trusting the code.
 *
 * A local HTTP server is used rather than example.com, so the page is a known
 * colour in every corner and the crop math has something to fail against.
 */
import { createServer } from "node:http";
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Snip");

// Known, unambiguous content: a solid colour per quadrant.
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; padding: 0; background: #0b3d91; }
  .quad { position: absolute; }
  #tl { left: 0; top: 0; width: 50vw; height: 50vh; background: #1050c0; }
  #tr { right: 0; top: 0; width: 50vw; height: 50vh; background: #d02020; }
  #bl { left: 0; bottom: 0; width: 50vw; height: 50vh; background: #20a020; }
  #br { right: 0; bottom: 0; width: 50vw; height: 50vh; background: #e0c000; }
</style></head><body>
  <div class="quad" id="tl"></div><div class="quad" id="tr"></div>
  <div class="quad" id="bl"></div><div class="quad" id="br"></div>
</body></html>`;

const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(PAGE);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const client = await launch();
const TAG = `snip=${Date.now().toString(36)}`;

const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(900);

const page = await client.open(`${ORIGIN}/?${TAG}`);
await page.call("Page.enable");
await page.call("Emulation.setDeviceMetricsOverride", { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(1200);

let tabId = null;
for (let attempt = 0; attempt < 40 && !tabId; attempt += 1) {
  tabId = await popup.evaluate(`
    chrome.tabs.query({}).then((tabs) => {
      const hit = tabs.find((t) => (t.url || "").includes(${JSON.stringify(TAG)}));
      return hit ? hit.id : null;
    })
  `);
  if (!tabId) await sleep(200);
}
check(Boolean(tabId), "the popup can address the test tab", String(tabId));

await popup.evaluate(`
  chrome.scripting.executeScript({
    target: { tabId: ${tabId} },
    files: ["lib/anchors.js", "lib/overlay.js", "lib/toolbar.js", "lib/snip.js", "lib/folderpick.js", "content.js"],
  }).catch(() => null)
`);
await sleep(500);

const tell = (message) =>
  popup.evaluate(`
    chrome.tabs.sendMessage(${tabId}, ${JSON.stringify(message)})
      .then((r) => r ?? null)
      .catch((e) => ({ error: String(e) }))
  `);

async function dragBox(from, to, steps = 12) {
  await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i += 1) {
    await page.call("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: Math.round(from.x + ((to.x - from.x) * i) / steps),
      y: Math.round(from.y + ((to.y - from.y) * i) / steps),
      button: "left",
      buttons: 1,
    });
  }
  await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(450);
}

const key = async (name, code, which) => {
  await page.call("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: which });
  await page.call("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: which });
  await sleep(400);
};

/* ---------------------- 1. the overlay and its dimmer --------------------- */

const started = await tell({ type: "start-snip" });
check(started?.ok === true && started?.started === true, "the page starts a snip", JSON.stringify(started));
await sleep(1000);

const overlay = await page.evaluate(`
  (() => {
    const s = document.querySelector('[data-chipsift-ui="snip"]');
    if (!s) return { present: false };
    const canvas = s.querySelector("canvas");
    const bands = [...s.querySelectorAll("[data-band]")].map((b) => {
      const r = b.getBoundingClientRect();
      return { name: b.dataset.band, w: Math.round(r.width), h: Math.round(r.height), bg: getComputedStyle(b).backgroundColor };
    });
    return {
      present: true,
      canvas: canvas ? [canvas.width, canvas.height] : null,
      bands,
      hint: s.querySelector("[data-hint]")?.textContent || null,
      actionsHidden: s.querySelector("[data-actions]")?.hidden ?? null,
      zIndex: Number(getComputedStyle(s).zIndex),
      cursor: getComputedStyle(s).cursor,
      stageHidden: document.querySelector('[data-chipsift-ui="inkstage"]')?.hidden ?? null,
    };
  })()
`);

check(overlay.present === true, "a snip overlay is placed over the page");
check(overlay.canvas?.[0] === 1000 && overlay.canvas?.[1] === 800, "with the tab frozen at its real pixel size", JSON.stringify(overlay.canvas));
check(overlay.bands.length === 4, "the dimmer is drawn as four bands, not one sheet", String(overlay.bands.length));
check(overlay.zIndex >= 2147483646, "so the overlay sits above everything", String(overlay.zIndex));
check(overlay.cursor === "crosshair", "with a crosshair, like a snipping tool", overlay.cursor);
check(/drag a box/i.test(overlay.hint || ""), "and a plain instruction", overlay.hint);
check(overlay.actionsHidden === true, "no Save button until there is something to save", String(overlay.actionsHidden));
// The bar may never have been opened on this page, in which case there is no
// stage at all; what matters is that it is not visible during the snip.
check(overlay.stageHidden === true || overlay.stageHidden === null, "the markup bar is out of the shot", String(overlay.stageHidden));

// Before a selection the dimmer covers the whole viewport.
const wholeCover = overlay.bands.find((b) => b.name === "top");
check(wholeCover && wholeCover.w === 1000 && wholeCover.h === 800, "before selecting, the dimmer covers the viewport", JSON.stringify(wholeCover));

/* --------------------------- 2. the frozen image ------------------------- */

// The bar was open when the snip started. If the capture happened before it
// left the screen, the frozen image has a light pill across the bottom where the
// page should be. Sample where the bar lives.
await tell({ type: "open-toolbar" });
await sleep(600);
const barRect = await page.evaluate(`
  (() => { const b = document.querySelector('[data-chipsift-ui="toolbar"]'); const r = b.getBoundingClientRect();
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) }; })()
`);

// Cancel and restart so this snip is taken with the bar definitely open.
await key("Escape", "Escape", 27);
check((await page.evaluate(`!document.querySelector('[data-chipsift-ui="snip"]')`)) === true, "Escape cancels the snip");

await tell({ type: "open-toolbar" });
await sleep(700);
const restarted = await tell({ type: "start-snip" });
check(restarted?.ok === true, "a snip can be started again with the bar open");
await sleep(1000);

const frozen = await page.evaluate(`
  (() => {
    const s = document.querySelector('[data-chipsift-ui="snip"]');
    if (!s) return null;
    const canvas = s.querySelector("canvas");
    const c = document.createElement("canvas");
    c.width = canvas.width; c.height = canvas.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(canvas, 0, 0);
    const pick = (x, y) => [...ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3);
    const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 26);
    return {
      // Where the bar was: must be page, not a white pill.
      atBar: pick(${barRect.x}, ${barRect.y}),
      // The four quadrants prove the image is the page itself.
      tl: pick(250, 200),
      tr: pick(750, 200),
      bl: pick(250, 600),
      br: pick(750, 600),
      isBarPill: near(pick(${barRect.x}, ${barRect.y}), [248, 248, 248]),
      tlOk: near(pick(250, 200), [16, 80, 192]),
      trOk: near(pick(750, 200), [208, 32, 32]),
      blOk: near(pick(250, 600), [32, 160, 32]),
      brOk: near(pick(750, 600), [224, 192, 0]),
    };
  })()
`);
check(frozen?.isBarPill === false, "the frozen image does not contain the extension's toolbar", JSON.stringify(frozen?.atBar));
check(frozen?.tlOk && frozen?.trOk && frozen?.blOk && frozen?.brOk, "it is a faithful copy of the page", JSON.stringify({ tl: frozen?.tl, tr: frozen?.tr, bl: frozen?.bl, br: frozen?.br }));

/* ------------------------- 3. dragging a selection ---------------------- */

await dragBox({ x: 100, y: 120 }, { x: 460, y: 380 });

const selected = await page.evaluate(`
  (() => {
    const s = document.querySelector('[data-chipsift-ui="snip"]');
    const sel = s.querySelector("[data-selection]");
    const act = s.querySelector("[data-actions]");
    if (!sel) return { present: false };
    const r = sel.getBoundingClientRect();
    const a = act?.getBoundingClientRect();
    const bands = [...s.querySelectorAll("[data-band]")].map((b) => {
      const br = b.getBoundingClientRect();
      return { name: b.dataset.band, x: Math.round(br.x), y: Math.round(br.y), w: Math.round(br.width), h: Math.round(br.height) };
    });
    return {
      present: true,
      hidden: sel.hidden,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      sizeLabel: sel.dataset.size || null,
      actionsHidden: act?.hidden ?? null,
      actionsAt: a ? { x: Math.round(a.x), y: Math.round(a.y), bottom: Math.round(a.bottom) } : null,
      overlaps: a ? !(a.right < r.left || a.left > r.right || a.bottom < r.top || a.top > r.bottom) : null,
      bands,
      hint: s.querySelector("[data-hint]")?.textContent || null,
    };
  })()
`);

check(selected.hidden === false, "the selection box is shown while dragging");
check(
  Math.abs(selected.rect.w - 360) <= 3 && Math.abs(selected.rect.h - 260) <= 3,
  "it matches the box that was dragged",
  JSON.stringify(selected.rect),
);
check(selected.sizeLabel === "360 x 260", "with a live size readout", String(selected.sizeLabel));
check(selected.actionsHidden === false, "Save and Cancel appear once there is a box");
check(selected.overlaps === false, "and they sit clear of the selection", JSON.stringify(selected.actionsAt));
check(
  selected.actionsAt && selected.actionsAt.bottom <= 800,
  "while staying inside the viewport",
  JSON.stringify(selected.actionsAt),
);
check(/enter/i.test(selected.hint || "") && /esc/i.test(selected.hint || ""), "the hint names both keys", selected.hint);

// The dimmer must now have a hole exactly where the selection is.
const [top, bottom, left, right] = ["top", "bottom", "left", "right"].map((n) => selected.bands.find((b) => b.name === n));
check(top.h === 120 && top.w === 1000, "the dimmer above the selection is trimmed", JSON.stringify(top));
check(bottom.y === 380 && bottom.h === 420, "and below it", JSON.stringify(bottom));
check(left.x === 0 && left.w === 100 && left.h === 260, "and on the left", JSON.stringify(left));
check(right.x === 460 && right.w === 540, "and on the right", JSON.stringify(right));

/* --------------------------- 4. saving the crop ------------------------- */

const before = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);
await page.evaluate(`document.querySelector('[data-chipsift-ui="snip"] [data-actions] button[data-primary="true"]').click(); true`);

// Save now asks which folder before it writes anything.
await client.waitFor(page, `Boolean(document.querySelector('[data-chipsift-ui="folder-pick"]'))`);
await sleep(200);

const picker = await page.evaluate(`
  (() => {
    const root = document.querySelector('[data-chipsift-ui="folder-pick"]');
    if (!root) return { present: false };
    return {
      present: true,
      title: root.querySelector(".cspTitle")?.textContent || null,
      rows: [...root.querySelectorAll(".cspRow")].map((row) => ({
        name: row.querySelector(".cspName")?.textContent,
        count: row.querySelector(".cspCount")?.textContent,
        active: row.dataset.active === "true",
      })),
      saveLabel: root.querySelector(".cspPrimary")?.textContent || null,
      snipGone: !document.querySelector('[data-chipsift-ui="snip"]'),
    };
  })()
`);
const stillBefore = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);

check(picker.present === true, "Save asks which folder before saving");
check(picker.snipGone === true, "the snip overlay gives way to the question");
check(picker.rows.length === 1 && picker.rows[0].name === "Screenshots", "the default folder is offered", JSON.stringify(picker.rows));
check(picker.rows[0]?.active === true, "and is pre-selected");
check(/save to screenshots/i.test(picker.saveLabel || ""), "the confirm button names the folder", String(picker.saveLabel));
check(stillBefore === before, "nothing is written until the folder is confirmed", `${before} -> ${stillBefore}`);

await page.evaluate(`document.querySelector('[data-chipsift-ui="folder-pick"] .cspPrimary').click(); true`);
// The receipt is the signal that the write has landed; polling beats guessing.
await client.waitFor(page, `Boolean(document.querySelector('[data-chipsift-ui="toast"] [data-toast-action]'))`);
await sleep(150);

const saved = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => {
    const list = d.screenshots || [];
    const shot = list[0];
    return {
      count: list.length,
      mode: shot?.mode,
      label: shot?.label,
      fileName: shot?.fileName,
      folderId: shot?.folderId,
      // The stored PNG's own header carries the dimensions; read them back.
      dims: (() => {
        const url = shot?.dataUrl || "";
        const comma = url.indexOf(",");
        if (comma < 0) return null;
        const bin = atob(url.slice(comma + 1, comma + 40));
        return [(bin.charCodeAt(16) << 24) | (bin.charCodeAt(17) << 16) | (bin.charCodeAt(18) << 8) | bin.charCodeAt(19),
                (bin.charCodeAt(20) << 24) | (bin.charCodeAt(21) << 16) | (bin.charCodeAt(22) << 8) | bin.charCodeAt(23)];
      })(),
      bytes: String(shot?.dataUrl || "").length,
    };
  })
`);

check(saved.count === before + 1, "confirming the folder adds one screenshot", `${before} -> ${saved.count}`);
check(saved.mode === "snip", "recorded as a snip, not a full-page shot", String(saved.mode));
check(saved.folderId === "default", "filed in the folder that was chosen", String(saved.folderId));
check(saved.dims?.[0] === 360 && saved.dims?.[1] === 260, "the stored image is exactly the selection", JSON.stringify(saved.dims));
check(/\.png$/.test(saved.fileName || ""), "with a download filename", String(saved.fileName));
check((await page.evaluate(`!document.querySelector('[data-chipsift-ui="snip"]')`)) === true, "the snip overlay is removed after saving");

/* ------------------------- 4b. the save receipt ------------------------- */

const receipt = await page.evaluate(`
  (() => {
    const toast = document.querySelector('[data-chipsift-ui="toast"]');
    if (!toast) return { present: false };
    return {
      present: true,
      show: toast.dataset.show,
      text: toast.textContent,
      actions: [...toast.querySelectorAll('[data-toast-action]')].map((b) => b.textContent),
      pointer: getComputedStyle(toast).pointerEvents,
      bottom: Math.round(window.innerHeight - toast.getBoundingClientRect().bottom),
    };
  })()
`);
check(receipt.present === true && receipt.show === "true", "a receipt pops up when the save lands");
check(/saved to screenshots/i.test(receipt.text || ""), "it names the folder", String(receipt.text));
check(
  receipt.actions?.length === 2 && /undo/i.test(receipt.actions[0]) && /change/i.test(receipt.actions[1]),
  "with Undo and Change",
  JSON.stringify(receipt.actions),
);
check(receipt.pointer === "auto", "and it is clickable while it is up", String(receipt.pointer));

// Undo takes the just-saved shot away again, leaving no trace.
await page.evaluate(`[...document.querySelectorAll('[data-chipsift-ui="toast"] [data-toast-action]')].find((b) => /undo/i.test(b.textContent)).click(); true`);
await sleep(700);
const afterUndo = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => ({ count: (d.screenshots || []).length }))
`);
const undoToast = await page.evaluate(`
  (() => { const t = document.querySelector('[data-chipsift-ui="toast"]'); return t ? t.textContent : null; })()
`);
check(afterUndo.count === before, "Undo removes the save it belongs to", `${before + 1} -> ${afterUndo.count}`);
check(/removed/i.test(undoToast || ""), "and says so", String(undoToast));

/* -------------------------- 5. cancelling twice ------------------------- */

await tell({ type: "start-snip" });
await sleep(800);
await dragBox({ x: 200, y: 200 }, { x: 500, y: 500 });
const countBeforeCancel = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);
await page.evaluate(`[...document.querySelectorAll('[data-chipsift-ui="snip"] [data-actions] button')].find((b) => /cancel/i.test(b.textContent)).click(); true`);
await sleep(800);
const countAfterCancel = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);
check(countAfterCancel === countBeforeCancel, "Cancel saves nothing", `${countBeforeCancel} -> ${countAfterCancel}`);
check((await page.evaluate(`!document.querySelector('[data-chipsift-ui="snip"]')`)) === true, "and takes the overlay away");

/* ---------------------- 6. a click is not a snip ------------------------ */

await tell({ type: "start-snip" });
await sleep(800);
await dragBox({ x: 300, y: 300 }, { x: 303, y: 302 }, 2);
const tiny = await page.evaluate(`
  (() => {
    const s = document.querySelector('[data-chipsift-ui="snip"]');
    if (!s) return { present: false };
    return {
      present: true,
      selectionHidden: s.querySelector("[data-selection]")?.hidden ?? null,
      actionsHidden: s.querySelector("[data-actions]")?.hidden ?? null,
      hint: s.querySelector("[data-hint]")?.textContent || null,
    };
  })()
`);
check(tiny.present === true, "the overlay stays up after a stray click");
check(tiny.selectionHidden === true, "with no selection");
check(tiny.actionsHidden === true, "and no Save button");
check(/drag a box/i.test(tiny.hint || ""), "the instruction is unchanged", tiny.hint);

/* --------------------------- 7. Enter saves ---------------------------- */

// Fully inside the red top-right quadrant: x 600-800 and y 100-250 are all in the
// top half, so both sampled corners must come back red. Sampling across a
// quadrant boundary would make the colour assertion flaky by design.
await dragBox({ x: 600, y: 100 }, { x: 800, y: 250 });
const countBeforeEnter = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);
await key("Enter", "Enter", 13);

// Enter opens the same folder question; a folder can be made right there.
await client.waitFor(page, `Boolean(document.querySelector('[data-chipsift-ui="folder-pick"]'))`);
await sleep(200);
await page.evaluate(`document.querySelector('[data-chipsift-ui="folder-pick"] .cspActions .cspBtn').click(); true`);
await sleep(200);
await page.evaluate(`
  (() => {
    const input = document.querySelector('[data-chipsift-ui="folder-pick"] .cspNew input');
    input.value = "Snip filing";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()
`);
await page.evaluate(`[...document.querySelectorAll('[data-chipsift-ui="folder-pick"] .cspNew .cspBtn')].find((b) => /create/i.test(b.textContent)).click(); true`);
await sleep(900);

const made = await page.evaluate(`
  (() => {
    const root = document.querySelector('[data-chipsift-ui="folder-pick"]');
    if (!root) return { present: false };
    return {
      present: true,
      rows: [...root.querySelectorAll(".cspRow")].map((row) => ({ name: row.querySelector(".cspName")?.textContent, active: row.dataset.active === "true" })),
      saveLabel: root.querySelector(".cspPrimary")?.textContent || null,
      formHidden: root.querySelector(".cspNew")?.hidden,
    };
  })()
`);
check(made.present === true, "the folder question stays up after making a folder");
check(made.rows?.some((row) => row.name === "Snip filing"), "the new folder appears in the list", JSON.stringify(made.rows));
check(made.rows?.find((row) => row.name === "Snip filing")?.active === true, "and becomes the choice");
check(/snip filing/i.test(made.saveLabel || ""), "the confirm button follows it", String(made.saveLabel));
check(made.formHidden === true, "the name form closes once the folder exists", String(made.formHidden));

await page.evaluate(`document.querySelector('[data-chipsift-ui="folder-pick"] .cspPrimary').click(); true`);
await client.waitFor(page, `Boolean(document.querySelector('[data-chipsift-ui="toast"] [data-toast-action]'))`);

const entered = await popup.evaluate(`
  chrome.storage.local.get(["screenshots", "shotFolders"]).then((d) => {
    const shot = (d.screenshots || [])[0];
    const url = shot?.dataUrl || "";
    const comma = url.indexOf(",");
    const bin = atob(url.slice(comma + 1, comma + 40));
    return {
      count: (d.screenshots || []).length,
      folderId: shot?.folderId,
      dims: [(bin.charCodeAt(16) << 24) | (bin.charCodeAt(17) << 16) | (bin.charCodeAt(18) << 8) | bin.charCodeAt(19),
             (bin.charCodeAt(20) << 24) | (bin.charCodeAt(21) << 16) | (bin.charCodeAt(22) << 8) | bin.charCodeAt(23)],
      newFolderId: (d.shotFolders || []).find((f) => f.name === "Snip filing")?.id || null,
    };
  })
`);
check(entered.count === countBeforeEnter + 1, "Enter saves the selection", `${countBeforeEnter} -> ${entered.count}`);
check(entered.dims?.[0] === 200 && entered.dims?.[1] === 150, "with the dragged size", JSON.stringify(entered.dims));
check(Boolean(entered.newFolderId) && entered.folderId === entered.newFolderId, "into the folder made during the save", `${entered.folderId} vs ${entered.newFolderId}`);
check((await page.evaluate(`!document.querySelector('[data-chipsift-ui="snip"]')`)) === true, "and closes the overlay");

/* ----------------------- 8. Change moves the save ----------------------- */

await page.evaluate(`[...document.querySelectorAll('[data-chipsift-ui="toast"] [data-toast-action]')].find((b) => /change/i.test(b.textContent)).click(); true`);
await sleep(400);
const changepicker = await page.evaluate(`
  (() => {
    const root = document.querySelector('[data-chipsift-ui="folder-pick"]');
    if (!root) return { present: false };
    return {
      present: true,
      title: root.querySelector(".cspTitle")?.textContent || null,
      active: [...root.querySelectorAll(".cspRow")].filter((r) => r.dataset.active === "true").map((r) => r.querySelector(".cspName")?.textContent),
    };
  })()
`);
check(changepicker.present === true, "Change reopens the folder question");
check(changepicker.title === "Move screenshot", "asking where to move it", String(changepicker.title));
check(changepicker.active?.length === 1 && changepicker.active[0] === "Snip filing", "with the current folder already chosen", JSON.stringify(changepicker.active));

await page.evaluate(`[...document.querySelectorAll('[data-chipsift-ui="folder-pick"] .cspRow')].find((r) => r.querySelector(".cspName").textContent === "Screenshots").click(); true`);
await sleep(150);
await page.evaluate(`document.querySelector('[data-chipsift-ui="folder-pick"] .cspPrimary').click(); true`);
await sleep(900);

const moved = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => ({ count: (d.screenshots || []).length, folderId: (d.screenshots || [])[0]?.folderId }))
`);
check(moved.folderId === "default", "Change files the screenshot in the chosen folder", String(moved.folderId));
check(moved.count === entered.count, "without saving a second copy", `${entered.count} -> ${moved.count}`);

const changeToast = await page.evaluate(`
  (() => { const t = document.querySelector('[data-chipsift-ui="toast"]'); return t ? { text: t.textContent, show: t.dataset.show } : null; })()
`);
check(/moved to screenshots/i.test(changeToast?.text || ""), "and says where it went", String(changeToast?.text));

// The crop's contents, not just its size: the top-right quadrant is red. Read
// after the move to prove a move does not touch the image.
const cropped = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => {
    const url = (d.screenshots || [])[0]?.dataUrl || "";
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const px = (x, y) => [...ctx.getImageData(x, y, 1, 1).data].slice(0, 3);
        resolve({ w: img.width, h: img.height, topLeft: px(5, 5), topRight: px(img.width - 6, 5) });
      };
      img.onerror = () => resolve({ error: "decode failed" });
      img.src = url;
    });
  })
`);
const nearColour = (a, b, tol = 30) => Array.isArray(a) && a.every((v, i) => Math.abs(v - b[i]) <= tol);
check(cropped.w === 200 && cropped.h === 150, "the decoded crop has the expected size", JSON.stringify([cropped.w, cropped.h]));
check(nearColour(cropped.topLeft, [208, 32, 32]), "its top-left pixel is the page's red quadrant", JSON.stringify(cropped.topLeft));
check(nearColour(cropped.topRight, [208, 32, 32]), "and so is its top-right", JSON.stringify(cropped.topRight));

/* ------------------------- 9. the receipt leaves ------------------------ */

await sleep(3300);
const later = await page.evaluate(`
  (() => {
    const toast = document.querySelector('[data-chipsift-ui="toast"]');
    return toast ? { show: toast.dataset.show, pointer: getComputedStyle(toast).pointerEvents } : null;
  })()
`);
check(later?.show === "false", "the receipt clears itself after about three seconds", String(later?.show));
check(later?.pointer === "none", "and stops taking clicks once it is gone", String(later?.pointer));

const failures = finish();
await client.close();
server.close();
process.exit(failures === 0 ? 0 : 1);
