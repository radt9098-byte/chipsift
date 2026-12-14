/**
 * The markup layer end to end, in a real browser with the extension loaded.
 *
 * Drawing cannot be checked by reading code: it depends on pointer events
 * reaching a capture-phase listener in an isolated world, on an overlay that
 * stays click-through, on a floating toolbar whose own clicks must NOT be
 * treated as drawing, and on geometry surviving a page that shifts under it.
 *
 * Coordinates here are viewport pixels (`Input.dispatchMouseEvent` works in
 * those); the extension stores document pixels. The page is kept scrolled to the
 * top so the two agree, except where the test is about scrolling or drift.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Markup layer");

const client = await launch();
const TAG = `marks=${Date.now().toString(36)}`;
const URL_UNDER_TEST = `https://example.com/?${TAG}`;

const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(900);

const page = await client.open(URL_UNDER_TEST);
await page.call("Page.enable");
await page.call("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(1200);

/* --------------------------------- helpers --------------------------------- */

// A tab exists before its URL commits and before its content script is listening,
// so the tab id is resolved by polling for the URL, not assumed.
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

// document_idle may not have run yet on a cold profile. Injecting the same files
// is what the popup itself now does on the first click; content.js returns early
// if it is already running, so this is safe either way.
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

const state = () => tell({ type: "get-state" });

const nearby = (value) => Math.round(value);

/** Real input, so the overlay's pointer listeners and swallow guard both run. */
async function drag(from, to, steps = 10) {
  await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i += 1) {
    const x = from.x + ((to.x - from.x) * i) / steps;
    const y = from.y + ((to.y - from.y) * i) / steps;
    await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
  }
  await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(300);
}

async function click(point) {
  await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
  await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(300);
}

/** Click a real toolbar button, by name. */
async function press(selector) {
  const at = await page.evaluate(`
    (() => {
      const b = document.querySelector('[data-chipsift-ui="toolbar"] ' + ${JSON.stringify(selector)});
      if (!b) return null;
      const r = b.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    })()
  `);
  if (!at) return false;
  await click(at);
  await sleep(260);
  return true;
}

const PAGE_HTML = `
  document.body.innerHTML = '<h1 id="top">Chip supply chains</h1>'
    + '<p id="p1">The most important sentence is the one about advanced packaging capacity, which constrains every vendor at once.</p>'
    + '<p id="p2">Demand kept rising through the quarter even as prices fell, according to the filing.</p>';
  window.scrollTo(0, 0);
  true
`;

await page.evaluate(PAGE_HTML);
await sleep(400);

const box = await page.evaluate(`
  (() => {
    const p = document.getElementById("p1").getBoundingClientRect();
    const p2 = document.getElementById("p2").getBoundingClientRect();
    return {
      p1: { x: p.left, y: p.top, h: p.height },
      p2: { x: p2.left, y: p2.top, h: p2.height },
    };
  })()
`);
const midY = nearby(box.p1.y + box.p1.h / 2);
const left = nearby(box.p1.x + 20);
const right = nearby(box.p1.x + 260);

/* ---------------------- 1. nothing appears uninvited ---------------------- */

const before = await page.evaluate(`
  (() => ({
    bar: Boolean(document.querySelector('[data-chipsift-ui="toolbar"]')),
    stage: document.querySelector('[data-chipsift-ui="inkstage"]')?.hidden ?? null,
    enabled: document.querySelector('[data-chipsift-ui="marks"]')?.dataset.enabled ?? null,
  }))()
`);
check(before.bar === false, "no toolbar until the visitor asks for one");

/* ------------------------ 2. the bar, and its parts ----------------------- */

const opened = await tell({ type: "open-toolbar" });
check(opened?.ok === true && opened?.open === true, "the page opens a toolbar on request", JSON.stringify(opened));
await sleep(700);

const bar = await page.evaluate(`
  (() => {
    const t = document.querySelector('[data-chipsift-ui="toolbar"]');
    if (!t) return { present: false };
    const r = t.getBoundingClientRect();
    const icons = [...t.querySelectorAll("button")].map((b) => {
      const svg = b.querySelector("svg");
      const br = b.getBoundingClientRect();
      // The colour chip carries a colour dot rather than an icon, so centre
      // that instead of calling it a missing icon.
      const dotNode = b.querySelector("[data-colour-dot]");
      const node = svg || dotNode;
      if (!node) return { id: b.dataset.tool || b.dataset.act, missing: true };
      const sr = node.getBoundingClientRect();
      return {
        id: b.dataset.tool || b.dataset.act,
        offX: Math.round(sr.x + sr.width / 2 - (br.x + br.width / 2)),
        offY: Math.round(sr.y + sr.height / 2 - (br.y + br.height / 2)),
        size: Math.round(sr.width),
      };
    });
    return {
      present: true,
      tools: [...t.querySelectorAll("[data-tool]")].map((b) => b.dataset.tool),
      actions: [...t.querySelectorAll("[data-act]")].map((b) => b.dataset.act),
      active: [...t.querySelectorAll('[data-tool][data-active="true"]')].map((b) => b.dataset.tool),
      edge: t.dataset.edge,
      direction: getComputedStyle(t).flexDirection,
      radius: Number.parseFloat(getComputedStyle(t).borderRadius),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      icons,
      rows: new Set([...t.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().y))).size,
    };
  })()
`);

check(bar.present === true, "a toolbar is added to the page");
check(
  bar.tools.join(",") === "pen,pencil,crayon,marker,highlight,line,shape,text,eraser",
  "it offers the nine drawing tools",
  bar.tools.join(","),
);
check(
  bar.actions.join(",") === "colour,undo,redo,settings,close",
  "plus a colour chip, undo, redo, settings and close",
  bar.actions.join(","),
);
check(bar.active.join(",") === "pen", "with the pen picked first", bar.active.join(","));
check(bar.edge === "bottom", "parked on the bottom edge by default", bar.edge);
check(bar.direction === "row", "which makes it a horizontal bar", bar.direction);
check(bar.radius >= 20, "with rounded pill ends", String(bar.radius));
check(bar.rect.y + bar.rect.h <= 900 && bar.rect.y > 800, "sitting inside the viewport at the bottom", JSON.stringify(bar.rect));

