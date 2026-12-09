/**
 * The screenshot library, end to end, in a real browser.
 *
 * Explorer-shaped folders, a viewer that steps through a folder, an editor that
 * writes the edited bitmap back, and folder bookkeeping that never loses an
 * image. These are DOM, canvas and storage behaviours; none of them can be
 * checked without the extension loaded.
 *
 * The suite seeds its own library through the popup's storage (the same area the
 * extension uses), then drives the page the way a visitor would: clicks, keys,
 * and real mouse drags on the editor canvas.
 */
import { launch, readExtensionId, reporter, sleep } from "./harness.mjs";

const ID = readExtensionId();
const { check, finish } = reporter("Screenshot library");

const client = await launch();
const popup = await client.open(`chrome-extension://${ID}/popup.html`);
await client.waitFor(popup, `Boolean(globalThis.chrome?.runtime?.id)`);
await sleep(900);

/* ---------------------------------- seed ----------------------------------- */

const SHOTS = [
  { id: "ss_a", title: "TSMC raises capacity guidance", folderId: "default", minutes: 5 },
  { id: "ss_c", title: "Wafer capacity note", folderId: "fd_work", minutes: 40 },
  { id: "ss_b", title: "Memory prices climb again", folderId: "default", minutes: 90 },
  { id: "ss_e", title: "Weekend reading", folderId: "fd_read", minutes: 300 },
  { id: "ss_d", title: "Analyst quote", folderId: "fd_work", minutes: 600 },
  { id: "ss_f", title: "Old folder shot", folderId: "fd_gone", minutes: 900 },
];

const seeded = await popup.evaluate(`
  (async () => {
    const make = (title, bg, fg, lines) => {
      const c = document.createElement("canvas");
      c.width = 640; c.height = 400;
      const x = c.getContext("2d");
      x.fillStyle = bg; x.fillRect(0, 0, 640, 400);
      x.fillStyle = fg;
      x.font = "bold 34px Georgia";
      x.fillText(title, 36, 72);
      x.font = "20px Georgia";
      lines.forEach((line, i) => x.fillText(line, 36, 132 + i * 34));
      return c.toDataURL("image/png");
    };
    const now = Date.now();
    const shots = ${JSON.stringify(SHOTS)}.map((shot) => {
      const created = new Date(now - shot.minutes * 60000).toISOString();
      return {
        id: shot.id,
        title: shot.title,
        url: "https://example.com/" + shot.id,
        mode: "snip",
        folderId: shot.folderId,
        createdAt: created,
        label: created.slice(0, 19).replace("T", " "),
        fileName: "chipsift-" + shot.id + ".png",
        dataUrl: make(shot.title.slice(0, 22), "#0f172a", "#a3e635", ["Seeded for the library test", "Second line"]),
      };
    });
    await chrome.storage.local.set({
      screenshots: shots,
      shotFolders: [
        { id: "fd_work", name: "Work", createdAt: new Date(now - 86400e3).toISOString() },
        { id: "fd_read", name: "Reading", createdAt: new Date(now - 172800e3).toISOString() },
      ],
    });
    return { count: shots.length };
  })()
`);
check(seeded?.count === 6, "the test library is seeded", JSON.stringify(seeded));

const page = await client.open(`chrome-extension://${ID}/library.html`);
await page.call("Page.enable");
await page.call("Emulation.setDeviceMetricsOverride", { width: 1280, height: 860, deviceScaleFactor: 1, mobile: false });
await client.waitFor(page, `document.readyState === "complete"`);
await client.waitFor(page, `document.querySelectorAll(".folderCard").length >= 3`);
await sleep(400);

const readGrid = () =>
  page.evaluate(`
    (() => {
      const folders = [...document.querySelectorAll(".folderCard")].map((card) => ({
        name: card.querySelector(".folderName span")?.textContent,
        count: Number(card.querySelector(".count")?.textContent),
        system: !card.querySelector("[data-rename]"),
        thumbs: card.querySelectorAll(".folderThumbs img").length,
      }));
      const shots = [...document.querySelectorAll(".shotCard")].map((card) => ({
        title: card.querySelector(".shotTitle")?.textContent,
        edited: Boolean(card.querySelector(".badge")),
      }));
      return {
        folders,
        shots,
        crumb: document.getElementById("crumbCurrent")?.textContent,
        rootCrumbHidden: document.querySelector('[data-crumb="root"]')?.hidden,
      };
    })()
  `);

