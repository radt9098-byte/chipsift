# ChipSift Clips

A browser extension that marks up the web like a whiteboard: put a floating palette on any
page, draw and write on it, highlight passages, and take a croppable screenshot. Everything
comes back on the next visit. Screenshots are kept on the device, and ChipSift's site copies
them into a folder library in its Saved panel, so a clipped article survives the article
itself being deleted - or the extension being uninstalled.

Loaded unpacked. No store listing, and no paid service behind it.

## Install

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick this folder (`extensions/chipsift-clip`).
4. Pin "ChipSift Clips" to the toolbar.

The extension's id is fixed by the `key` field in `manifest.json`, so it is the
same on every machine. The site relies on that: `src/lib/extensionBridge.js`
names this id to read the screenshot list for the Saved panel.

After pulling a change to this folder, press the reload arrow on the extension's
card in `edge://extensions` (or `chrome://extensions`), then reload the tab you
were testing. Content scripts are not hot-swapped.

## What it does

The popup offers two actions and nothing else.

**Screenshot.** Freezes the tab, dims it, and lets you drag a box. The crop
behaves like Snipping Tool: drag any corner, the readout shows the size as you
go, `Enter` saves, `Esc` cancels, and the Save/Cancel buttons sit clear of the
selection. The image is stored in `chrome.storage.local` (capped at
`MAX_SCREENSHOTS`, 60) and listed under **Saved**, with download and delete. It
never leaves the device.

The capture is taken by the page, not by the popup: the page hides its toolbar,
waits two animation frames for a repaint, and only then asks the worker for
`captureVisibleTab`. Doing it the other way round froze the extension's own bar
into every clip, which was a real bug and is now covered by a pixel test.

**Mark up this page.** Puts a floating toolbar on the page. Drag it anywhere, or
set its edge from the popup's **Toolbar** panel.

- Nine tools: pen, pencil, crayon, marker, highlighter, arrow, box, text, eraser.
- The round chip after the tools shows the colour you are drawing with. Click it
  for size, colour and opacity - the palette is one visible click away, not
  hidden behind a second tap on a tool. The `+` swatch opens the system colour
  picker, and each tool keeps its own colour.
- Parked on the left or right the bar stands upright, so the article keeps its
  width. On the top or bottom it lies flat.
- Tapping a tool picks it and pops it out of the row. Tapping it again opens the
  same options panel, so both routes reach the settings.
- The picked tool's marker glides to it instead of blinking out in one place and
  in again in another, and the options panel grows out of the edge the bar is
  parked on and cross-fades when it changes tool. Reduced-motion settings turn
  all of that off and leave the states.
- Each tool keeps its own style. Pick a fat red crayon once and it stays that way.
- Text boxes start with **no background**, so the page shows through. A
  background colour is offered, not imposed.
- Undo and redo cover drawings and text boxes. `Esc` or the X puts the bar away;
  marks stay on the page.
- `Alt+H` opens the bar with the highlighter already picked.

Drawings are kept in one overlay element that is click-through except while a
tool is picked, so a page with a hundred old marks still reads and scrolls
normally. Nothing is injected into the article itself.

A drawing belongs to the block of text it was made on: its paragraph path, the
block's rectangle and the start of its text are saved. When the article shifts
because an advert loaded, the block is found again and every mark on it moves by
the same amount. If a paragraph is rewritten or removed the mark stays where it
was, is drawn dimmed, and is reported as lost - never deleted.

**Highlighting** is a tool, not a separate flow. Pick the highlighter and drag
over text, which is how a highlighter actually behaves. The drag goes through the
same pointer handling as a pen stroke - it has to, or there is only a single
point and no range can be built from it. Marks are painted with the CSS Custom
Highlight API, which styles text ranges without wrapping them in elements, so
nothing is added to the page and nothing has to be undone. The colour is chosen
on the page or in the popup's Toolbar panel; both set the same stored preference.