// The icon fix: a page's `svg`/`button` rules must not reshape our buttons.
const badIcons = bar.icons.filter((i) => i.missing || Math.abs(i.offX) > 1.5 || Math.abs(i.offY) > 1.5);
check(badIcons.length === 0, "every icon is centred inside its button", badIcons.length ? JSON.stringify(badIcons) : `${bar.icons.length} icons`);
check(bar.rows <= 2, "the bar does not wrap", `rows=${bar.rows}`);

/* ------------------- 3. clicking the bar does not draw -------------------- */

// This is the bug the first pass shipped: the engine swallowed the click that
// was meant for the tool button, so the tool never changed.
const switched = await press('[data-tool="crayon"]');
const afterSwitch = await state();
check(switched === true, "the crayon button is reachable");
check(afterSwitch?.tool === "crayon", "pressing it selects the crayon, not a stroke", String(afterSwitch?.tool));
check((afterSwitch?.marks || []).length === 0, "and draws nothing on the page", String((afterSwitch?.marks || []).length));

const popped = await page.evaluate(`
  (() => {
    const b = document.querySelector('[data-chipsift-ui="toolbar"] button[data-tool="crayon"]');
    const s = getComputedStyle(b);
    return { bg: s.backgroundColor, transform: s.transform, activeCount: document.querySelectorAll('[data-chipsift-ui="toolbar"] button[data-tool][data-active="true"]').length };
  })()
`);
check(popped.activeCount === 1, "exactly one tool is marked active", String(popped.activeCount));
check(popped.bg !== "rgba(0, 0, 0, 0)", "the picked tool is filled in, so it looks selected", popped.bg);
check(popped.transform !== "none", "and pops out of the row", popped.transform);

/* ------------------ 4. tapping the picked tool opens options -------------- */

const openedPanel = await press('[data-tool="crayon"]');
await sleep(400);
const panel = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    if (!p) return { present: false };
    const r = p.getBoundingClientRect();
    return {
      present: true,
      hidden: p.hidden,
      view: p.dataset.view,
      title: p.querySelector("[data-panel-title]")?.textContent || null,
      sections: [...p.querySelectorAll("[data-section-label]")].map((s) => s.textContent),
      sizes: p.querySelectorAll('[data-row="sizes"] button').length,
      swatches: p.querySelectorAll('[data-row="swatches"] button[data-colour]').length,
      hasAddColour: Boolean(p.querySelector(".cs-add-colour")),
      opacity: p.querySelector('[data-row="opacity"] input')?.value ?? null,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      onScreen: r.x >= 0 && r.y >= 0 && r.right <= 1100 && r.bottom <= 900,
    };
  })()
`);
check(openedPanel === true && panel.present === true, "tapping the picked tool opens its options");
check(panel.hidden === false && panel.view === "tool", "the panel is visible, showing the tool view", `${panel.hidden}/${panel.view}`);
check((panel.sections || []).includes("Size"), "with a size picker", JSON.stringify(panel.sections));
check((panel.sections || []).includes("Colour"), "a colour picker", "");
check((panel.sections || []).includes("Opacity"), "and opacity", "");
check(panel.sizes >= 4, "the size picker offers several widths", String(panel.sizes));
check(panel.swatches >= 4, "several colours", String(panel.swatches));
check(panel.hasAddColour === true, "plus an add-your-own-colour control");

// The "+" lives inside the swatch row, whose `button` rule paints every button
// with the ink colour. A bare class selector lost to it, so the "+" rendered as
// one more dark dot and the row looked like it had seven colours.
const addLook = await page.evaluate(`
  (() => {
    const add = document.querySelector('[data-chipsift-ui="inkpanel"] .cs-add-colour');
    const swatch = document.querySelector('[data-chipsift-ui="inkpanel"] [data-row="swatches"] button[data-colour]');
    if (!add) return { present: false };
    const s = getComputedStyle(add);
    const w = getComputedStyle(swatch);
    return {
      present: true,
      bg: s.backgroundColor,
      text: add.textContent.trim(),
      ring: s.boxShadow,
      differsFromSwatch: s.backgroundColor !== w.backgroundColor,
    };
  })()
`);
check(addLook.present === true, "the add-colour button is in the swatch row");
check(addLook.text === "+", "it is a plus, not a colour", addLook.text);
check(
  addLook.bg === "rgb(255, 255, 255)",
  "painted white so it reads as a control, not an ink dot",
  String(addLook.bg),
);
check(addLook.differsFromSwatch === true, "and cannot be mistaken for a colour", `${addLook.bg}`);
check(panel.onScreen === true, "the panel stays inside the viewport", JSON.stringify(panel.rect));

/* ---------------- 4b. the colour chip on the bar itself ------------------- */

// The palette used to be reachable only by tapping the tool that was already
// picked, which meant nothing on the bar said "colours are here". The chip in
// the bar shows the current ink and opens the same panel in one click.
const chip = await page.evaluate(`
  (() => {
    const c = document.querySelector('[data-chipsift-ui="toolbar"] [data-act="colour"]');
    if (!c) return { present: false };
    const dot = c.querySelector("[data-colour-dot]");
    const s = dot ? getComputedStyle(dot) : null;
    const r = c.getBoundingClientRect();
    return {
      present: true,
      dotBg: s ? s.backgroundColor : null,
      dotSize: s ? [Math.round(parseFloat(s.width)), Math.round(parseFloat(s.height))] : null,
      title: c.title,
      onBar: Math.abs(r.y + r.height / 2 - (c.closest('[data-chipsift-ui="toolbar"]').getBoundingClientRect().y + c.closest('[data-chipsift-ui="toolbar"]').getBoundingClientRect().height / 2)) < 40,
    };
  })()