/* ------------------------- 1. the folder view ---------------------------- */

const grid = await readGrid();
check(grid.folders.length === 3, "the library opens on its folders", JSON.stringify(grid.folders.map((f) => f.name)));
check(grid.folders[0]?.name === "Screenshots", "with the default folder first");
check(grid.folders[0]?.count === 3, "the default folder counts shots whose folder is gone", String(grid.folders[0]?.count));
check(grid.folders[1]?.name === "Work" && grid.folders[1]?.count === 2, "named folders keep their counts", `${grid.folders[1]?.name} ${grid.folders[1]?.count}`);
check(grid.folders[2]?.name === "Reading" && grid.folders[2]?.count === 1, "and each is counted separately", `${grid.folders[2]?.name} ${grid.folders[2]?.count}`);
check(grid.folders[0]?.system === true, "the default folder cannot be renamed or deleted");
check(grid.folders[1]?.system === false, "a named folder can");
check(grid.folders[0]?.thumbs === 4, "a folder previews up to four images", String(grid.folders[0]?.thumbs));
check(grid.crumb === "All screenshots", "the crumbs say where we are", String(grid.crumb));

const storedFolders = await popup.evaluate(`chrome.storage.local.get("shotFolders").then((d) => d.shotFolders || [])`);
check(
  storedFolders.length === 2 && !storedFolders.some((folder) => folder.id === "default"),
  "the default folder is virtual, not a stored record",
  JSON.stringify(storedFolders.map((f) => f.id)),
);

// Open the default folder the way a visitor does.
await page.evaluate(`document.querySelector('[data-open="default"]').click(); true`);
await client.waitFor(page, `document.querySelectorAll(".shotCard").length === 3`);
await sleep(300);

const inFolder = await readGrid();
check(inFolder.crumb === "Screenshots", "clicking a folder opens it", String(inFolder.crumb));
check(inFolder.rootCrumbHidden === false, "the way back to the library is shown");
check(
  inFolder.shots.map((s) => s.title).join(" | ") === "TSMC raises capacity guidance | Memory prices climb again | Old folder shot",
  "its screenshots are listed newest first, stale folder included",
  JSON.stringify(inFolder.shots.map((s) => s.title)),
);

/* ---------------------------- 2. the viewer ------------------------------ */

await page.evaluate(`document.querySelector(".shotCard").click(); true`);
await client.waitFor(page, `document.getElementById("viewer").hidden === false`);
await sleep(300);

const viewer = () =>
  page.evaluate(`
    (() => {
      const v = document.getElementById("viewer");
      const img = document.getElementById("viewerImage");
      return {
        open: !v.hidden,
        sub: document.getElementById("viewerSub")?.textContent,
        title: document.getElementById("viewerTitle")?.textContent,
        src: img.getAttribute("src")?.slice(0, 30),
        natural: img.complete ? [img.naturalWidth, img.naturalHeight] : null,
        prevDisabled: document.querySelector('[data-act="prev"]')?.disabled,
        nextDisabled: document.querySelector('[data-act="next"]')?.disabled,
        bodyOverflow: getComputedStyle(document.body).overflow,
      };
    })()
  `);

const first = await viewer();
check(first.open === true, "a shot opens in the viewer");
check(first.title === "TSMC raises capacity guidance", "the viewer names the screenshot", String(first.title));
check(/^1 of 3 · .+ · Screenshots$/.test(first.sub || ""), "with its place in the folder", String(first.sub));
check(first.natural?.[0] === 640 && first.natural?.[1] === 400, "and the stored image itself", JSON.stringify(first.natural));
check(first.prevDisabled === false && first.nextDisabled === false, "both directions are available in a folder with more than one");
check(first.bodyOverflow === "hidden", "the page behind does not scroll");

await page.evaluate(`document.querySelector('[data-act="next"]').click(); true`);
await sleep(250);
const second = await viewer();
check(/^2 of 3/.test(second.sub || ""), "Next moves on", String(second.sub));
check(/Memory prices climb again$/.test(second.sub || ""), "to the next screenshot in the folder", String(second.sub));

await page.evaluate(`document.querySelector('[data-act="next"]').click(); true`);
await sleep(250);
const third = await viewer();
check(/^3 of 3/.test(third.sub || ""), "and again", String(third.sub));

await page.evaluate(`document.querySelector('[data-act="next"]').click(); true`);
await sleep(250);
const wrapped = await viewer();
check(/^1 of 3/.test(wrapped.sub || ""), "wrapping round to the first", String(wrapped.sub));

