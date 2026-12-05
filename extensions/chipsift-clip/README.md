# ChipSift Clips

A browser extension that marks up the web like a newspaper: highlight any page,
write a note against the passage, and find both again next time you visit.
Screenshots taken through it are kept on the device and listed in ChipSift's own
Saved panel, so a clipped article survives the article itself being deleted.

Loaded unpacked. No store listing, and no paid service behind it.

## Install

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
2. Turn on **Developer mode**.
3. Choose **Load unpacked** and pick this folder (`extensions/chipsift-clip`).
4. Pin "ChipSift Clips" to the toolbar.

The extension's id is fixed by the `key` field in `manifest.json`, so it is the
same on every machine. The site relies on that: `src/lib/extensionBridge.js`
names this id to read the screenshot list for the Saved panel.

## What it does

**Highlighting.** Select text, then pick a colour in the popup, or press `Alt+H`
for the last colour used. Marks are painted with the CSS Custom Highlight API,
which styles text ranges without wrapping them in elements, so nothing is added
to the page and nothing has to be undone.

**Notes.** Write a note while text is selected and it is attached to that
passage. A note written immediately after highlighting keeps the highlighted
passage even though highlighting clears the selection.

**Finding things again.** A highlight is stored as its text plus ~32 characters
either side and the block it was in, not as a character offset. On return the page
is searched for the text and the copy whose neighbours match wins. This is why a
mark survives a reload, an advert loading late, or a paragraph moving.

**When the text goes away.** If a publisher rewrites a paragraph, the popup says
the passage is no longer on the page and marks that item. The record is kept, not
deleted, so the highlight returns if the wording comes back.

**Screenshots.** The popup's `Screenshot` button captures the visible tab; `Shots`
holds them with download and delete. They live in `chrome.storage.local` with the
`unlimitedStorage` permission, capped at `MAX_SCREENSHOTS` (60), and never leave
the device. ChipSift's Saved panel lists them through a read-only door.

`Capture full page` uses `chrome.debugger`, which is more invasive, so it only
runs when explicitly asked and needs the page to allow it.

## Privacy

Everything is stored locally in the browser profile. The only network traffic is
the page load itself. The site may read the screenshot list (titles, dates and
images) so it can display them in the Saved panel; it cannot delete or alter
anything, and no other site is allowed to ask at all (`externally_connectable`).

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | MV3 manifest, permissions, fixed `key` for a stable id |
| `background.js` | Screenshot naming, storage and cap; the site's read-only door |
| `content.js` | Paints highlights, answers the popup, keeps the popup's "This page" list in step |
| `lib/anchors.js` | Describing a selection and finding it again |
| `content.css` | Highlight colours and the confirmation toast |
| `popup.html/.css/.js` | The popup: Clip, This page, Shots |

## Tests

```bash
node scripts/ext-tests/run.mjs        # all suites
node scripts/ext-tests/run.mjs bridge # one suite
```

Each suite launches its own headless Chromium browser with the extension loaded
and drives it over the DevTools protocol. They need a deployed site for the
bridge and Saved-panel suites, because those use the real origin.

Two limits are worth stating plainly:

- Headless cannot open a real browser popup over a page, so the `This page` view
  is rendered by calling the popup's own renderer with real record shapes rather
  than through a click.
- `Capture full page` via `chrome.debugger` cannot be verified headlessly and
  needs a manual check in a normal browser window.

## Known limitations

- Screenshots are per-device. They are not uploaded, so they do not follow an
  account to another computer. Adding that needs object storage (Cloudflare R2),
  which is a separate decision.
- Highlights are per-browser for the same reason: they live in extension
  storage, not in the account.
- Pages that render text into canvases, or that use a shadow DOM the walker does
  not enter, cannot be highlighted.