`);
check(chip.present === true, "the bar carries a colour chip, not just the panel");
check(
  chip.dotBg && chip.dotBg !== "rgba(0, 0, 0, 0)",
  "the chip is filled with the colour you are drawing with",
  String(chip.dotBg),
);
check(/colou?r/i.test(chip.title || ""), "and says what it is for", String(chip.title));

// Close the panel, then reach the palette through the chip alone.
await press('[data-tool="crayon"]');
await sleep(300);
const panelClosed = await page.evaluate(`document.querySelector('[data-chipsift-ui="inkpanel"]')?.hidden ?? null`);
check(panelClosed === true, "tapping the picked tool again puts the panel away", String(panelClosed));

await press('[data-act="colour"]');
await sleep(400);
const viaChip = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    return {
      hidden: p?.hidden ?? null,
      view: p?.dataset.view ?? null,
      swatches: p?.querySelectorAll('[data-row="swatches"] button[data-colour]').length ?? 0,
    };
  })()
`);
check(viaChip.hidden === false && viaChip.view === "tool", "the chip opens the colour and size panel", `${viaChip.hidden}/${viaChip.view}`);
check(viaChip.swatches >= 4, "with the palette in it", String(viaChip.swatches));

// Picking a colour must repaint the chip, so it never lies about the ink.
await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="inkpanel"] [data-row="swatches"] button[data-colour]')[1]?.click(); true`);
await sleep(400);
const chipAfter = await page.evaluate(`
  (() => {
    const dot = document.querySelector('[data-chipsift-ui="toolbar"] [data-act="colour"] [data-colour-dot]');
    const style = window.getComputedStyle(dot);
    return { bg: style.backgroundColor, switched: style.backgroundColor !== "rgb(17, 24, 39)" };
  })()
`);
check(chipAfter.switched === true, "and the chip repaints when the colour changes", String(chipAfter.bg));

// Changing the width and colour through the panel must reach the engine.
await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="inkpanel"] [data-row="sizes"] button')[4]?.click(); true`);
await sleep(200);
await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="inkpanel"] [data-row="swatches"] button[data-colour]')[2]?.click(); true`);
await sleep(300);
const edited = await state();
const crayonStyle = edited?.styles?.crayon;
check(crayonStyle?.size !== 5, "choosing a width changes that tool's stroke size", JSON.stringify(crayonStyle));
check(String(crayonStyle?.color).toLowerCase() !== "#111827", "choosing a colour changes that tool's colour", JSON.stringify(crayonStyle));
check(edited?.styles?.pen?.size !== crayonStyle?.size, "other tools keep their own settings", `pen=${JSON.stringify(edited?.styles?.pen)}`);

// Close the panel again so it does not sit over the drawing tests.
await press('[data-tool="crayon"]');
await sleep(300);
check(
  (await page.evaluate(`document.querySelector('[data-chipsift-ui="inkpanel"]')?.hidden ?? true`)) === true,
  "tapping the tool again puts the options away",
);

/* ------------- 4c. the panel moves instead of snapping into place --------- */

/*
 * The panel is animated rather than switched on. `hidden` cannot be animated -
 * it means display:none - so the open path sets a flag and plays a keyframe,
 * and the close path plays one out before hiding. Both flags matter: without
 * them the panel pops, which is what "not smooth" looked like.
 */
const opening = await page.evaluate(`
  (() => {
    const chip = document.querySelector('[data-chipsift-ui="toolbar"] [data-act="colour"]');
    chip.click();
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    const s = p ? getComputedStyle(p) : null;
    return {
      hidden: p?.hidden ?? null,
      entering: p?.dataset.entering ?? null,
      opacity: s ? Number(s.opacity) : null,
      scaled: s ? s.transform !== "none" : null,
      anchor: p?.dataset.anchor ?? null,
    };
  })()
`);
check(opening.hidden === false && opening.entering === "true", "the panel starts its entry animation", JSON.stringify(opening));
check(opening.opacity !== null && opening.opacity < 1, "beginning transparent and growing in", String(opening.opacity));
check(opening.scaled === true, "and slightly scaled, so it reads as motion", String(opening.scaled));
check(
  ["top", "bottom", "left", "right"].includes(String(opening.anchor)),
  "the animation is anchored to the edge the panel sits on",
  String(opening.anchor),
);

await sleep(340);
const settledPanel = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    const s = getComputedStyle(p);
    return { entering: p.dataset.entering ?? null, opacity: Number(s.opacity), transform: s.transform };
  })()
`);
check(settledPanel.entering === null, "the flag clears when the animation ends, not on a guess", String(settledPanel.entering));
check(settledPanel.opacity === 1 && settledPanel.transform === "none", "and the panel settles fully visible", `${settledPanel.opacity}/${settledPanel.transform}`);

// Moving to another tool while the panel is open fades the new contents in.
const swapping = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    p.querySelector('[data-tool="pen"]').click();
    const sec = p.querySelector("[data-section]");
    return {
      swapping: p.dataset.swapping ?? null,
      sectionOpacity: sec ? Number(getComputedStyle(sec).opacity) : null,
    };
  })()
`);
check(swapping.swapping === "true", "switching tool fades the panel contents", JSON.stringify(swapping));
check(swapping.sectionOpacity !== null && swapping.sectionOpacity < 1, "from transparent, not a hard cut", String(swapping.sectionOpacity));

await sleep(340);

// Picking a colour is the same panel answering the same question: no flash.
const colourPick = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    p.querySelector('[data-row="swatches"] button[data-colour]').click();
    return { swapping: p.dataset.swapping ?? null };
  })()
`);
check(colourPick.swapping === null, "choosing a colour does not replay the animation", String(colourPick.swapping));

await sleep(120);

// Closing plays out, then hides. The flag is what makes it a fade, not a blink.
const closing = await page.evaluate(`
  (() => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const active = bar.querySelector('button[data-tool][data-active="true"]');
    active.click();
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    return { leaving: p.dataset.leaving ?? null, hidden: p.hidden };
  })()
`);
check(closing.leaving === "true" && closing.hidden === false, "closing animates before it disappears", JSON.stringify(closing));

await sleep(300);
const gone = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    return { hidden: p.hidden, leaving: p.dataset.leaving ?? null };
  })()
`);
check(gone.hidden === true && gone.leaving === null, "and then it is really hidden", JSON.stringify(gone));

/* ------------- 4d. the selection marker travels between tools ------------- */

/*
 * The selection used to be a per-button underline: the old one vanished and a
 * new one appeared, which reads as a blink, not as movement. The bar now owns a
 * single marker that slides to whatever was picked. These checks hold that
 * shape, because it is easy to reintroduce a per-button indicator and lose the
 * glide without any test noticing.
 */
