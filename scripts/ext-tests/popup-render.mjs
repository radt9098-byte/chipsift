/**
 * What the popup shows, and what its controls do.
 *
 * The popup is a classic script, so its top-level functions and `let` bindings
 * live in the popup's own global lexical scope. They can be driven directly with
 * records shaped exactly like the ones the content script hands over, which is
 * how rendering - including the escaping - is checked without depending on the
 * window chrome headless cannot simulate.
 *
 * The popup offers two actions and nothing else: screenshot, and mark up. Text
 * highlighting moved into the on-page toolbar, so a test that looked for a
 * palette here would be testing the version that was thrown away.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Popup rendering");

const client = await launch();
const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(1200);

const evaluate = (expression) => popup.evaluate(expression);

/* ---------------------------- 1. what it offers ---------------------------- */

const shell = await evaluate(`
  (() => ({
    cards: [...document.querySelectorAll(".card")].map((c) => c.id),
    snipTitle: document.querySelector("#snipButton .cardTitle")?.textContent || null,
    markTitle: document.querySelector("#markupButton .cardTitle")?.textContent || null,
    tabs: [...document.querySelectorAll("[data-tab]")].map((b) => b.dataset.tab),
    panels: [...document.querySelectorAll("[data-panel]")].map((p) => p.dataset.panel),
    visiblePanels: [...document.querySelectorAll("[data-panel]")].filter((p) => !p.hidden).map((p) => p.dataset.panel),
    selectedTabs: [...document.querySelectorAll("[data-tab][aria-selected='true']")].map((b) => b.dataset.tab),
    status: document.getElementById("clipStatus")?.textContent ?? null,
    hint: document.getElementById("toolbarHint")?.textContent ?? null,
    settingsHidden: document.getElementById("toolbarSettingsPanel")?.hidden ?? null,
    // There must be no leftover highlight-only controls: that flow is gone.
    strayColourButtons: document.querySelectorAll("[data-panel='clip'] [data-colour]").length,
    strayPaletteCopy: /highlight the selection/i.test(document.body.textContent || ""),
  }))()
`);

check(
  shell.cards.join(",") === "snipButton,markupButton",
  "the Clip tab offers exactly two cards",
  shell.cards.join(","),
);
check(shell.snipTitle === "Screenshot", "one is a screenshot", String(shell.snipTitle));
check(shell.markTitle === "Mark up this page", "the other puts the toolbar on the page", String(shell.markTitle));
check(shell.tabs.join(",") === "clip,page,shots", "there are Clip, This page and Saved tabs", shell.tabs.join(","));
check(shell.panels.join(",") === "clip,page,shots", "each tab has a panel", shell.panels.join(","));
check(shell.visiblePanels.join(",") === "clip", "only Clip is open at first", shell.visiblePanels.join(","));
check(shell.selectedTabs.join(",") === "clip", "and its tab is the selected one", shell.selectedTabs.join(","));
check(shell.status === "", "the status line starts quiet", JSON.stringify(shell.status));
check(
  /bottom/i.test(shell.hint || ""),
  "the hint says where the bar will appear",
  shell.hint,
);
check(shell.settingsHidden === true, "toolbar settings are folded away until asked for", String(shell.settingsHidden));
check(shell.strayColourButtons === 6, "highlight colours live in the toolbar settings, not a palette", String(shell.strayColourButtons));
check(shell.strayPaletteCopy === false, "and no copy still describes the old select-then-highlight flow");

/* --------------------------- 2. its functions exist ----------------------- */

const bindings = await evaluate(`
  ({
    renderPage: typeof renderPage,
    renderScreenshots: typeof renderScreenshots,
    showTab: typeof showTab,
    paintEdge: typeof paintEdge,
    sendToPage: typeof sendToPage,
    escapeHtml: typeof escapeHtml,
    stampLabel: typeof stampLabel,
    say: typeof say,
  })
`);
for (const [name, kind] of Object.entries(bindings)) {
  check(kind === "function", `the popup exposes ${name}`);
}

