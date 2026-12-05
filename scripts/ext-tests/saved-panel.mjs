/**
 * Screenshots in the Saved panel - the promise that a clipped page survives its
 * article being deleted.
 *
 * A screenshot is taken through the extension, then the site's own Saved panel
 * must list it, render it, and offer a download with a sensible filename. The
 * panel must also behave in a browser without the extension.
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

// The service worker may still be starting; the panel asks on open and again on
// focus, so poll the rendered result rather than trusting one attempt.
let panel = null;
for (let i = 0; i < 16; i++) {
  await sleep(1000);
  panel = await site.evaluate(`
    (() => {
      const dialog = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
      if (!dialog) return { error: "no panel" };
      const heading = [...dialog.querySelectorAll("h3")].find((h) => /Screenshots/i.test(h.textContent));
      const links = heading
        ? [...dialog.querySelectorAll("section a[download]")].map((a) => ({
            href: String(a.getAttribute("href") || "").slice(0, 24),
            download: a.getAttribute("download"),
            alt: a.querySelector("img")?.getAttribute("alt"),
            width: a.querySelector("img")?.naturalWidth || 0,
          }))
        : [];
      return {
        hasSection: Boolean(heading),
        links,
        explains: /survives even if the article goes away|kept on this device/i.test(dialog.innerText),
      };
    })()
  `);
  if (panel?.links?.length > 0) break;
  // Nudge the panel the same way returning to the tab would.
  await site.evaluate(`window.dispatchEvent(new Event("focus"))`);
}

check(panel?.hasSection === true, "it has a Screenshots section");
check((panel?.links || []).length === 1, "the clipped screenshot is listed", `count=${panel?.links?.length}`);
check(panel?.links?.[0]?.href?.startsWith("data:image/"), "the tile points at the image itself", panel?.links?.[0]?.href);
check((panel?.links?.[0]?.width || 0) > 0, "the image renders", `naturalWidth=${panel?.links?.[0]?.width}`);
check(
  /^chipsift-\d{4}-\d{2}-\d{2}-\d{6}-/.test(panel?.links?.[0]?.download || ""),
  "it downloads with a dated filename",
  panel?.links?.[0]?.download,
);
check(panel?.links?.[0]?.alt === "An article that was deleted", "it is labelled with the article title", panel?.links?.[0]?.alt);
check(panel?.explains === true, "the panel explains why a screenshot outlives its article");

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
await sleep(1500);

const barePanel = await bare.evaluate(`
  (() => {
    const dialog = document.querySelector('[role="dialog"][aria-label="Saved stories"]');
    if (!dialog) return { error: "no panel" };
    return {
      hasSection: Boolean([...dialog.querySelectorAll("h3")].find((h) => /Screenshots/i.test(h.textContent))),
      mentionsError: /error|failed/i.test(dialog.innerText),
    };
  })()
`);

check(bareOpened?.opened === true, "the panel opens in a browser without the extension");
check(!bareOpened?.extensionId, "that browser really has no extension", String(bareOpened?.extensionId));
check(barePanel?.hasSection === false, "no screenshot section appears");
check(barePanel?.mentionsError === false, "and nothing looks broken", barePanel?.error || "");

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