const markerCount = await page.evaluate(
  `document.querySelectorAll('[data-chipsift-ui="toolbar"] [data-glide]').length`,
);
check(markerCount === 1, "the bar has one selection marker, not one per button", String(markerCount));

const oldUnderline = await page.evaluate(`
  (() => {
    const b = document.querySelector('[data-chipsift-ui="toolbar"] button[data-tool][data-active="true"]');
    return b ? getComputedStyle(b, "::after").display : null;
  })()
`);
check(oldUnderline === "none", "the bar no longer draws a separate underline on each button", String(oldUnderline));

const markerOnTool = await page.evaluate(`
  (() => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const active = bar.querySelector('button[data-tool][data-active="true"]');
    const g = bar.querySelector('[data-glide]');
    if (!active || !g) return null;
    const a = active.getBoundingClientRect();
    const m = g.getBoundingClientRect();
    const s = getComputedStyle(g);
    return {
      tool: active.dataset.tool,
      dx: Math.round(m.x + m.width / 2 - (a.x + a.width / 2)),
      opacity: Number(s.opacity),
      pointerEvents: s.pointerEvents,
    };
  })()
`);
check(markerOnTool?.opacity === 1, "the marker is showing", JSON.stringify(markerOnTool));
check(Math.abs(markerOnTool?.dx ?? 99) <= 2, "and is centred on the picked tool", String(markerOnTool?.dx));
check(markerOnTool?.pointerEvents === "none", "it never gets in the way of a click", String(markerOnTool?.pointerEvents));

// Pick a different tool and watch the marker move: a few samples, then settled.
const glideMotion = await page.evaluate(`
  new Promise((resolve) => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const g = bar.querySelector('[data-glide]');
    const target = bar.querySelector('button[data-tool="marker"]');
    const from = g.getBoundingClientRect().x;
    const samples = [];
    const animations = [];
    const snap = () => {
      samples.push(g.getBoundingClientRect().x);
      for (const a of g.getAnimations()) {
        animations.push({
          prop: a.transitionProperty ?? a.animationName ?? null,
          state: a.playState,
          duration: a.effect?.getTiming().duration ?? null,
        });
      }
    };
    target.click();
    setTimeout(() => {
      snap();
      setTimeout(() => {
        snap();
        setTimeout(() => {
          snap();
          setTimeout(() => {
            const m = g.getBoundingClientRect();
            const t = target.getBoundingClientRect();
            resolve({
              from,
              samples,
              animations,
              settled: m.x,
              markerCentre: m.x + m.width / 2,
              buttonCentre: t.x + t.width / 2,
              transition: getComputedStyle(g).transitionProperty,
            });
          }, 360);
        }, 70);
      }, 70);
    }, 40);
  })
`);
check(glideMotion.settled > glideMotion.from + 20, "the marker moves to the newly picked tool", JSON.stringify(glideMotion));
check(
  glideMotion.animations.some((a) => a.prop === "transform" && a.state === "running" && a.duration > 0),
  "the browser animates the move rather than jumping",
  JSON.stringify(glideMotion.animations),
);
check(
  glideMotion.samples.some((x) => x > glideMotion.from + 5 && x < glideMotion.settled - 5),
  "and passes between the two tools on the way",
  `${glideMotion.from} -> ${JSON.stringify(glideMotion.samples)} -> ${glideMotion.settled}`,
);
check(
  Math.abs(glideMotion.markerCentre - glideMotion.buttonCentre) <= 2,
  "landing square on the new tool",
  `${glideMotion.markerCentre} vs ${glideMotion.buttonCentre}`,
);
check(/transform/.test(glideMotion.transition), "the travel is animated, not immediate", glideMotion.transition);

// Parked on a side, the same marker stands upright and runs down the bar.
await tell({ type: "set-toolbar-config", config: { edge: "left" } });
await sleep(600);
const upright = await page.evaluate(`
  (() => {
    const g = document.querySelector('[data-chipsift-ui="toolbar"] [data-glide]');
    const r = g.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y) };
  })()
`);
await press('[data-tool="crayon"]');
await sleep(420);
const slidDown = await page.evaluate(`
  (() => {
    const bar = document.querySelector('[data-chipsift-ui="toolbar"]');
    const g = bar.querySelector('[data-glide]');
    const b = bar.querySelector('button[data-tool="crayon"]');
    const r = g.getBoundingClientRect();
    const t = b.getBoundingClientRect();
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      y: Math.round(r.y),
      markerCentre: r.y + r.height / 2,
      buttonCentre: t.y + t.height / 2,
    };
  })()
`);
check(upright.h > upright.w, "parked on a side, the marker stands upright", JSON.stringify(upright));
check(
  Math.abs(slidDown.y - upright.y) > 20,
  "and slides along the bar with the selection",
  `${upright.y} -> ${slidDown.y}`,
);
check(
  Math.abs(slidDown.markerCentre - slidDown.buttonCentre) <= 2,
  "landing centred on the new tool",
  `${slidDown.markerCentre} vs ${slidDown.buttonCentre}`,
);

// Asked for less motion, the marker changes place without sliding there.
await page.call("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "reduce" }],
});
const calmMarker = await page.evaluate(
  `getComputedStyle(document.querySelector('[data-chipsift-ui="toolbar"] [data-glide]')).transitionProperty`,
);
await page.call("Emulation.setEmulatedMedia", {
  features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
});
check(calmMarker === "none", "with reduced motion asked for, the marker does not slide", String(calmMarker));

// Back to the bottom for the drawing tests, which aim at page coordinates the
// bar must not cover.
await tell({ type: "set-toolbar-config", config: { edge: "bottom" } });
await sleep(500);

/* ---------------------------- 5. a pen stroke ---------------------------- */

await tell({ type: "set-tool", tool: "ink-pen" }).then(async () => {
  // The engine's tool ids are the plain names; "pen" is the freehand pen.
  await tell({ type: "set-tool", tool: "pen" });
});
await sleep(200);
await drag({ x: left, y: midY }, { x: right, y: midY });