/* ------------------------------ 3. tab switching -------------------------- */

for (const name of ["page", "shots", "clip"]) {
  await evaluate(`showTab(${JSON.stringify(name)}); true`);
  await sleep(120);
  const state = await evaluate(`
    (() => ({
      visible: [...document.querySelectorAll("[data-panel]")].filter((p) => !p.hidden).map((p) => p.dataset.panel),
      selected: [...document.querySelectorAll("[data-tab][aria-selected='true']")].map((b) => b.dataset.tab),
    }))()
  `);
  check(
    state.visible.join(",") === name && state.selected.join(",") === name,
    `choosing the ${name} tab shows only its panel`,
    `${state.visible.join(",")} / ${state.selected.join(",")}`,
  );
}

/* -------------------------- 4. toolbar settings --------------------------- */

await evaluate(`document.getElementById("toolbarSettings").click(); true`);
await sleep(120);
check(
  (await evaluate(`document.getElementById("toolbarSettingsPanel").hidden`)) === false,
  "the Toolbar button opens the placement controls",
);

const settings = await evaluate(`
  (() => {
    const panel = document.getElementById("toolbarSettingsPanel");
    return {
      edges: [...panel.querySelectorAll("[data-edge]")].map((b) => b.dataset.edge),
      activeEdges: [...panel.querySelectorAll("[data-edge][data-active='true']")].map((b) => b.dataset.edge),
      colours: [...panel.querySelectorAll("[data-colour]")].map((b) => b.dataset.colour),
      activeColours: [...panel.querySelectorAll("[data-colour][data-active='true']")].map((b) => b.dataset.colour),
      autoOpen: Boolean(document.getElementById("openToolbarOnLoad")),
      autoOpenChecked: document.getElementById("openToolbarOnLoad").checked,
      sections: [...panel.querySelectorAll(".sectionLabel")].map((s) => s.textContent),
    };
  })()
`);
check(settings.edges.join(",") === "bottom,top,left,right", "it offers all four edges", settings.edges.join(","));
check(settings.activeEdges.join(",") === "bottom", "with the default edge marked", settings.activeEdges.join(","));
check(settings.colours.length === 6, "six highlighter colours", String(settings.colours.length));
check(settings.activeColours.join(",") === "yellow", "yellow being the default", settings.activeColours.join(","));
check(settings.autoOpen === true, "and an auto-open switch");
check(settings.autoOpenChecked === false, "which is off until chosen", String(settings.autoOpenChecked));
check(
  (settings.sections || []).some((s) => /position/i.test(s)) && (settings.sections || []).some((s) => /colour/i.test(s)),
  "the panel is labelled in plain words",
  JSON.stringify(settings.sections),
);

// Picking an edge must repaint the hint, persist the choice and move an open bar.
await evaluate(`document.querySelector('#toolbarSettingsPanel [data-edge="left"]').click(); true`);
await sleep(300);
const leftEdge = await evaluate(`
  (async () => ({
    active: [...document.querySelectorAll("[data-edge][data-active='true']")].map((b) => b.dataset.edge),
    hint: document.getElementById("toolbarHint").textContent,
    stored: (await chrome.storage.local.get("toolbarConfig")).toolbarConfig || null,
    status: document.getElementById("clipStatus").textContent,
    tone: document.getElementById("clipStatus").dataset.tone || null,
  }))()
`);
check(leftEdge.active.join(",") === "left", "choosing an edge marks that button", leftEdge.active.join(","));
check(/stands? upright/i.test(leftEdge.hint), "a side edge is described as upright", leftEdge.hint);
check(leftEdge.stored?.edge === "left", "the edge is saved for next time", JSON.stringify(leftEdge.stored));
check(leftEdge.status === "Toolbar moved." && leftEdge.tone === "ok", "and the visitor is told", `${leftEdge.status} / ${leftEdge.tone}`);

