/**
 * Screenshots in the Saved panel - the promise that a clipped page survives its
 * article being deleted.
 *
 * A screenshot is taken through the extension, then the site's own Saved panel
 * must list it inside its Screenshots view, render it, open it in the viewer,
 * and offer a download with a sensible filename. The panel must also behave in
 * a browser without the extension.
 *
 * The library lives in the panel rather than on a page, so this drives the tab
 * a visitor would press.
 */
import { launch, readExtensionId, reporter, sleep, SITE } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Saved panel");

const client = await launch();

/* clip a page through the extension -------------------------------------- */
const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);

const article = await client.open("https://example.com/");
await client.waitFor(article, `Boolean(document.querySelector("h1"))`);

const clipped = await popup.evaluate(`
  (async () => {
    const dataUrl = await chrome.tabs.captureVisibleTab(undefined, { format: "png" });
    if (!dataUrl) return { error: "capture came back empty" };
    const saved = await chrome.runtime.sendMessage({
      type: "save-screenshot", dataUrl,
      url: "https://example.com/an-article-that-was-deleted",
      title: "An article that was deleted", mode: "visible",
    });
    return { ok: saved.ok, fileName: saved.screenshot?.fileName };
  })().catch(e => ({ error: String(e) }))
`);
check(clipped?.ok === true, "the extension clips the page", JSON.stringify(clipped).slice(0, 90));

/* the site's Saved panel must show it ----------------------------------- */
// A first visit now opens the Get started page. This harness starts with an
// empty profile, so it lands there - assert that, then click through the way a
// visitor would, which is also what records the visit.
const site = await client.open(`${SITE}/`);
// A fresh target starts on about:blank and navigates a moment later; setting
// the viewport before that can cancel the navigation outright, leaving the tab
// blank. Wait for a real URL first.
await client.waitFor(site, `location.href.startsWith("http")`, 80);
await site.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 940, deviceScaleFactor: 1, mobile: false });
await client.waitFor(site, `location.pathname === "/welcome"`, 80);
check(await site.evaluate(`location.pathname === "/welcome"`), "a first visit opens the Get started page");

await site.evaluate(`
  (() => {
    const start = [...document.querySelectorAll("button")].find((b) => /Get started/.test(b.textContent));
    if (start) start.click();
    return Boolean(start);
  })()
`);
await client.waitFor(site, `location.pathname === "/"`, 80);
check(
  (await site.evaluate(`location.pathname`)) === "/",
  "and Get started leads to the news",
  await site.evaluate(`location.pathname`),
);
await client.waitFor(site, `Boolean(document.querySelector('button[aria-label^="Saved stories"]'))`);

const opened = await site.evaluate(`
  (() => {
    const button = document.querySelector('button[aria-label^="Saved stories"]');
    if (!button) return "no button";
    button.click();
    return "clicked";
  })()
`);
check(opened === "clicked", "the Saved panel opens", opened);

const toShots = `
  (() => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((t) => /Screenshots/.test(t.textContent));
    if (!tab) return "no tab";
    tab.click();
    return "clicked";
  })()
`;
const tabClicked = await site.evaluate(toShots);
check(tabClicked === "clicked", "it has a Screenshots view", tabClicked);

// The extension imports on mount and on focus; poll the rendered folder count
// rather than trusting a single attempt.
let folder = null;
for (let i = 0; i < 16; i++) {
  await sleep(1000);
  folder = await site.evaluate(`
    (() => {
      const panel = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
      if (!panel) return { error: "no panel" };
      const tile = [...panel.querySelectorAll("button")].find((b) => /^Screenshots/.test(b.textContent.trim()) && /item/.test(b.textContent));
      return {
        tile: tile?.textContent.trim() || "",
        hasNewFolder: Boolean([...panel.querySelectorAll("button")].find((b) => /New folder/.test(b.textContent))),
      };
    })()
  `);
  if (/1 item/.test(folder?.tile || "")) break;
  // Nudge the panel the same way returning to the tab would.
  await site.evaluate(`window.dispatchEvent(new Event("focus"))`);
}

check(/Screenshots/.test(folder?.tile || ""), "the default folder is listed", JSON.stringify(folder));
check(/1 item/.test(folder?.tile || ""), "the clipped screenshot is inside it", folder?.tile);
check(folder?.hasNewFolder === true, "and the panel can make folders");

/* open the folder, then the screenshot ----------------------------------- */
await site.evaluate(`
  (() => {
    const panel = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
    [...panel.querySelectorAll("button")].find((b) => /^Screenshots/.test(b.textContent.trim()) && /item/.test(b.textContent)).click();
  })()
`);
await sleep(800);

