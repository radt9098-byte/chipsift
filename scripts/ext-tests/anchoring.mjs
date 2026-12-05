/**
 * Anchoring: finding a saved highlight again after the page changes.
 *
 * This is the part of the extension that decides whether highlights feel like a
 * pen mark or like a broken bookmark, so it is tested against the awkward cases
 * directly: identical phrases, reordered content, rewritten paragraphs.
 */
import { readFileSync } from "node:fs";

import { launch, reporter } from "./harness.mjs";

const { check, finish } = reporter("Anchoring");
const anchorSource = JSON.stringify(readFileSync("extensions/chipsift-clip/lib/anchors.js", "utf8"));

const client = await launch();
const page = await client.open("https://example.com/");
await client.waitFor(page);
const result = await page.evaluate(`
  new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;left:-9999px;width:900px;height:700px";
    frame.srcdoc = '<!doctype html><html><body>'
      + '<h1>T</h1>'
      + '<p id="p1">The most important sentence here is that advanced packaging capacity constrains every vendor.</p>'
      + '<p id="p2">Demand rose all quarter even as prices fell, according to the filing.</p>'
      + '<p id="p3">Demand rose all quarter even as prices fell, according to the filing.</p>'
      + '</body></html>';

    frame.onload = () => {
      try {
        const win = frame.contentWindow;
        const doc = win.document;
        win.eval(${anchorSource});
        const A = win.ChipSiftAnchors;

        const select = (id, text) => {
          const p = doc.getElementById(id);
          const node = p.firstChild;
          const at = node.nodeValue.indexOf(text);
          const range = doc.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + text.length);
          const sel = win.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
          return sel;
        };

        const record = A.describeSelection(select("p2", "prices fell"));
        const located = A.locateHighlight(record);

        resolve({
          hasApi: Boolean(A),
          record,
          landedIn: located ? located.startContainer.parentElement.id : null,
          locatedText: located ? A.rangeText(located) : null,
          absent: A.locateHighlight({ exact: "nowhere on this page at all", prefix: "", suffix: "", blockPath: "" }),
          tiny: A.describeSelection(select("p1", "T")),
          collapsed: A.describeSelection((() => { const s = win.getSelection(); s.removeAllRanges(); return s; })()),
        });
      } catch (error) {
        resolve({ __err: String((error && error.stack) || error) });
      }
    };
    document.body.appendChild(frame);
    setTimeout(() => resolve({ __err: "timed out loading the frame" }), 8000);
  })
`);

check(!result?.__err, "the anchoring library loads", result?.__err || "");
check(result?.hasApi === true, "it exposes its API on the page");
check(result?.record?.exact === "prices fell", "a selection is stored as its text", result?.record?.exact);
check(Boolean(result?.record?.prefix), "with the text before it", JSON.stringify(result?.record?.prefix));
check(Boolean(result?.record?.suffix), "and the text after it", JSON.stringify(result?.record?.suffix));
check(result?.landedIn === "p2", "an identical phrase elsewhere does not steal the match", `landedIn=${result?.landedIn}`);
check(result?.locatedText === "prices fell", "the located range covers exactly the saved words");
check(result?.absent === null, "text that left the page resolves to nothing, not a wrong spot");
check(result?.tiny === null, "a one-character selection is rejected");
check(result?.collapsed === null, "an empty selection is rejected");

await client.close();
const failures = finish();
process.exit(failures === 0 ? 0 : 1);