await evaluate(`document.querySelector('#toolbarSettingsPanel [data-edge="top"]').click(); true`);
await sleep(300);
const topEdge = await evaluate(`
  ({
    hint: document.getElementById("toolbarHint").textContent,
    active: [...document.querySelectorAll("[data-edge][data-active='true']")].map((b) => b.dataset.edge),
  })
`);
check(/sits at the top/i.test(topEdge.hint), "a horizontal edge is described as sitting", topEdge.hint);
check(topEdge.active.join(",") === "top", "and only one edge stays marked", topEdge.active.join(","));

// A colour must persist and stay a single selection.
await evaluate(`document.querySelector('#toolbarSettingsPanel [data-colour="blue"]').click(); true`);
await sleep(300);
const colour = await evaluate(`
  (async () => ({
    active: [...document.querySelectorAll("[data-colour][data-active='true']")].map((b) => b.dataset.colour),
    stored: (await chrome.storage.local.get("palette")).palette || null,
    status: document.getElementById("clipStatus").textContent,
  }))()
`);
check(colour.active.join(",") === "blue", "choosing a highlighter colour marks one swatch", colour.active.join(","));
check(colour.stored === "blue", "and saves it", String(colour.stored));
check(/blue/i.test(colour.status), "the status names the colour", colour.status);

await evaluate(`
  (() => {
    const box = document.getElementById("openToolbarOnLoad");
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    return true;
  })()
`);
await sleep(250);
check(
  (await evaluate(`chrome.storage.local.get("openToolbarOnLoad").then((d) => d.openToolbarOnLoad)`)) === true,
  "the auto-open switch is saved when changed",
);

await evaluate(`document.getElementById("toolbarSettings").click(); true`);
await sleep(150);
check(
  (await evaluate(`document.getElementById("toolbarSettingsPanel").hidden`)) === true,
  "and the placement controls fold away again",
);

/* ---------------------- 5. the page tab, with no page --------------------- */

await evaluate(`pageState = null; renderPage(); true`);
await sleep(150);
const noPage = await evaluate(`
  (() => ({
    title: document.getElementById("pageTitle").textContent,
    count: document.getElementById("pageCount").textContent,
    warnHidden: document.getElementById("missingWarn").hidden,
    list: document.getElementById("pageList").textContent,
  }))()
`);
check(noPage.title === "No page to read", "with nothing to read, the page tab says so", noPage.title);
check(noPage.count === "0", "the count is zero", noPage.count);
check(noPage.warnHidden === true, "and no warning is invented", String(noPage.warnHidden));
check(/open a website/i.test(noPage.list), "the list explains what to do", noPage.list.trim());

/* ------------------ 6. the page tab, with real records -------------------- */

