/**
 * A highlighted passage that later disappears from the page.
 *
 * This is the case the whole feature rests on. If a publisher rewrites a
 * paragraph, the visitor's highlight must be reported as missing - and kept, not
 * silently deleted - so it comes back if the wording returns.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const { check, finish } = reporter("Missing passage");

const client = await launch();

// A popup first, so the service worker is awake and can act as a stable driver.
const popup = await client.open(`chrome-extension://${readExtensionId()}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);

// A unique path, so a tab left by another run cannot be picked up.
const PROBE = `https://example.com/?missing-check=${Date.now().toString(36)}`;
const page = await client.open(PROBE);
// `readyState` is already "complete" for the initial blank document, so wait for
// the navigation itself before rewriting the body, or the page's own load will
// overwrite it.
await client.waitFor(page, `location.href.includes("missing-check") && document.readyState === "complete"`);
await client.waitFor(page, `Boolean(document.querySelector("h1"))`);

await page.evaluate(`
  document.body.innerHTML = '<h1>Supply chain notes</h1>'
    + '<p id="p1">Advanced packaging capacity is the bottleneck for every vendor this year.</p>';
  true
`);
await sleep(2500);

const tabs = await popup.evaluate(`chrome.tabs.query({}).then(t => t.map(x => ({ id: x.id, url: x.url })))`);
const tab = (tabs || []).find((t) => (t.url || "").includes("missing-check"));
check(Boolean(tab), "the probe tab is addressable", tab?.url);

const toTab = (message) =>
  popup.evaluate(`
    chrome.tabs.sendMessage(${tab.id}, ${JSON.stringify(message)})
      .then(r => r).catch(e => ({ error: String(e) }))
  `);

const selected = await page.evaluate(`
  (() => {
    const p = document.getElementById("p1");
    const node = p.firstChild;
    const at = node.nodeValue.indexOf("Advanced packaging capacity");
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + "Advanced packaging capacity".length);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    return sel.toString();
  })()
`);
check(selected === "Advanced packaging capacity", "the passage is selected", JSON.stringify(selected));

const added = await toTab({ type: "add-highlight", color: "green" });
check(added?.ok === true, "the passage is highlighted", JSON.stringify(added));

const before = await toTab({ type: "get-state" });
check(before?.anchor?.missing === 0, "nothing is missing while the text is there", JSON.stringify(before?.anchor));

// The publisher rewrites the paragraph.
await page.evaluate(`
  document.getElementById("p1").innerText = "This paragraph was rewritten and the original wording is gone.";
  true
`);
await sleep(3000);

const after = await toTab({ type: "get-state" });
check(after?.anchor?.missing === 1, "the vanished passage is reported", JSON.stringify(after?.anchor));
check((after?.highlights || []).length === 1, "its record is kept, not deleted", `stored=${(after?.highlights || []).length}`);
check(
  Array.isArray(after?.anchor?.goneIds) && after.anchor.goneIds.length === 1,
  "the specific record is identified",
  JSON.stringify(after?.anchor?.goneIds),
);

const paintedWhenGone = await page.evaluate(`
  (() => ({ green: CSS.highlights?.get("chipsift-green")?.size ?? 0 }))()
`);
check(paintedWhenGone?.green === 0, "nothing is painted over unrelated text");

// What the popup says about it.
const rendered = await popup.evaluate(`
  (() => {
    pageState = {
      url: ${JSON.stringify(PROBE)},
      title: "Supply chain notes",
      supported: true,
      hasSelection: false,
      highlights: [{ id: "hl_gone", exact: "Advanced packaging capacity", color: "green", createdAt: "2026-12-05T11:10:00.000Z" }],
      notes: [],
      anchor: { missing: 1, total: 1, goneIds: ["hl_gone"] },
    };
    renderPage();
    showTab("page");
    return {
      warnShown: !document.getElementById("missingWarn").hidden,
      warnText: document.getElementById("missingWarn").textContent,
      flagged: document.querySelectorAll('#pageList .item[data-gone="true"]').length,
      label: document.querySelector("#pageList .gone")?.textContent || null,
      quote: document.querySelector("#pageList .quote")?.textContent,
    };
  })()
`);
check(rendered?.warnShown === true, "the popup explains that a passage is missing");
check(/kept/i.test(rendered?.warnText || ""), "it says plainly that the record is kept");
check(rendered?.flagged === 1, "the affected item is marked", `flagged=${rendered?.flagged}`);
check(Boolean(rendered?.label), "with a short label on the item", rendered?.label);
check(rendered?.quote === "Advanced packaging capacity", "the original words are still shown", rendered?.quote);

// The wording comes back: the warning clears and the mark returns.
await page.evaluate(`
  document.getElementById("p1").innerText = "Advanced packaging capacity is the bottleneck for every vendor this year.";
  true
`);
await sleep(3000);

const restored = await toTab({ type: "get-state" });
check(restored?.anchor?.missing === 0, "the warning clears when the text returns", JSON.stringify(restored?.anchor));

const repainted = await page.evaluate(`
  (() => ({ green: CSS.highlights?.get("chipsift-green")?.size ?? 0 }))()
`);
check(repainted?.green === 1, "and the highlight is painted again", JSON.stringify(repainted));

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);