const afterStroke = await state();
check(afterStroke?.marks?.length === 1, "a drag with the pen saves one mark", String(afterStroke?.marks?.length));
const stroke = afterStroke?.marks?.[0];
check(stroke?.tool === "pen", "recorded as a pen stroke", String(stroke?.tool));
check((stroke?.points || []).length > 2, "with the path it was drawn along", String((stroke?.points || []).length));
check(Number.isFinite(stroke?.anchor?.rect?.y), "anchored to the block under it", JSON.stringify(stroke?.anchor?.blockPath || null));
check((afterStroke?.history?.undo || 0) === 1, "undo has one step to take", String(afterStroke?.history?.undo));

const painted = await page.evaluate(`
  (() => {
    const marks = [...document.querySelectorAll('[data-chipsift-ui="marks"] [data-mark-id]')];
    const path = marks[0];
    return {
      count: marks.length,
      tag: path ? path.tagName.toLowerCase() : null,
      stroke: path ? path.getAttribute("stroke") : null,
      d: path ? path.getAttribute("d") : null,
      pointerEvents: getComputedStyle(document.querySelector('[data-chipsift-ui="marks"]')).pointerEvents,
    };
  })()
`);
check(painted.count === 1, "the stroke is painted on the page", String(painted.count));
check(painted.tag === "path", "as an SVG path", String(painted.tag));
check((painted.d || "").includes(" Q ") || (painted.d || "").includes(" L "), "following the sampled points");
check(painted.pointerEvents === "none", "while the ink layer itself stays click-through", String(painted.pointerEvents));

/* --------------------- 5b. the highlighter, dragged by hand --------------- */

/*
 * The highlighter used to do nothing. Its pointerdown branch returned before
 * installing the move listener, so a drag never collected a second point and
 * commitHighlight discarded it - silently. Every existing test called
 * `add-highlight` directly, which is a different code path, so nothing caught
 * it. This drives the tool the way a person does.
 */
const hiliteBox = await page.evaluate(`
  (() => {
    const p = document.getElementById("p1");
    const node = p.firstChild;
    const text = node.nodeValue;
    const make = (from, to) => {
      const r = document.createRange();
      r.setStart(node, from);
      r.setEnd(node, to);
      const rects = [...r.getClientRects()];
      const b = rects[0];
      return { x: Math.round(b.x) + 3, y: Math.round(b.y + b.height / 2) };
    };
    // Start inside the first words, end inside later ones, both on the line.
    const startAt = make(0, 3);
    const endAt = make(40, 44);
    return { startAt, endAt, line: text.slice(0, 44) };
  })()
`);

await tell({ type: "set-tool", tool: "highlight" });
await sleep(250);
const beforeHighlight = await state();
await drag(hiliteBox.startAt, hiliteBox.endAt, 14);
await sleep(900);

const afterHighlight = await state();
const newHighlights = (afterHighlight?.highlights || []).length - (beforeHighlight?.highlights || []).length;
check(newHighlights === 1, "dragging the highlighter over text saves one highlight", String(newHighlights));

const saved = (afterHighlight?.highlights || [])[0];
check(Boolean(saved?.exact), "it records the words it covered", JSON.stringify(saved?.exact));
check(
  hiliteBox.line.includes(String(saved?.exact || "").slice(0, 12)),
  "and they are the words that were dragged over",
  `${saved?.exact} vs ${hiliteBox.line}`,
);
check((saved?.exact || "").length > 3, "the range is not clipped to a single character", String((saved?.exact || "").length));
check(saved?.color === "yellow", "with the highlighter's colour", String(saved?.color));
check(
  (afterHighlight?.marks || []).length === (beforeHighlight?.marks || []).length,
  "and no ink stroke is laid down instead",
  String((afterHighlight?.marks || []).length),
);

const paintedHighlight = await page.evaluate(`
  (() => ({
    yellow: CSS.highlights?.get("chipsift-yellow")?.size ?? 0,
    names: CSS.highlights ? [...CSS.highlights.keys()] : [],
  }))()
`);
check(paintedHighlight.yellow === 1, "the page paints it", JSON.stringify(paintedHighlight));

// A range that reaches no text must not invent a record.
const overBlank = await page.evaluate(`
  (() => {
    const p = document.getElementById("p2");
    const b = p.getBoundingClientRect();
    return { top: Math.round(b.y + b.height + 40), left: 20, right: 220 };
  })()
`);
await drag({ x: overBlank.left, y: overBlank.top }, { x: overBlank.right, y: overBlank.top }, 8);
await sleep(600);
const afterBlank = await state();
check(
  (afterBlank?.highlights || []).length === (afterHighlight?.highlights || []).length,
  "dragging over empty space highlights nothing",
  String((afterBlank?.highlights || []).length),
);

/* ------------------------------ 6. text boxes ----------------------------- */

await tell({ type: "set-tool", tool: "text" });
await sleep(150);
const textPoint = { x: left, y: nearby(box.p2.y + 38) };
await click(textPoint);

const draftBox = await page.evaluate(`
  (() => {
    const el = document.querySelector('[data-chipsift-ui="note"][data-draft="true"]');
    if (!el) return { present: false };
    const s = getComputedStyle(el);
    return {
      present: true,
      editable: el.getAttribute("contenteditable"),
      bg: s.backgroundColor,
      bgFlag: el.dataset.bg,
    };
  })()
`);
check(draftBox.present === true, "clicking with the text tool opens an editable box on the page");
check(draftBox.editable === "true", "which is a real contenteditable", String(draftBox.editable));

await page.evaluate(`
  (() => {
    const el = document.querySelector('[data-chipsift-ui="note"][data-draft="true"]');
    el.innerText = "Check this before publishing";
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    return true;
  })()
`);
await sleep(500);

const afterText = await state();
const textMark = (afterText?.marks || []).find((mark) => mark.tool === "text");
check(afterText?.marks?.length === 2, "the text box is saved as a mark", String(afterText?.marks?.length));
check(textMark?.text === "Check this before publishing", "with the words that were typed", String(textMark?.text));
check(Boolean(textMark?.rect?.w), "and the size it occupies", JSON.stringify(textMark?.rect || null));
check((textMark?.style?.textBg || "none") === "none", "the text box defaults to no background", String(textMark?.style?.textBg));