// Shaped exactly like content.js answers `get-state`, including a passage that
// is no longer on the page and a drawing whose paragraph has gone.
const STATE = {
  url: "https://example.com/story?x=1",
  title: 'Chips <b>on</b> "trial" & more',
  highlights: [
    {
      id: "hl_1",
      color: "green",
      exact: "advanced packaging capacity",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    {
      id: "hl_2",
      color: "yellow",
      exact: "",
      createdAt: "2026-01-01T00:01:00.000Z",
    },
  ],
  marks: [
    {
      id: "mk_1",
      tool: "pen",
      style: { color: "#ef4444", size: 6 },
      createdAt: "2026-01-02T00:00:00.000Z",
    },
    {
      id: "mk_2",
      tool: "text",
      text: 'note <img src=x onerror="window.__xss=1">',
      style: { color: "#111827" },
      createdAt: "2026-01-02T00:01:00.000Z",
    },
  ],
  anchor: { missing: 2, total: 5, goneIds: ["hl_2", "mk_1"], marksLost: 1, marksTotal: 2 },
};

await evaluate(`window.__xss = undefined; pageState = ${JSON.stringify(STATE)}; renderPage(); true`);
await sleep(250);

const rendered = await evaluate(`
  (() => {
    const list = document.getElementById("pageList");
    const items = [...list.querySelectorAll(".item")];
    return {
      title: document.getElementById("pageTitle").textContent,
      url: document.getElementById("pageUrl").textContent,
      count: document.getElementById("pageCount").textContent,
      warnHidden: document.getElementById("missingWarn").hidden,
      warn: document.getElementById("missingWarn").textContent,
      kinds: items.map((li) => li.querySelector(".kind")?.textContent),
      quotes: items.map((li) => li.querySelector(".quote")?.textContent ?? null),
      notes: items.map((li) => li.querySelector(".noteText")?.textContent ?? null),
      gone: items.map((li) => li.dataset.gone || null),
      removeKinds: items.map((li) => {
        const b = li.querySelector("[data-remove-mark], [data-remove-highlight]");
        if (!b) return null;
        return b.dataset.removeHighlight ? "highlight" : "mark";
      }),
      removeIds: items.map((li) => {
        const b = li.querySelector("[data-remove-mark], [data-remove-highlight]");
        return b ? b.dataset.removeHighlight || b.dataset.removeMark : null;
      }),
      swatches: items.map((li) => li.querySelector(".kind")?.style.getPropertyValue("--swatch") || ""),
      // Escaping: no element from the data may have been parsed as markup.
      injectedTags: list.querySelectorAll("img, script, b").length,
      injectedAttrs: [...list.querySelectorAll("*")].filter((el) => el.hasAttribute("onerror") || el.hasAttribute("onload")).length,
      xssFired: window.__xss ?? null,
      rawHtmlHasImg: /<img/i.test(list.innerHTML),
    };
  })()
`);

check(rendered.title === STATE.title, "the page title is shown verbatim", rendered.title);
check(rendered.url === STATE.url, "along with its address", rendered.url);
check(rendered.count === "4", "the count covers highlights and drawings", rendered.count);
check(rendered.warnHidden === false, "a page that lost things shows a warning");
check(
  /2 saved passages are no longer on this page/.test(rendered.warn) && /1 drawing has lost its paragraph/.test(rendered.warn),
  "the warning counts both kinds, in plain words",
  rendered.warn,
);
check(
  /everything is kept/i.test(rendered.warn),
  "and promises nothing was deleted",
  rendered.warn,
);
check(
  rendered.kinds.join(",") === "Highlight,Highlight,Pen,Text",
  "each record is listed with its own kind, oldest first",
  rendered.kinds.join(","),
);
check(
  rendered.quotes[0] === "advanced packaging capacity",
  "a highlight shows the passage it covers",
  String(rendered.quotes[0]),
);
check(
  rendered.quotes[1] === "Text no longer on this page",
  "and says so when the passage has gone",
  String(rendered.quotes[1]),
);
check(rendered.notes[3] === STATE.marks[1].text, "a text box shows its words", String(rendered.notes[3]));
check(rendered.quotes[3] === null, "without a redundant quote line", String(rendered.quotes[3]));
check(rendered.quotes[2] === "Pen on this page", "a stroke is described in words", String(rendered.quotes[2]));
check(
  rendered.swatches[0] === "#4ade80" && rendered.swatches[2] === "#ef4444",
  "each record carries its own colour",
  JSON.stringify(rendered.swatches),
);
check(
  rendered.removeKinds.join(",") === "highlight,highlight,mark,mark",
  "highlights and drawings each get the right remove control",
  rendered.removeKinds.join(","),
);
check(
  rendered.removeIds.join(",") === "hl_1,hl_2,mk_1,mk_2",
  "carrying the id to remove",
  rendered.removeIds.join(","),
);
// `join` turns a null into an empty string, so compare the flags themselves.
check(
  JSON.stringify(rendered.gone) === JSON.stringify([null, "true", "true", null]),
  "only the records that cannot be placed are marked missing",
  JSON.stringify(rendered.gone),
);
check(rendered.injectedTags === 0, "nothing in the records is parsed as markup", String(rendered.injectedTags));
check(rendered.injectedAttrs === 0, "and no event handler is created", String(rendered.injectedAttrs));
check(rendered.xssFired === null && rendered.rawHtmlHasImg === false, "a hostile title or note cannot run script", String(rendered.xssFired));

/* ------------------- 7. a clean page, and an empty list ------------------- */

await evaluate(`
  pageState = {
    url: "https://example.com/clean",
    title: "Clean",
    highlights: [],
    marks: [],
    anchor: { missing: 0, marksLost: 0, goneIds: [] },
  };
  renderPage();
  true
`);
await sleep(200);
const clean = await evaluate(`
  (() => ({
    count: document.getElementById("pageCount").textContent,
    warnHidden: document.getElementById("missingWarn").hidden,
    warn: document.getElementById("missingWarn").textContent,
    list: document.getElementById("pageList").textContent.trim(),
    items: document.querySelectorAll("#pageList .item").length,
  }))()
`);
check(clean.count === "0" && clean.items === 0, "a clean page lists nothing", `${clean.count}/${clean.items}`);
check(clean.warnHidden === true && clean.warn === "", "and shows no warning", JSON.stringify(clean.warn));
check(/nothing saved on this page/i.test(clean.list), "with a friendly empty line", clean.list);

/* -------------------------- 8. the saved tab ----------------------------- */

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

await evaluate(`chrome.storage.local.set({ screenshots: [] }).then(() => renderScreenshots())`);
await sleep(300);
const emptyShots = await evaluate(`
  (() => ({
    emptyHidden: document.getElementById("shotEmpty").hidden,
    emptyText: document.getElementById("shotEmpty").textContent,
    items: document.querySelectorAll("#shotList .shot").length,
  }))()
`);
check(emptyShots.items === 0, "with no screenshots the list is empty", String(emptyShots.items));
check(emptyShots.emptyHidden === false, "and the empty note is shown", String(emptyShots.emptyHidden));
check(/stay on this device/i.test(emptyShots.emptyText), "saying where they are kept", emptyShots.emptyText.trim());

await evaluate(`
  chrome.storage.local.set({
    screenshots: [
      {
        id: "ss_1",
        url: "https://example.com/a",
        title: 'Page <img src=x onerror="window.__shotXss=1">',
        label: "2026-12-06 10:00:00",
        fileName: "chipsift-2026-12-06-100000-a.png",
        mode: "snip",
        createdAt: "2026-12-06T10:00:00.000Z",
        dataUrl: ${JSON.stringify(TINY_PNG)},
      },
      {
        id: "ss_2",
        url: "https://example.com/b",
        title: "Second",
        label: "",
        fileName: "",
        mode: "visible",
        createdAt: "2026-12-06T11:30:00.000Z",
        dataUrl: ${JSON.stringify(TINY_PNG)},
      },
    ],
  }).then(() => renderScreenshots())
`);
await sleep(400);

const shots = await evaluate(`
  (() => {
    const list = document.getElementById("shotList");
    const items = [...list.querySelectorAll(".shot")];
    return {
      emptyHidden: document.getElementById("shotEmpty").hidden,
      items: items.length,
      images: items.map((li) => ({
        src: (li.querySelector("img")?.getAttribute("src") || "").slice(0, 22),
        alt: li.querySelector("img")?.getAttribute("alt") || null,
      })),
      titles: items.map((li) => li.querySelector(".shotTitle")?.textContent),
      meta: items.map((li) => li.querySelector(".fine")?.textContent),
      downloads: [...list.querySelectorAll("[data-download]")].map((b) => b.dataset.download),
      deletes: [...list.querySelectorAll("[data-delete]")].map((b) => b.dataset.delete),
      injectedTags: list.querySelectorAll("img[src='x'], script, b").length,
      shotXss: window.__shotXss ?? null,
      injectedAttrs: [...list.querySelectorAll("*")].filter((el) => el.hasAttribute("onerror")).length,
    };
  })()
`);

check(shots.items === 2, "each stored screenshot gets a row", String(shots.items));
check(shots.emptyHidden === true, "and the empty note is hidden", String(shots.emptyHidden));
check(shots.images.every((i) => i.src.startsWith("data:image/png")), "each row shows the image itself", JSON.stringify(shots.images[0]?.src));
check(/screenshot of/i.test(shots.images[0]?.alt || ""), "with a described alt", shots.images[0]?.alt);
check(shots.titles[0] === 'Page <img src=x onerror="window.__shotXss=1">', "the title is shown as text", shots.titles[0]);
check(
  shots.meta[0] === "2026-12-06 10:00:00 · snip",
  "the stamp and the mode sit under it",
  String(shots.meta[0]),
);
check(
  /·\s*visible/.test(shots.meta[1] || "") && /\d{1,2}\s+\w{3}|\w{3}\s+\d{1,2}/.test(shots.meta[1] || ""),
  "a screenshot without a stored label falls back to its date",
  String(shots.meta[1]),
);
check(shots.downloads.join(",") === "ss_1,ss_2", "each row offers a download", shots.downloads.join(","));
check(shots.deletes.join(",") === "ss_1,ss_2", "and a delete", shots.deletes.join(","));
check(shots.injectedTags === 0 && shots.injectedAttrs === 0, "a hostile title cannot add elements to a screenshot row");
check(shots.shotXss === null, "nor run script", String(shots.shotXss));

// Delete must really reach storage through the worker, not just empty the DOM.
await evaluate(`document.querySelector('#shotList [data-delete="ss_1"]').click(); true`);
await sleep(900);
const afterDelete = await evaluate(`
  (async () => ({
    stored: (await chrome.storage.local.get("screenshots")).screenshots.map((s) => s.id),
    rows: [...document.querySelectorAll("#shotList .shot")].map((li) => li.querySelector("[data-delete]").dataset.delete),
  }))()
`);
check(afterDelete.stored.join(",") === "ss_2", "Delete removes that screenshot from storage", afterDelete.stored.join(","));
check(afterDelete.rows.join(",") === "ss_2", "and re-renders the list without it", afterDelete.rows.join(","));

await evaluate(`chrome.storage.local.set({ screenshots: [] }).then(() => renderScreenshots())`);
await sleep(250);
check(
  (await evaluate(`document.getElementById("shotEmpty").hidden`)) === false,
  "emptying the list brings the empty note back",
);

/* -------------------- 9. asking for a page that is not there -------------- */

// On an extension page there is no web page to talk to. The popup must say so
// instead of closing silently or throwing.
await evaluate(`document.getElementById("snipButton").click(); true`);
await sleep(600);
const snipFail = await evaluate(`
  ({
    status: document.getElementById("clipStatus").textContent,
    tone: document.getElementById("clipStatus").dataset.tone || null,
    stillOpen: Boolean(document.body),
  })
`);
check(snipFail.stillOpen === true, "a snip with no web page leaves the popup open");
check(/cannot be sn/i.test(snipFail.status), "and explains that this page cannot be snipped", snipFail.status);
check(snipFail.tone === "warn", "in a warning tone", String(snipFail.tone));

await evaluate(`document.getElementById("markupButton").click(); true`);
await sleep(600);
const markupFail = await evaluate(`
  ({ status: document.getElementById("clipStatus").textContent, tone: document.getElementById("clipStatus").dataset.tone || null })
`);
check(/cannot be marked up/i.test(markupFail.status), "so does the markup button", markupFail.status);
check(markupFail.tone === "warn", "also as a warning", String(markupFail.tone));

/* --------------------- 10. reaching a real page from the popup ------------ */

const TAG = `popup=${Date.now().toString(36)}`;
const page = await client.open(`https://example.com/?${TAG}`);
await page.call("Page.enable");
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(1000);

let tabId = null;
for (let attempt = 0; attempt < 40 && !tabId; attempt += 1) {
  tabId = await evaluate(`
    chrome.tabs.query({}).then((tabs) => {
      const hit = tabs.find((t) => (t.url || "").includes(${JSON.stringify(TAG)}));
      return hit ? hit.id : null;
    })
  `);
  if (!tabId) await sleep(200);
}
check(Boolean(tabId), "the popup can find the page's tab", String(tabId));

// This is the function that injects on demand: it must answer with a real state
// even on a cold profile, and must not throw on a tab it cannot reach.
const reachable = await evaluate(`
  sendToPage(${tabId}, { type: "get-state" }).then((s) => ({
    ok: Boolean(s && s.url),
    url: s?.url || null,
    keys: s ? Object.keys(s).sort() : [],
  }))
`);
check(reachable?.ok === true, "sendToPage reaches the page, injecting if it must", String(reachable?.url));
check(
  (reachable.keys || []).includes("marks") && (reachable.keys || []).includes("toolbarOpen"),
  "and returns the page's whole state",
  JSON.stringify(reachable?.keys),
);

const unreachable = await evaluate(`
  sendToPage(0, { type: "get-state" }).then((s) => ({ value: s === null, threw: false })).catch((e) => ({ threw: String(e) }))
`);
check(unreachable.threw === false, "sendToPage never throws at its caller", JSON.stringify(unreachable).slice(0, 120));
check(unreachable.value === true, "it answers null when no page is listening", JSON.stringify(unreachable));

// With a real page in front, the page tab must render what is actually there,
// and a remove click must go to the page rather than being swallowed.
await evaluate(`
  activeTabId = ${tabId};
  refreshPageState();
`);
await sleep(900);
const livePage = await evaluate(`
  ({
    title: document.getElementById("pageTitle").textContent,
    url: document.getElementById("pageUrl").textContent,
    count: document.getElementById("pageCount").textContent,
    items: document.querySelectorAll("#pageList .item").length,
  })
`);
check(/example domain/i.test(livePage.title), "the page tab reads the page in front", livePage.title);
check(livePage.url.includes(TAG), "with its live address", livePage.url);
check(livePage.count === "0" && livePage.items === 0, "and nothing saved on it yet", `${livePage.count}/${livePage.items}`);

await evaluate(`
  pageState = {
    ...pageState,
    highlights: [
      { id: "hl_live", color: "yellow", exact: "Example Domain", createdAt: "2026-01-03T00:00:00.000Z" },
    ],
    marks: [],
  };
  renderPage();
  true
`);
await sleep(200);
const beforeRemove = await evaluate(`document.querySelectorAll("#pageList .item").length`);
await evaluate(`document.querySelector('#pageList [data-remove-highlight]').click(); true`);
await sleep(900);
const afterRemove = await evaluate(`
  ({
    status: document.getElementById("clipStatus").textContent,
    tone: document.getElementById("clipStatus").dataset.tone || null,
    url: document.getElementById("pageUrl").textContent,
    error: document.querySelector("#pageList .empty")?.textContent || null,
  })
`);
check(beforeRemove === 1, "a highlight can be listed for the live page", String(beforeRemove));
check(
  afterRemove.url.includes(TAG),
  "removing it keeps the popup pointed at the same page",
  afterRemove.url,
);
check(
  afterRemove.error === null || /nothing saved/i.test(afterRemove.error),
  "and the list is refreshed from the page's real state",
  String(afterRemove.error),
);

const failures = finish();
await client.close();
process.exit(failures === 0 ? 0 : 1);