const tile = await site.evaluate(`
  (() => {
    const panel = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
    const image = [...panel.querySelectorAll("img")].find((img) => img.getAttribute("alt") === "An article that was deleted");
    return image ? { loaded: image.naturalWidth > 0, src: image.getAttribute("src")?.slice(0, 24) } : null;
  })()
`);
check(Boolean(tile), "the screenshot is shown as a picture", JSON.stringify(tile));
check(tile?.loaded === true, "the image renders", String(tile?.loaded));
check(/^blob:https?:\/\//.test(tile?.src || ""), "from the copy stored in this browser, not the page", tile?.src);

await site.evaluate(`
  (() => {
    const panel = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
    [...panel.querySelectorAll("button")].find((b) => /An article that was deleted/.test(b.textContent)).click();
  })()
`);
await sleep(900);
check(
  await site.evaluate(`Boolean(document.querySelector('[role="dialog"][aria-label="Screenshot viewer"]'))`),
  "tapping it opens the viewer",
);

/* download from the viewer ---------------------------------------------- */
await site.evaluate(`
  (() => {
    window.__download = null;
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        window.__download = { name: this.download };
        return;
      }
      return original.call(this);
    };
    [...document.querySelectorAll('[role="dialog"][aria-label="Screenshot viewer"] button')]
      .find((b) => /Download/.test(b.textContent)).click();
  })()
`);
await sleep(400);
const download = await site.evaluate(`window.__download`);
check(/^chipsift-/.test(download?.name || ""), "Download keeps the clipped filename", String(download?.name));

/* the editor offers crop, ink, shapes and lines ------------------------- */
await site.evaluate(`
  [...document.querySelectorAll('[role="dialog"][aria-label="Screenshot viewer"] button')]
    .find((b) => /^Edit$/.test(b.textContent.trim())).click()
`);
await client.waitFor(site, `Boolean(document.querySelector('[role="toolbar"][aria-label="Editing tools"]'))`, 40);
const tools = await site.evaluate(`
  [...document.querySelectorAll('[role="toolbar"][aria-label="Editing tools"] button')].map((b) => b.textContent.trim())
`);
check(
  ["Crop", "Pen", "Highlight", "Shape", "Line"].every((name) => tools.includes(name)),
  "the editor has crop, ink, shapes and a line tool",
  JSON.stringify(tools),
);
check(
  await site.evaluate(`Boolean(document.querySelector('canvas[aria-label="Draw on the screenshot"]'))`),
  "and a canvas to draw on",
);

const pickTool = (name) =>
  site.evaluate(`
    (() => {
      const b = [...document.querySelectorAll('[role="toolbar"][aria-label="Editing tools"] button')]
        .find((x) => x.textContent.trim() === ${JSON.stringify(name)});
      if (!b) return false;
      b.click();
      return true;
    })()
  `);

check(await pickTool("Shape"), "the shape tool can be picked");
await sleep(250);
const shapeChoices = await site.evaluate(`
  (() => {
    const row = document.querySelector('[aria-label="Shape"]');
    return { count: row ? row.querySelectorAll("button").length : 0, labels: row ? [...row.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")) : [] };
  })()
`);
check(shapeChoices.count === 9, "it offers the nine basic shapes", JSON.stringify(shapeChoices.labels));
check(shapeChoices.labels.includes("Star"), "including a star", JSON.stringify(shapeChoices.labels));

await site.evaluate(`document.querySelector('[aria-label="Shape"] button[aria-label="Star"]')?.click(); true`);
await sleep(200);
const starPicked = await site.evaluate(`document.querySelector('[aria-label="Shape"] button[aria-label="Star"]')?.getAttribute("aria-pressed")`);
check(starPicked === "true", "and the star can be chosen", String(starPicked));

const canvasBox = await site.evaluate(`
  (() => {
    const r = document.querySelector('canvas[aria-label="Draw on the screenshot"]').getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  })()
`);

async function siteDrag(from, to) {
  await site.call("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 10; i += 1) {
    await site.call("Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: from.x + ((to.x - from.x) * i) / 10,
      y: from.y + ((to.y - from.y) * i) / 10,
      button: "left",
      buttons: 1,
    });
  }
  await site.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(250);
}

await siteDrag(
  { x: canvasBox.x + canvasBox.w * 0.12, y: canvasBox.y + canvasBox.h * 0.15 },
  { x: canvasBox.x + canvasBox.w * 0.42, y: canvasBox.y + canvasBox.h * 0.5 },
);
const afterStar = await site.evaluate(`
  (() => {
    const undo = [...document.querySelectorAll("button")].find((b) => /Undo mark/.test(b.textContent));
    return undo ? !undo.disabled : false;
  })()
`);
check(afterStar === true, "dragging a star adds a mark that can be undone");

check(await pickTool("Line"), "the line tool can be picked");
await sleep(250);
const endChoices = await site.evaluate(`
  (() => {
    const group = document.querySelector('[aria-label="Line ends"]');
    return group ? [...group.querySelectorAll("button")].map((b) => b.getAttribute("aria-label")) : [];
  })()
`);
check(
  ["Start: Plain", "Start: Arrow", "Start: Dot", "End: Plain", "End: Arrow", "End: Dot"].every((label) => endChoices.includes(label)),
  "either end can be plain, an arrow or a dot",
  JSON.stringify(endChoices),
);