await page.call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
await page.call("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
await sleep(250);
const keyed = await viewer();
check(/^2 of 3/.test(keyed.sub || ""), "the arrow keys do the same", String(keyed.sub));

await page.call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
await page.call("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
await sleep(250);
check(/^1 of 3/.test((await viewer()).sub || ""), "in both directions");

/* --------------------------- 3. download -------------------------------- */

// Intercept the download click: the point is the filename and the image it
// points at, and a real download would leave a file behind.
await page.evaluate(`
  (() => {
    window.__download = null;
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        window.__download = { name: this.download, href: this.href.slice(0, 30) };
        return;
      }
      return original.call(this);
    };
    return true;
  })()
`);
await page.evaluate(`document.querySelector('[data-act="download"]').click(); true`);
await sleep(300);
const download = await page.evaluate(`window.__download`);
check(download?.name === "chipsift-ss_a.png", "Download uses the stored filename", String(download?.name));
check(download?.href?.startsWith("data:image/png"), "and the saved image, not the page", String(download?.href));

/* --------------------------- 4. editing --------------------------------- */

await page.evaluate(`document.querySelector('[data-act="edit"]').click(); true`);
await client.waitFor(page, `document.getElementById("viewerCanvas").hidden === false`);
await sleep(400);

const editState = await page.evaluate(`
  (() => {
    const canvas = document.getElementById("viewerCanvas");
    const r = canvas.getBoundingClientRect();
    return {
      imageHidden: document.getElementById("viewerImage").hidden,
      barShown: !document.getElementById("editBar").hidden,
      dims: [canvas.width, canvas.height],
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      cropDisabled: document.querySelector('[data-act="crop-apply"]').disabled,
      saveDisabled: document.querySelector('[data-act="save-edit"]').disabled,
    };
  })()
`);
check(editState.imageHidden === true && editState.barShown === true, "Edit swaps the image for a canvas with its own bar");
check(editState.dims?.[0] === 640 && editState.dims?.[1] === 400, "at the image's own size", JSON.stringify(editState.dims));
check(editState.cropDisabled === true && editState.saveDisabled === true, "with nothing to save until something changes");

// Drag a crop across the middle half of the canvas with real mouse input.
const box = editState.rect;
const from = { x: box.x + box.w * 0.25, y: box.y + box.h * 0.25 };
const to = { x: box.x + box.w * 0.75, y: box.y + box.h * 0.75 };
await page.call("Input.dispatchMouseEvent", { type: "mousePressed", x: from.x, y: from.y, button: "left", buttons: 1, clickCount: 1 });
for (let i = 1; i <= 8; i += 1) {
  await page.call("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: from.x + ((to.x - from.x) * i) / 8,
    y: from.y + ((to.y - from.y) * i) / 8,
    button: "left",
    buttons: 1,
  });
}
await page.call("Input.dispatchMouseEvent", { type: "mouseReleased", x: to.x, y: to.y, button: "left", buttons: 0, clickCount: 1 });
await sleep(300);

const cropped = await page.evaluate(`
  (() => {
    const crop = document.querySelector('[data-act="crop-apply"]');
    const save = document.querySelector('[data-act="save-edit"]');
    return { cropDisabled: crop.disabled, saveDisabled: save.disabled, hint: document.getElementById("viewerHint")?.textContent };
  })()
`);
check(cropped.cropDisabled === false, "dragging on the image arms the crop");
check(cropped.saveDisabled === false, "and marks the edit as a change", String(cropped.hint));

await page.evaluate(`document.querySelector('[data-act="crop-apply"]').click(); true`);
await sleep(300);
const afterCrop = await page.evaluate(`(() => { const c = document.getElementById("viewerCanvas"); return [c.width, c.height]; })()`);
check(Math.abs(afterCrop[0] - 320) <= 4 && Math.abs(afterCrop[1] - 200) <= 4, "Crop keeps the dragged rectangle", JSON.stringify(afterCrop));

await page.evaluate(`document.querySelector('[data-act="rotate-right"]').click(); true`);
await sleep(300);
const afterRotate = await page.evaluate(`(() => { const c = document.getElementById("viewerCanvas"); return [c.width, c.height]; })()`);
check(afterRotate[0] === afterCrop[1] && afterRotate[1] === afterCrop[0], "Rotate swaps the sides", JSON.stringify(afterRotate));

await page.evaluate(`document.querySelector('[data-act="save-edit"]').click(); true`);
await client.waitFor(page, `document.getElementById("viewerImage").hidden === false`);
await client.waitFor(page, `Boolean(document.querySelector("#toast [data-show='true']"))`);
await sleep(300);

const afterSave = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => {
    const shot = (d.screenshots || []).find((s) => s.id === "ss_a");
    const url = shot?.dataUrl || "";
    const comma = url.indexOf(",");
    const bin = atob(url.slice(comma + 1, comma + 40));
    return {
      count: (d.screenshots || []).length,
      id: shot?.id,
      folderId: shot?.folderId,
      editedAt: shot?.editedAt || null,
      fileName: shot?.fileName,
      dims: [(bin.charCodeAt(16) << 24) | (bin.charCodeAt(17) << 16) | (bin.charCodeAt(18) << 8) | bin.charCodeAt(19),
             (bin.charCodeAt(20) << 24) | (bin.charCodeAt(21) << 16) | (bin.charCodeAt(22) << 8) | bin.charCodeAt(23)],
    };
  })
