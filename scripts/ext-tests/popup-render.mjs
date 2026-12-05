/**
 * What the popup shows for a page.
 *
 * The popup is a classic script, so its top-level bindings live in the popup's
 * own global scope and can be driven directly with records shaped exactly like
 * the ones the content script hands over. That makes it possible to check the
 * rendering (including escaping) without depending on the window chrome that
 * headless cannot simulate.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const { check, finish } = reporter("Popup rendering");

const client = await launch();
const popup = await client.open(`chrome-extension://${readExtensionId()}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(1500);

/* the pieces the renderer needs must exist ------------------------------- */
const bindings = await popup.evaluate(`({ renderPage: typeof renderPage, showTab: typeof showTab })`);
check(bindings?.renderPage === "function", "the popup exposes its renderer");
check(bindings?.showTab === "function", "and its tab switcher");

/* a page with highlights and a note ------------------------------------- */
const rendered = await popup.evaluate(`
  (() => {
    pageState = {
      url: "https://chipsift.pages.dev/",
      title: "TSMC breaks ground on fifth Arizona chipmaking plant",
      supported: true,
      hasSelection: false,
      highlights: [
        { id: "hl_1", exact: "TSMC breaks ground on fifth Arizona chipmaking plant", color: "yellow", createdAt: "2026-12-05T11:00:00.000Z" },
        { id: "hl_2", exact: "advanced packaging capacity", color: "blue", createdAt: "2026-12-05T11:02:00.000Z" },
      ],
      notes: [
        { id: "nt_1", exact: "TSMC breaks ground on fifth Arizona chipmaking plant", text: "Worth a follow-up comparing the fabs.", createdAt: "2026-12-05T11:01:00.000Z" },
      ],
      anchor: { missing: 0, total: 2, goneIds: [] },
    };
    renderPage();
    showTab("page");
    return {
      title: document.getElementById("pageTitle").textContent,
      count: document.getElementById("pageCount").textContent,
      warnHidden: document.getElementById("missingWarn").hidden,
      items: [...document.querySelectorAll("#pageList .item")].map((li) => ({
        kind: li.querySelector(".kind")?.textContent,
        note: li.querySelector(".noteText")?.textContent || null,
        quote: li.querySelector(".quote")?.textContent || null,
        removable: Boolean(li.querySelector("[data-remove]")),
      })),
      oldestFirst:
        [...document.querySelectorAll("#pageList .item")][0]?.querySelector(".kind")?.textContent === "yellow",
    };
  })()
`);

check(rendered?.title?.startsWith("TSMC breaks ground"), "the page title is shown", rendered?.title);
check(rendered?.count === "3", "the count covers highlights and notes", rendered?.count);
check(rendered?.warnHidden === true, "no warning when everything is present");
check((rendered?.items || []).length === 3, "every record is listed", `items=${rendered?.items?.length}`);
check(rendered?.items?.some((item) => item.kind === "Note"), "notes are labelled as notes");
check(
  rendered?.items?.some((item) => item.note === "Worth a follow-up comparing the fabs."),
  "a note's own text is shown",
);
check(
  rendered?.items?.find((item) => item.kind === "Note")?.quote === "TSMC breaks ground on fifth Arizona chipmaking plant",
  "a note keeps the passage it was written on",
);
check(rendered?.items?.every((item) => item.removable), "every record can be removed");
check(rendered?.oldestFirst === true, "records are ordered oldest first");

/* long quotes are trimmed ----------------------------------------------- */
const long = await popup.evaluate(`
  (() => {
    pageState = {
      url: "https://example.com/", title: "Long", supported: true, hasSelection: false, notes: [],
      highlights: [{ id: "hl_long", exact: "x".repeat(400), color: "pink", createdAt: "2026-12-05T11:00:00.000Z" }],
      anchor: { missing: 0, total: 1, goneIds: [] },
    };
    renderPage();
    return document.querySelector("#pageList .quote").textContent.length;
  })()
`);
check(long === 160, "a very long quote is trimmed to 160 characters", `length=${long}`);

/* stored text is treated as text, not markup ---------------------------- */
const escaping = await popup.evaluate(`
  (() => {
    pageState = {
      url: "https://example.com/", title: "Escaping", supported: true, hasSelection: false, highlights: [],
      notes: [{
        id: "nt_x",
        exact: "<b>bold claim</b>",
        text: '<img src=x onerror="window.pwned=1">',
        createdAt: "2026-12-05T11:04:00.000Z",
      }],
      anchor: { missing: 0, total: 0, goneIds: [] },
    };
    renderPage();
    return {
      pwned: Boolean(window.pwned),
      injected: document.querySelectorAll("#pageList img").length,
      shown: document.querySelector("#pageList .noteText")?.textContent,
    };
  })()
`);
check(!escaping?.pwned, "a note cannot execute code");
check(escaping?.injected === 0, "a note cannot inject elements");
check(escaping?.shown === '<img src=x onerror="window.pwned=1">', "and is shown as written", escaping?.shown);

/* no page, and an empty page, both explain themselves -------------------- */
const empty = await popup.evaluate(`
  (() => {
    pageState = { url: "https://example.com/", title: "Nothing here", supported: true, hasSelection: false, highlights: [], notes: [], anchor: { missing: 0, total: 0, goneIds: [] } };
    renderPage();
    return { text: document.querySelector("#pageList").innerText.trim(), count: document.getElementById("pageCount").textContent };
  })()
`);
check(/Nothing saved on this page yet/.test(empty?.text || ""), "an empty page says so", empty?.text);
check(empty?.count === "0", "and shows a zero count");

const noPage = await popup.evaluate(`
  (() => {
    pageState = null;
    renderPage();
    return {
      title: document.getElementById("pageTitle").textContent,
      text: document.querySelector("#pageList").innerText.trim(),
      warnHidden: document.getElementById("missingWarn").hidden,
    };
  })()
`);
check(noPage?.title === "No page to read", "with no page it says there is nothing to read", noPage?.title);
check(/Open a website/.test(noPage?.text || ""), "and explains what to do", noPage?.text);
check(noPage?.warnHidden === true, "without a stale warning");

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