const noteLook = await page.evaluate(`
  (() => {
    const el = document.querySelector('[data-chipsift-ui="note"]:not([data-draft="true"])');
    if (!el) return null;
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, text: el.textContent, pointerEvents: s.pointerEvents };
  })()
`);
check(noteLook?.text === "Check this before publishing", "the saved note is drawn back on the page", JSON.stringify(noteLook?.text));
check(
  noteLook?.bg === "rgba(0, 0, 0, 0)" || noteLook?.bg === "transparent",
  "and the page shows through it, as chosen",
  String(noteLook?.bg),
);
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="note"][data-draft="true"]').length`)) === 0,
  "the editing box is gone once committed",
);

/* ---------------------- 7. notes move only on request --------------------- */

await tell({ type: "set-tool", tool: "text" });
await sleep(200);
const notePointer = await page.evaluate(`
  (() => {
    const n = document.querySelector('[data-chipsift-ui="note"]:not([data-draft="true"])');
    const b = n.getBoundingClientRect();
    return {
      pointer: getComputedStyle(n).pointerEvents,
      at: { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + 8) },
      origin: { left: n.style.left, top: n.style.top },
    };
  })()
`);
check(notePointer.pointer === "auto", "a note becomes draggable while the text tool is picked", String(notePointer.pointer));

await page.call("Input.dispatchMouseEvent", { type: "mousePressed", ...notePointer.at, button: "left", buttons: 1, clickCount: 1 });
for (let i = 1; i <= 6; i += 1) {
  await page.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: notePointer.at.x + i * 20, y: notePointer.at.y - i * 4, button: "left", buttons: 1 });
}
await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: notePointer.at.x + 120, y: notePointer.at.y - 24, button: "left", buttons: 0, clickCount: 1 });
await sleep(500);

const afterDrag = await state();
const draggedNote = (afterDrag?.marks || []).find((mark) => mark.tool === "text");
check(
  Boolean(draggedNote) && Math.round(draggedNote.rect.x) !== Math.round(Number.parseFloat(notePointer.origin.left)),
  "dragging the note moves it and keeps it",
  `x ${notePointer.origin.left} -> ${draggedNote?.rect?.x}`,
);
check(afterDrag?.marks?.length === 2, "without creating a duplicate", String(afterDrag?.marks?.length));
check(draggedNote?.text === "Check this before publishing", "and the words are unchanged", String(draggedNote?.text));

/* -------------------------------- 8. erasing ------------------------------ */

await tell({ type: "set-tool", tool: "eraser" });
await sleep(150);
await click({ x: nearby((left + right) / 2), y: midY });
await sleep(400);

const afterErase = await state();
check(afterErase?.marks?.length === 1, "the eraser removes the mark under it", String(afterErase?.marks?.length));
check((afterErase?.marks || []).every((mark) => mark.tool !== "pen"), "and leaves the text box alone");
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] path[data-mark-id]').length`)) === 0,
  "the erased stroke disappears from the page",
);

/* --------------------------------- 9. undo -------------------------------- */

await press('[data-act="undo"]');
await sleep(400);
const afterUndo = await state();
check(afterUndo?.marks?.length === 2, "undo brings the erased stroke back", String(afterUndo?.marks?.length));
check((afterUndo?.history?.redo || 0) >= 1, "and offers it as a redo", String(afterUndo?.history?.redo));

await press('[data-act="redo"]');
await sleep(400);
check((await state())?.marks?.length === 1, "redo erases it again", String((await state())?.marks?.length));

// Put it back for the retention tests, then clear down to the text box.
await press('[data-act="undo"]');
await sleep(400);
await tell({ type: "remove-mark", id: (await state())?.marks?.find((m) => m.tool === "pen")?.id });
await sleep(300);
check((await state())?.marks?.length === 1, "the page is down to the text box", String((await state())?.marks?.length));

/* ----------------------- 10. drawing must not leak ------------------------ */

await tell({ type: "set-tool", tool: "pen" });
await page.evaluate(`
  (() => {
    window.__pageClicks = 0;
    document.getElementById("p2").addEventListener("click", () => { window.__pageClicks += 1; });
    return true;
  })()
`);
await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
check((await page.evaluate(`window.__pageClicks`)) === 0, "a click on the page is swallowed while a tool is chosen", String(await page.evaluate(`window.__pageClicks`)));

/* -------------------------- 11. the bar is movable ------------------------ */

const placed = {};
for (const edge of ["left", "right", "top", "bottom"]) {
  await tell({ type: "set-toolbar-config", config: { edge } });
  await sleep(450);
  placed[edge] = await page.evaluate(`
    (() => {
      const t = document.querySelector('[data-chipsift-ui="toolbar"]');
      const r = t.getBoundingClientRect();
      return {
        edge: t.dataset.edge,
        direction: getComputedStyle(t).flexDirection,
        w: Math.round(r.width),
        h: Math.round(r.height),
        x: Math.round(r.x),
        y: Math.round(r.y),
        inside: r.x >= 0 && r.y >= 0 && r.right <= 1100 && r.bottom <= 900,
      };
    })()
  `);
}
check(placed.left.direction === "column", "on the left the bar stands upright", placed.left.direction);
check(placed.right.direction === "column", "on the right it stands upright too", placed.right.direction);
check(placed.left.w < placed.left.h, "which makes it taller than it is wide", `${placed.left.w}x${placed.left.h}`);
check(placed.top.direction === "row", "on the top it lies flat", placed.top.direction);
check(placed.bottom.direction === "row", "and so it does on the bottom", placed.bottom.direction);
check(Object.values(placed).every((p) => p.edge === undefined || p.inside), "the bar stays on screen at every edge", "");

// Tuning the angle with the wheel is not a thing; the offset is. It should be
// remembered, because it is the visitor's choice of where the bar lives.
const storedConfig = await popup.evaluate(`chrome.storage.local.get("toolbarConfig").then((d) => d.toolbarConfig || null)`);
check(storedConfig?.edge === "bottom", "the chosen edge is saved", JSON.stringify(storedConfig));

/* ------------------------------ 12. closing ------------------------------ */

