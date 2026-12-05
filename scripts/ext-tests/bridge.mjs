/**
 * The site-to-extension bridge.
 *
 * The Saved panel lists screenshots the extension took. A web page cannot read
 * another extension's storage, so the extension exposes a narrow read-only door
 * through `externally_connectable`. This suite checks that the door opens for
 * ChipSift's own origin and stays shut everywhere else.
 */
import { launch, readExtensionId, reporter, sleep, SITE } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Bridge");

const client = await launch();

/* the door must open for the site's own origin ---------------------------- */
const site = await client.open(`${SITE}/`);
await client.waitFor(site, `Boolean(document.querySelector("h1, main, header"))`);

// Seed a clip through the popup, which is the only context allowed to capture
// the visible tab.
const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(1200);

const runtimeReady = await popup.evaluate(`Boolean(globalThis.chrome?.runtime?.id)`);
check(runtimeReady === true, "the popup runs with extension privileges");

const seeded = await popup.evaluate(`
  (async () => {
    const dataUrl = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    return chrome.runtime.sendMessage({
      type: "save-screenshot", dataUrl,
      url: "https://example.com/a-page-that-was-deleted",
      title: "A page that was deleted", mode: "visible",
    });
  })().catch(e => ({ error: String(e) }))
`);
check(seeded?.ok === true, "a clip can be seeded through the extension");

const manifest = await popup.evaluate(`chrome.runtime.getManifest().externally_connectable`);
check(
  JSON.stringify(manifest?.matches || []).includes("chipsift.pages.dev"),
  "the manifest names ChipSift as an allowed caller",
  JSON.stringify(manifest),
);

const answer = await site.evaluate(`
  new Promise((resolve) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return resolve({ noApi: true });
    }
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    setTimeout(() => finish({ timedOut: true }), 5000);
    try {
      chrome.runtime.sendMessage(${JSON.stringify(ID)}, { type: "list-screenshots" }, (response) => {
        finish({ response: response || null, lastError: chrome.runtime.lastError?.message || null });
      });
    } catch (error) {
      finish({ threw: String(error) });
    }
  })
`);

check(!answer?.noApi, "the site page has chrome.runtime");
check(!answer?.timedOut, "the extension answers", JSON.stringify(answer).slice(0, 90));
check(answer?.response?.ok === true, "with a successful response");

const shots = answer?.response?.screenshots || [];
check(shots.length === 1, "the screenshot list comes back", `count=${shots.length}`);
check(shots[0]?.title === "A page that was deleted", "it carries the page title");
check(String(shots[0]?.dataUrl || "").startsWith("data:image/"), "it carries the image, so the panel can show and download it");

/* and stay shut for anyone else ------------------------------------------ */
const foreign = await client.open("https://example.com/");
await client.waitFor(foreign);

const refused = await foreign.evaluate(`
  new Promise((resolve) => {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
      return resolve({ noApi: true });
    }
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    setTimeout(() => finish({ timedOut: true }), 4000);
    try {
      chrome.runtime.sendMessage(${JSON.stringify(ID)}, { type: "list-screenshots" }, (response) => {
        finish({ response: response || null, lastError: chrome.runtime.lastError?.message || null });
      });
    } catch (error) {
      finish({ threw: String(error) });
    }
  })
`);

const blocked = Boolean(refused?.noApi || refused?.timedOut || refused?.lastError || refused?.threw);
check(blocked, "another site cannot read the visitor's clips", JSON.stringify(refused).slice(0, 110));

/* a deleted clip should disappear from the list -------------------------- */
const removed = await popup.evaluate(`
  chrome.storage.local.get("screenshots")
    .then(d => chrome.runtime.sendMessage({ type: "delete-screenshot", id: d.screenshots[0].id }))
    .then(() => true).catch(() => false)
`);
void removed;

const afterDelete = await site.evaluate(`
  new Promise((resolve) => {
    chrome.runtime.sendMessage(${JSON.stringify(ID)}, { type: "list-screenshots" }, (response) => {
      resolve((response?.screenshots || []).length);
    });
  })
`);
check(afterDelete === 0, "a deleted clip leaves the site's list", `count=${afterDelete}`);

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