await site.evaluate(`
  (() => {
    document.querySelector('[aria-label="Line ends"] button[aria-label="Start: Arrow"]')?.click();
    document.querySelector('[aria-label="Line ends"] button[aria-label="End: Dot"]')?.click();
    return true;
  })()
`);
await sleep(200);
const endsPicked = await site.evaluate(`
  (() => {
    const q = (label) => document.querySelector('[aria-label="Line ends"] button[aria-label="' + label + '"]')?.getAttribute("aria-pressed");
    return { start: q("Start: Arrow"), end: q("End: Dot") };
  })()
`);
check(endsPicked.start === "true" && endsPicked.end === "true", "and both choices are held", JSON.stringify(endsPicked));

await siteDrag(
  { x: canvasBox.x + canvasBox.w * 0.55, y: canvasBox.y + canvasBox.h * 0.2 },
  { x: canvasBox.x + canvasBox.w * 0.85, y: canvasBox.y + canvasBox.h * 0.4 },
);

// Save and then read the stored image back. The ink is lime (#bef264), a colour
// that cannot occur in a white page screenshot, so finding it proves the star
// and the line were baked into the file rather than only drawn on screen.
await site.evaluate(`
  [...document.querySelectorAll("button")].find((b) => /Save changes/.test(b.textContent)).click()
`);
let savedPixels = null;
for (let i = 0; i < 20; i += 1) {
  await sleep(700);
  savedPixels = await site.evaluate(`
    (async () => {
      const open = () => new Promise((res, rej) => {
        const request = indexedDB.open("chipsift-library");
        request.onsuccess = () => res(request.result);
        request.onerror = () => rej(request.error);
      });
      const db = await open();
      const shots = await new Promise((res, rej) => {
        const request = db.transaction("shots").objectStore("shots").getAll();
        request.onsuccess = () => res(request.result);
        request.onerror = () => rej(request.error);
      });
      db.close();
      if (!shots.length) return { ready: false, shots: 0 };
      const shot = shots[0];
      const url = URL.createObjectURL(shot.image);
      const image = new Image();
      const loaded = await new Promise((ok, bad) => {
        image.onload = () => ok(true);
        image.onerror = () => ok(false);
        image.src = url;
      });
      if (!loaded) return { ready: false, decode: false };
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0);
      const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let lime = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] > 150 && data[i + 1] > 200 && data[i + 2] < 160) lime += 1;
      }
      URL.revokeObjectURL(url);
      return { ready: true, lime, width: canvas.width, height: canvas.height, shots: shots.length };
    })().catch((e) => ({ ready: false, error: String(e) }))
  `);
  if (savedPixels?.ready && savedPixels.lime > 100) break;
}

check(savedPixels?.shots === 1, "saving replaces the shot instead of adding another", JSON.stringify(savedPixels));
check(savedPixels?.width > 0 && savedPixels?.height > 0, "the saved file still decodes", JSON.stringify(savedPixels));
check(
  (savedPixels?.lime || 0) > 100,
  "the shapes and line are baked into the saved image",
  JSON.stringify(savedPixels),
);

await site.evaluate(`window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`);
await sleep(300);
await site.evaluate(`
  [...document.querySelectorAll('[role="dialog"][aria-label="Screenshot viewer"] button')]
    .find((b) => b.getAttribute("aria-label") === "Close viewer").click()
`);
await sleep(300);

/* without the extension, the panel still works -------------------------- */
const bareContext = (await client.send("Target.createBrowserContext")).browserContextId;
const bareTarget = await client.send("Target.createTarget", { url: `${SITE}/welcome`, browserContextId: bareContext });
const bare = await client.attach(bareTarget.targetId);
// This context is brand new, so the tour is up; a visitor leaves it first.
await client.waitFor(bare, `Boolean(document.querySelector("h1"))`, 60);
await bare.evaluate(`
  (() => {
    const start = [...document.querySelectorAll("button")].find((b) => /Get started/.test(b.textContent));
    if (start) start.click();
    return Boolean(start);
  })()
`);
await client.waitFor(bare, `Boolean(document.querySelector('button[aria-label^="Saved stories"]'))`);

const bareOpened = await bare.evaluate(`
  (() => {
    const button = document.querySelector('button[aria-label^="Saved stories"]');
    if (!button) return { error: "no button" };
    button.click();
    return { opened: true, extensionId: globalThis.chrome?.runtime?.id || null };
  })()
`);
await sleep(1200);
await bare.evaluate(`
  (() => {
    const tab = [...document.querySelectorAll('[role="tab"]')].find((t) => /Screenshots/.test(t.textContent));
    tab?.click();
  })()
`);
await sleep(1200);

const barePanel = await bare.evaluate(`
  (() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
    if (!dialog) return { error: "no panel" };
    return {
      hasLibrary: Boolean([...dialog.querySelectorAll("button")].find((b) => /New folder/.test(b.textContent))),
      mentionsError: /error|failed/i.test(dialog.innerText),
    };
  })()
`);

check(bareOpened?.opened === true, "the panel opens in a browser without the extension");
check(!bareOpened?.extensionId, "that browser really has no extension", String(bareOpened?.extensionId));
check(barePanel?.hasLibrary === true, "the library is still usable there", JSON.stringify(barePanel));
check(barePanel?.mentionsError === false, "and nothing looks broken", barePanel?.error || "");

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