`);
check(afterSave.count === 6, "saving an edit replaces the image, it does not add one", String(afterSave.count));
check(afterSave.id === "ss_a" && afterSave.fileName === "chipsift-ss_a.png", "the record keeps its id and filename");
check(afterSave.folderId === "default", "and its folder", String(afterSave.folderId));
check(afterSave.editedAt !== null, "and is marked as edited");
check(
  Math.abs(afterSave.dims[0] - afterRotate[0]) <= 2 && Math.abs(afterSave.dims[1] - afterRotate[1]) <= 2,
  "the stored bitmap is what was on the canvas",
  JSON.stringify(afterSave.dims),
);

const savedToast = await page.evaluate(`
  (() => {
    const t = document.getElementById("toast");
    return {
      show: t?.dataset.show,
      text: document.getElementById("toastText")?.textContent,
      action: document.getElementById("toastAction")?.hidden ? null : document.getElementById("toastAction")?.textContent,
    };
  })()
`);
check(savedToast.show === "true", "saving an edit gets a receipt");
check(/saved to screenshots/i.test(savedToast.text || ""), "naming the folder", String(savedToast.text));
check(savedToast.action === "Show folder", "with a way to go there", String(savedToast.action));

// Close the viewer: the grid should now show the edited badge.
await page.evaluate(`document.querySelector('[data-act="close"]').click(); true`);
await sleep(400);
const editedGrid = await readGrid();
check(editedGrid.shots[0]?.edited === true, "the edited shot is marked in the folder");

/* --------------------------- 5. moving ---------------------------------- */

await page.evaluate(`document.querySelector(".shotCard").click(); true`);
await client.waitFor(page, `document.getElementById("viewer").hidden === false`);
await sleep(300);
await page.evaluate(`document.querySelector('[data-act="move"]').click(); true`);
await client.waitFor(page, `document.getElementById("dialog").hidden === false`);
const moveDialog = await page.evaluate(`
  (() => ({
    title: document.getElementById("dialogTitle")?.textContent,
    folders: [...document.querySelectorAll("#dialogBody .dialogList button")].map((b) => b.querySelector("span")?.textContent),
    current: [...document.querySelectorAll("#dialogBody .dialogList button")].filter((b) => b.dataset.active === "true").map((b) => b.querySelector("span")?.textContent),
  }))()
`);
check(moveDialog.title === "Move to folder", "Move asks where", String(moveDialog.title));
check(moveDialog.folders.join(" | ") === "Screenshots | Work | Reading", "listing every folder", JSON.stringify(moveDialog.folders));
check(moveDialog.current?.[0] === "Screenshots", "with the current one marked", JSON.stringify(moveDialog.current));

await page.evaluate(`[...document.querySelectorAll("#dialogBody .dialogList button")].find((b) => b.querySelector("span").textContent === "Work").click(); true`);
await client.waitFor(page, `/Moved to Work/.test(document.getElementById("toastText")?.textContent || "")`);
await sleep(200);
const movedShot = await popup.evaluate(`
  chrome.storage.local.get("screenshots").then((d) => {
    const shot = (d.screenshots || []).find((s) => s.id === "ss_a");
    return { folderId: shot?.folderId, count: (d.screenshots || []).length };
  })
