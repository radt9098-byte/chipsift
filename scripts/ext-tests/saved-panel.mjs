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
const site = await client.open(`${SITE}/`);
await site.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 940, deviceScaleFactor: 1, mobile: false });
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
    return image ? { loaded: image.naturalWidth > 0, src: image.getAttribute("src")?.slice(0, 12) } : null;
  })()
`);
check(Boolean(tile), "the screenshot is shown as a picture", JSON.stringify(tile));
check(tile?.loaded === true, "the image renders", String(tile?.loaded));
check(tile?.src === "blob:http://", "from the copy stored in this browser, not the page", tile?.src);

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

/* the editor offers crop and ink ---------------------------------------- */
await site.evaluate(`
  [...document.querySelectorAll('[role="dialog"][aria-label="Screenshot viewer"] button')]
    .find((b) => /^Edit$/.test(b.textContent.trim())).click()
`);
await client.waitFor(site, `Boolean(document.querySelector('[role="toolbar"][aria-label="Editing tools"]'))`, 40);
const tools = await site.evaluate(`
  [...document.querySelectorAll('[role="toolbar"][aria-label="Editing tools"] button')].map((b) => b.textContent.trim())
`);
check(
  ["Crop", "Pen", "Highlight", "Box", "Arrow"].every((name) => tools.includes(name)),
  "the editor has crop, pen, highlight, box and arrow",
  JSON.stringify(tools),
);
check(
  await site.evaluate(`Boolean(document.querySelector('canvas[aria-label="Draw on the screenshot"]'))`),
  "and a canvas to draw on",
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
const bareTarget = await client.send("Target.createTarget", { url: `${SITE}/`, browserContextId: bareContext });
const bare = await client.attach(bareTarget.targetId);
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