await press('[data-act="close"]');
await sleep(400);
const closed = await page.evaluate(`
  (() => ({
    stageHidden: document.querySelector('[data-chipsift-ui="inkstage"]')?.hidden ?? null,
    enabled: document.querySelector('[data-chipsift-ui="marks"]')?.dataset.enabled ?? null,
    marks: document.querySelectorAll('[data-chipsift-ui="marks"] [data-mark-id]').length,
  }))()
`);
check(closed.stageHidden === true, "the close control puts the bar away", String(closed.stageHidden));
check(closed.enabled === "false", "and stops the ink layer taking input", String(closed.enabled));
check(closed.marks === 1, "without touching what was drawn", String(closed.marks));

await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
check((await page.evaluate(`window.__pageClicks`)) === 1, "after which the page takes clicks again", String(await page.evaluate(`window.__pageClicks`)));

/* ------------------- 13. with the bar open but no tool ------------------- */

await tell({ type: "open-toolbar" });
await sleep(500);
await tell({ type: "set-tool", tool: null });
await sleep(200);
await click({ x: nearby(box.p2.x + 30), y: nearby(box.p2.y + 8) });
check((await page.evaluate(`window.__pageClicks`)) === 2, "with the bar open but no tool picked, the page still takes clicks");
check(
  (await page.evaluate(`document.querySelector('[data-chipsift-ui="inkstage"]')?.hidden ?? true`)) === false,
  "and the bar stays open",
);

/* --------------------- 14. drawing while scrolled ----------------------- */

await tell({ type: "close-toolbar" });
await page.evaluate(`
  document.body.insertAdjacentHTML("beforeend", '<div id="spacer" style="height:1200px"></div>');
  window.scrollTo(0, 320);
  true
`);
await sleep(400);
await tell({ type: "open-toolbar", tool: "line" });
await sleep(500);

// Fixed viewport points, well inside the window: the point is that page
// coordinates gain the scroll offset, not that a particular paragraph is under
// the cursor.
await drag({ x: left, y: 400 }, { x: right, y: 430 });

const scrolledState = await state();
const lineMark = (scrolledState?.marks || []).find((mark) => mark.tool === "line");
check(Boolean(lineMark), "a line can be drawn while scrolled", String(lineMark?.tool));
check(
  lineMark && Math.abs(lineMark.points[0].y - (320 + 400)) < 3,
  "and it is stored at the page position the cursor was over",
  lineMark ? `stored ${Math.round(lineMark.points[0].y)}, expected ${320 + 400}` : "no line",
);

if (lineMark) await tell({ type: "remove-mark", id: lineMark.id });
await page.evaluate(`
  (() => { document.getElementById("spacer").remove(); window.scrollTo(0, 0); return true; })()
`);
await sleep(400);
check((await state())?.marks?.length === 1, "the page is clean apart from the note before the reload checks");

/* ---------------------- 15. marks survive a reload ---------------------- */

await tell({ type: "set-tool", tool: "shape" });
await sleep(150);
await drag({ x: left, y: nearby(box.p1.y + 6) }, { x: right, y: nearby(box.p1.y + 34) });
await tell({ type: "close-toolbar" });
await sleep(400);

const boxed = await state();
check(boxed?.marks?.length === 2, "a shape is saved before the reload", String(boxed?.marks?.length));
check(
  (boxed?.marks || []).find((m) => m.tool === "shape")?.anchor?.blockPath !== "",
  "and anchored to a paragraph",
  JSON.stringify((boxed?.marks || []).find((m) => m.tool === "shape")?.anchor?.blockPath),
);

await page.call("Page.reload", { ignoreCache: false });
await client.waitFor(page, `document.readyState === "complete"`);
await sleep(1800);

// The body is empty after a reload on this URL, so put the same paragraphs back:
// the saved block path and text are what should bring the marks home.
await page.evaluate(PAGE_HTML);
await sleep(1500);

const afterReload = await state();
check(afterReload?.marks?.length === 2, "both marks are still in storage after a reload", String(afterReload?.marks?.length));

const repainted = await page.evaluate(`
  (() => ({
    rects: document.querySelectorAll('[data-chipsift-ui="marks"] rect[data-mark-id]').length,
    notes: document.querySelectorAll('[data-chipsift-ui="note"]:not([data-draft="true"])').length,
    stageHidden: document.querySelector('[data-chipsift-ui="inkstage"]')?.hidden ?? null,
  }))()
`);
check(repainted.rects === 1, "the box is drawn back onto the page without opening the bar", String(repainted.rects));
check(repainted.notes === 1, "and so is the note", String(repainted.notes));
check(repainted.stageHidden !== false || repainted.stageHidden === null, "without showing the toolbar uninvited", String(repainted.stageHidden));

/* ------------------ 16. a mark follows the block it is on --------------- */

const beforeShift = await page.evaluate(`
  (() => {
    const rect = document.querySelector('[data-chipsift-ui="marks"] rect[data-mark-id]');
    const p = document.getElementById("p1").getBoundingClientRect();
    return { markY: Number(rect.getAttribute("y")), blockY: p.top + window.scrollY };
  })()
`);

await page.evaluate(`
  (() => {
    const banner = document.createElement("div");
    banner.id = "late-banner";
    banner.style.cssText = "height:120px;background:#eee";
    banner.textContent = "Advertisement loaded late";
    document.body.insertBefore(banner, document.body.firstChild);
    return true;
  })()
`);
await sleep(1600);

const afterShift = await page.evaluate(`
  (() => {
    const rect = document.querySelector('[data-chipsift-ui="marks"] rect[data-mark-id]');
    const p = document.getElementById("p1").getBoundingClientRect();
    return {
      markY: Number(rect.getAttribute("y")),
      blockY: p.top + window.scrollY,
      lost: rect.dataset.lost || null,
    };
  })()
`);
const blockMoved = afterShift.blockY - beforeShift.blockY;
const markMoved = afterShift.markY - beforeShift.markY;
check(blockMoved > 100, "the test really did push the article down", `${Math.round(blockMoved)}px`);
check(
  Math.abs(markMoved - blockMoved) < 3,
  "the mark moves with its paragraph",
  `block ${Math.round(blockMoved)}px, mark ${Math.round(markMoved)}px`,
);
check(afterShift.lost === null, "and is not reported as lost", String(afterShift.lost));