`);
check(movedShot.folderId === "fd_work", "choosing a folder moves the screenshot", String(movedShot.folderId));
check(movedShot.count === 6, "without copying it", String(movedShot.count));
check(/Moved to Work/.test((await page.evaluate(`document.getElementById("toastText")?.textContent`)) || ""), "and says so");
check(/· Work$/.test((await page.evaluate(`document.getElementById("viewerSub")?.textContent`)) || ""), "the viewer updates its folder");

await page.evaluate(`document.querySelector('[data-act="close"]').click(); true`);
await sleep(400);
const recounted = await readGrid();
check(recounted.folders[0]?.count === 2 && recounted.folders[1]?.count === 3, "both folder counts follow the move", JSON.stringify(recounted.folders.map((f) => f.count)));
check(recounted.folders[0]?.name === "Screenshots" && recounted.folders[1]?.name === "Work", "and the folders keep their order");

/* ------------------------ 6. creating a folder -------------------------- */

const folderCountBefore = await popup.evaluate(`chrome.storage.local.get("shotFolders").then((d) => (d.shotFolders || []).length)`);
await page.evaluate(`document.getElementById("newFolder").click(); true`);
await client.waitFor(page, `document.getElementById("dialog").hidden === false`);
const newDialog = await page.evaluate(`
  (() => ({
    title: document.getElementById("dialogTitle")?.textContent,
    hasInput: Boolean(document.querySelector("#dialogBody input")),
    ok: document.getElementById("dialogOk")?.textContent,
  }))()