**Finding things again.** A highlight is stored as its text plus ~32 characters
either side and the block it was in, not as a character offset. On return the page
is searched for the text and the copy whose neighbours match wins. This is why a
mark survives a reload, an advert loading late, or a paragraph moving.

**When the text goes away.** If a publisher rewrites a paragraph, the popup says
the passage is no longer on the page and marks that item, and keeps the record so
the highlight returns if the wording comes back.

**What is saved.** The **This page** tab lists everything on the current page -
highlights and drawings together, oldest first, each with a remove control. The
**Saved** tab lists screenshots. Both are inside the popup; nothing is added to
the site.

## Privacy

Everything is stored locally in the browser profile. The only network traffic is
the page load itself. The site may read the screenshot list and folder names so it
can copy them into its own library in the Saved panel; it cannot delete or alter anything,
and no other site is allowed to ask at all (`externally_connectable`).

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | MV3 manifest, permissions, fixed `key` for a stable id |
| `background.js` | Screenshot naming, storage and cap, folders; `capture-visible`; the site's read-only door; `Alt+H` |
| `content.js` | Owns the page's saved data: highlights, drawings, history, the message bridge, saving a snip |
| `lib/anchors.js` | Describing a selection and finding it again; the block anchors drawings follow |
| `lib/overlay.js` | The ink engine: tools, per-tool styles, smoothing, hit-testing, text boxes, anchor drift |
| `lib/toolbar.js` | The floating bar: drag, edge snap, upright-on-the-sides, tool panel, toolbar settings, undo/redo |
| `lib/snip.js` | The freeze-frame crop: dimmed bands, selection, size readout, Save/Cancel/Esc/Enter |
| `lib/folderpick.js` | The save picker: choose or create the folder before the image is stored |
| `content.css` | Highlight colours, toast, ink layers, toolbar and panel, snip overlay |
| `popup.html/.css/.js` | The popup: Clip, This page, Saved |

## Tests

```bash
node scripts/ext-tests/run.mjs        # all suites
node scripts/ext-tests/run.mjs snip   # one suite
```

Each suite launches its own headless Chromium browser with the extension loaded
and drives it over the DevTools protocol. They need Chrome or Edge installed. The
`bridge` and `saved-panel` suites need the deployed site, because those use the
real origin.

`marks.mjs` drives the drawing layer with real mouse input rather than synthetic
events, because the thing being tested is whether a capture-phase listener in the
isolated world receives pointer events at all - and whether it correctly *stops*
receiving the ones aimed at the toolbar. `snip.mjs` serves a page with four known
quadrant colours and checks the frozen image and the finished crop pixel by pixel.

Worth stating plainly:

- Headless cannot open a real browser popup over a page, so the **This page** and
  **Saved** views are rendered by calling the popup's own renderer with real
  record shapes rather than through a click.
- Whether drawing *feels* right - stroke smoothness, how the pen tracks a mouse,
  text box placement against a paragraph - is a judgement no headless run can
  make. That needs a look in a normal window.
- Full-page capture is deliberately absent. It would need the `debugger`
  permission, which is more invasive than a screenshot button should be.

## Known limitations

- Screenshots are per-device. They are not uploaded, so they do not follow an
  account to another computer. Adding that needs object storage (Cloudflare R2),
  which is a separate decision.
- Highlights are per-browser for the same reason: they live in extension
  storage, not in the account.
- Pages that render text into canvases, or that use a shadow DOM the walker does
  not enter, cannot be highlighted.
- A mark drawn in a margin or gap between paragraphs has no block to follow, so
  it stays at the page position where it was drawn. Marks inside a paragraph
  follow it.
- Drawing over a page that hosts its own full-screen overlay (a modal viewer, a
  video player) paints underneath it, because the plate is one fixed layer at the
  bottom of the page's stacking order for content it does not own.
- Pages that use `!important` rules on `button` or `svg` are defended against -
  there is a test that serves exactly such a page - but a site that targeted
  `[data-chipsift-ui]` by name could still override the bar's own styling.