/* ---------------- 17. a vanished block is kept, never deleted ----------- */

await page.evaluate(`document.getElementById("p1").remove(); true`);
await sleep(1600);

const afterRemoval = await state();
check(afterRemoval?.marks?.length === 2, "removing the paragraph does not delete the mark", String(afterRemoval?.marks?.length));
check((afterRemoval?.anchor?.marksLost || 0) >= 1, "it is reported as lost instead", String(afterRemoval?.anchor?.marksLost));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] rect[data-mark-id][data-lost="true"]').length`)) === 1,
  "and is still drawn, dimmed, where it was",
);

/* --------------------- 18. removal from the saved list ------------------ */

const boxId = (afterRemoval?.marks || []).find((m) => m.tool === "shape")?.id;
const removed = await tell({ type: "remove-mark", id: boxId });
await sleep(400);
const afterRemove = await state();
check(removed?.ok === true, "the popup can remove a mark", JSON.stringify(removed));
check(afterRemove?.marks?.length === 1, "and it is gone from storage", String(afterRemove?.marks?.length));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] rect[data-mark-id]').length`)) === 0,
  "and from the page",
);

/* -------------------- 18b. shapes and line endings ---------------------- */

// The old Box and Arrow tools became Shape and Line. The shape picker should
// offer the basic set, and either end of a line should be configurable.
await tell({ type: "open-toolbar", tool: "shape" });
await sleep(500);
await press('[data-tool="shape"]');
await sleep(350);

const shapePicker = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    return {
      hidden: p?.hidden ?? null,
      shapes: p?.querySelectorAll('[data-row="shapes"] button').length ?? 0,
      ends: p?.querySelectorAll('[data-row="ends"]').length ?? 0,
      active: p?.querySelector('[data-row="shapes"] button[data-active="true"]')?.dataset.shape ?? null,
    };
  })()
`);
check(shapePicker.hidden === false, "the shape tool opens its own picker", String(shapePicker.hidden));
check(shapePicker.shapes === 9, "it offers the nine basic shapes", String(shapePicker.shapes));
check(shapePicker.ends === 0, "and no line endings, which belong to the line tool", String(shapePicker.ends));
check(shapePicker.active === "rect", "with the rectangle picked first", String(shapePicker.active));

await page.evaluate(
  `document.querySelector('[data-chipsift-ui="inkpanel"] [data-row="shapes"] button[data-shape="star"]').click(); true`,
);
await sleep(300);
const starActive = await page.evaluate(
  `document.querySelector('[data-chipsift-ui="inkpanel"] [data-row="shapes"] button[data-active="true"]')?.dataset.shape ?? null`,
);
check(starActive === "star", "and the star can be chosen", String(starActive));

await drag({ x: 700, y: 380 }, { x: 850, y: 470 });
const withShape = await state();
const starMark = (withShape?.marks || []).find((m) => m.tool === "shape" && m.shape === "star");
check(Boolean(starMark), "dragging stores a star shape", JSON.stringify(starMark?.shape));
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] path[data-mark-id]').length`)) >= 1,
  "and it is drawn back as a path",
);

// Now the line tool and its two ends.
await press('[data-tool="line"]');
await sleep(350);
const endPicker = await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    return {
      rows: p?.querySelectorAll('[data-row="ends"]').length ?? 0,
      start: p?.querySelector('[data-row="ends"][data-which="start"] button[data-active="true"]')?.dataset.end ?? null,
      end: p?.querySelector('[data-row="ends"][data-which="end"] button[data-active="true"]')?.dataset.end ?? null,
    };
  })()
`);
check(endPicker.rows === 2, "the line tool has a picker for each end", String(endPicker.rows));
check(endPicker.start === "none", "a new line starts plain", String(endPicker.start));
check(endPicker.end === "arrow", "and finishes with an arrow", String(endPicker.end));

await page.evaluate(`
  (() => {
    const p = document.querySelector('[data-chipsift-ui="inkpanel"]');
    p.querySelector('[data-row="ends"][data-which="start"] button[data-end="arrow"]').click();
    p.querySelector('[data-row="ends"][data-which="end"] button[data-end="dot"]').click();
    return true;
  })()
`);
await sleep(300);

// Away from the panel, which sits in the middle of the lower half while a
// tool's options are open - a drag started on it belongs to the panel.
await drag({ x: 700, y: 250 }, { x: 850, y: 300 });
const withLine = await state();
const dotLine = (withLine?.marks || []).find((m) => m.tool === "line");
check(
  dotLine?.ends?.start === "arrow" && dotLine?.ends?.end === "dot",
  "both ends are stored the way they were picked",
  JSON.stringify({ ends: dotLine?.ends, marks: (withLine?.marks || []).map((m) => m.tool) }),
);
check(
  (await page.evaluate(`document.querySelectorAll('[data-chipsift-ui="marks"] g[data-mark-id]').length`)) >= 1,
  "and the line is drawn with its heads",
);

if (starMark) await tell({ type: "remove-mark", id: starMark.id });
if (dotLine) await tell({ type: "remove-mark", id: dotLine.id });
await tell({ type: "close-toolbar" });
await sleep(400);
check((await state())?.marks?.length === 1, "the test marks can be cleared away", String((await state())?.marks?.length));

/* ---------------------------- 19. the popup state ---------------------- */

const listed = await popup.evaluate(`
  chrome.tabs.sendMessage(${tabId}, { type: "get-state" }).then((s) => ({
    marks: (s.marks || []).length,
    toolbarOpen: s.toolbarOpen,
    hasStyles: Boolean(s.styles),
    hasHistory: Boolean(s.history),
  })).catch((e) => ({ error: String(e) }))
`);
check(listed?.marks === 1 && listed?.toolbarOpen === false, "the popup sees the real, closed state", JSON.stringify(listed));
check(listed?.hasStyles === true && listed?.hasHistory === true, "including per-tool styles and history depth", JSON.stringify(listed));

const failures = finish();
await client.close();
process.exit(failures === 0 ? 0 : 1);