`);
check(newDialog.title === "New folder", "New folder asks for a name", String(newDialog.title));
check(newDialog.hasInput === true, "with a text field");
check(newDialog.ok === "Create", "and a Create button", String(newDialog.ok));

await page.evaluate(`
  (() => {
    const input = document.querySelector("#dialogBody input");
    input.value = "Policy";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()
`);
await page.evaluate(`document.getElementById("dialogOk").click(); true`);
await sleep(900);

const created = await page.evaluate(`
  (() => ({
    dialogHidden: document.getElementById("dialog").hidden,
    folders: [...document.querySelectorAll(".folderCard")].map((card) => ({
      name: card.querySelector(".folderName span")?.textContent,
      count: Number(card.querySelector(".count")?.textContent),
    })),
    toast: document.getElementById("toastText")?.textContent,
  }))()
`);
check(created.dialogHidden === true, "the dialog closes on Create");
check(created.folders.some((f) => f.name === "Policy" && f.count === 0), "the new folder joins the grid", JSON.stringify(created.folders));
check(/Policy/.test(created.toast || ""), "with a receipt", String(created.toast));

const folderCountAfter = await popup.evaluate(`chrome.storage.local.get("shotFolders").then((d) => (d.shotFolders || []).length)`);
check(folderCountAfter === folderCountBefore + 1, "and is stored once", `${folderCountBefore} -> ${folderCountAfter}`);

// A folder name that is only spaces is not a folder.
await page.evaluate(`document.getElementById("newFolder").click(); true`);
await sleep(300);
await page.evaluate(`
  (() => {
    const input = document.querySelector("#dialogBody input");
    input.value = "   ";
    return true;
  })()
`);
await page.evaluate(`document.getElementById("dialogOk").click(); true`);
await sleep(300);
const blank = await page.evaluate(`
  (() => ({ dialogHidden: document.getElementById("dialog").hidden, count: document.querySelectorAll(".folderCard").length }))()
`);
check(blank.dialogHidden === false, "a blank name leaves the dialog open");
check(blank.count === 4, "and creates nothing", String(blank.count));
await page.evaluate(`document.querySelector('[data-dialog="cancel"]').click(); true`);
await sleep(200);

/* ------------------------- 7. rename and delete ------------------------- */

await page.evaluate(`[...document.querySelectorAll(".folderCard")].find((card) => card.querySelector(".folderName span").textContent === "Policy").querySelector("[data-rename]").click(); true`);
await client.waitFor(page, `document.getElementById("dialog").hidden === false`);
const renameValue = await page.evaluate(`document.querySelector("#dialogBody input")?.value`);
check(renameValue === "Policy", "Rename opens with the current name", String(renameValue));
await page.evaluate(`
  (() => {
    const input = document.querySelector("#dialogBody input");
    input.value = "Chip policy";
    return true;
  })()
`);
await page.evaluate(`document.getElementById("dialogOk").click(); true`);
await sleep(900);
const renamed = await page.evaluate(`[...document.querySelectorAll(".folderName span")].map((s) => s.textContent)`);
check(renamed.includes("Chip policy") && !renamed.includes("Policy"), "the folder takes the new name", JSON.stringify(renamed));

const totalBeforeDelete = await popup.evaluate(`chrome.storage.local.get("screenshots").then((d) => (d.screenshots || []).length)`);
const workId = await popup.evaluate(`chrome.storage.local.get("shotFolders").then((d) => (d.shotFolders || []).find((f) => f.name === "Work")?.id || null)`);
check(Boolean(workId), "the folder had an id", String(workId));
await page.evaluate(`document.querySelector('[data-remove-folder="${workId}"]').click(); true`);
await client.waitFor(page, `document.getElementById("dialog").hidden === false`);
const deleteDialog = await page.evaluate(`
  (() => ({
    title: document.getElementById("dialogTitle")?.textContent,
    text: document.getElementById("dialogText")?.textContent,
    ok: document.getElementById("dialogOk")?.textContent,
  }))()
`);
check(/Delete "Work"/.test(deleteDialog.title || ""), "Delete names the folder", String(deleteDialog.title));
check(/3 screenshots will move to Screenshots, not be deleted/.test(deleteDialog.text || ""), "and says the images are kept", String(deleteDialog.text));
check(deleteDialog.ok === "Delete folder", "the confirm button is explicit", String(deleteDialog.ok));

await page.evaluate(`document.getElementById("dialogOk").click(); true`);
await client.waitFor(page, `Number(document.querySelector(".folderCard .count")?.textContent) === 5`);
await sleep(200);
const afterDelete = await popup.evaluate(`
  chrome.storage.local.get(["screenshots", "shotFolders"]).then((d) => ({
    count: (d.screenshots || []).length,
    folders: (d.shotFolders || []).map((f) => f.name),
    workShots: (d.screenshots || []).filter((s) => s.folderId === ${JSON.stringify(workId)}).length,
  }))
`);
check(afterDelete.count === totalBeforeDelete, "deleting a folder loses no screenshots", `${totalBeforeDelete} -> ${afterDelete.count}`);
check(afterDelete.workShots === 0, "its screenshots no longer point at it", String(afterDelete.workShots));
check(!afterDelete.folders.includes("Work"), "and the folder is gone", JSON.stringify(afterDelete.folders));

const afterDeleteGrid = await readGrid();
check(afterDeleteGrid.folders[0]?.count === 5, "they moved to the default folder", JSON.stringify(afterDeleteGrid.folders));
check(afterDeleteGrid.folders[1]?.name === "Reading", "other folders are untouched", JSON.stringify(afterDeleteGrid.folders.map((f) => f.name)));

/* --------------------------- 8. toast lifetime -------------------------- */

await sleep(3300);
const quiet = await page.evaluate(`
  (() => { const t = document.getElementById("toast"); return { show: t?.dataset.show, actionHidden: document.getElementById("toastAction")?.hidden }; })()
`);
check(quiet.show === "false", "the receipt clears itself after about three seconds", String(quiet.show));
check(quiet.actionHidden === true, "taking its action with it");

/* ------------------------- 9. opening from the popup -------------------- */

// Close the page we have been driving, then ask the worker to open the library
// the way the popup's button does.
const targets = await client.send("Target.getTargets");
const libraryTarget = targets.targetInfos.find((info) => info.url.includes("/library.html"));
if (libraryTarget) await client.send("Target.closeTarget", { targetId: libraryTarget.targetId });
await sleep(600);
const opened = await popup.evaluate(`chrome.runtime.sendMessage({ type: "open-library" })`);
check(opened?.ok === true && opened?.reused === false, "the popup can open the library", JSON.stringify(opened));

// The tab exists as soon as it is created, but its URL is committed a moment
// later, so wait before asking for it again.
let reused = null;
for (let attempt = 0; attempt < 30 && !reused; attempt += 1) {
  reused = await popup.evaluate(`
    chrome.tabs.query({}).then((tabs) => tabs.filter((tab) => (tab.url || "").includes("/library.html")).length)
  `);
  if (reused > 0) break;
  await sleep(200);
}
check(reused === 1, "opening it creates one library tab", String(reused));

const again = await popup.evaluate(`chrome.runtime.sendMessage({ type: "open-library" })`);
check(again?.ok === true && again?.reused === true, "and brings the same tab back instead of stacking copies", JSON.stringify(again));

const failures = finish();
await client.close();
process.exit(failures === 0 ? 0 : 1);
