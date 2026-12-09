import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { SECTION_BY_ID, accentFor } from "../lib/sections.js";
import { relativeTime } from "../lib/format.js";
import { FOLDER_COLORS } from "../lib/folders.js";
import { listScreenshots } from "../lib/extensionBridge.js";
import { Icon } from "./Icon.jsx";

/**
 * Folders for the Saved panel.
 *
 * Two levels, deliberately: a row of folder pills to filter by, and a move
 * control on each item. Anything more elaborate - drag and drop, nesting - is
 * easy to add later but would get in the way at this size.
 */
function FolderBar({ folders, counts, active, onSelect, onCreate }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");

  const submit = () => {
    const trimmed = name.trim();
    if (trimmed) onCreate(trimmed);
    setName("");
    setAdding(false);
  };

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  return (
    <div className="border-b border-slate-200 px-3 py-2 dark:border-white/10">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelect(null)}
          aria-pressed={active === null}
          className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${
            active === null
              ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
              : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
          }`}
        >
          All <span className="font-normal opacity-60">{total}</span>
        </button>

        {folders.map((folder) => (
          <span key={folder.id} className="inline-flex">
            <button
              type="button"
              onClick={() => onSelect(folder.id)}
              aria-pressed={active === folder.id}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition ${
                active === folder.id
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${FOLDER_COLORS[folder.color] || FOLDER_COLORS.lime}`} />
              {folder.name}
              <span className="font-normal opacity-60">{counts[folder.id] || 0}</span>
            </button>
          </span>
        ))}

        {adding ? (
          <span className="inline-flex items-center gap-1">
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submit();
                if (event.key === "Escape") {
                  setName("");
                  setAdding(false);
                }
              }}
              maxLength={40}
              placeholder="Folder name"
              aria-label="New folder name"
              className="w-28 rounded-full border border-slate-300 bg-white px-2.5 py-1 text-[11.5px] text-slate-900 outline-none focus:border-cyan-500 dark:border-white/20 dark:bg-white/5 dark:text-white"
            />
            <button
              type="button"
              onClick={submit}
              className="rounded-full bg-lime-500 px-2 py-1 text-[11px] font-bold text-slate-900"
            >
              Add
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="rounded-full border border-dashed border-slate-300 px-2.5 py-1 text-[11.5px] font-semibold text-slate-500 transition hover:border-slate-400 hover:text-slate-800 dark:border-white/20 dark:text-slate-400 dark:hover:text-white"
          >
            + Folder
          </button>
        )}
      </div>
    </div>
  );
}

/** "Move to" select shown on each saved item. */
function FolderPicker({ folders, current, onChange }) {
  return (
    <select
      value={current || ""}
      onChange={(event) => onChange(event.target.value || null)}
      aria-label="Move to folder"
      className="mt-1 max-w-full rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600 outline-none focus:border-cyan-500 dark:border-white/15 dark:bg-white/5 dark:text-slate-300"
    >
      <option value="">Unfiled</option>
      {folders.map((folder) => (
        <option key={folder.id} value={folder.id}>
          {folder.name}
        </option>
      ))}
    </select>
  );
}

/** Slide-over panel listing everything the visitor saved. */
export function SavedPanel({
  open,
  onClose,
  items,
  onRemove,
  onClear,
  auth,
  syncing,
  syncError,
  healthByUrl = {},
  checking = false,
  onRecheck,
  folders = [],
  folderOf,
  folderCounts = {},
  onCreateFolder,
  onMoveToFolder,
  onDeleteFolder,
}) {
  const [activeFolder, setActiveFolder] = useState(null);
  const [shots, setShots] = useState([]);

  // Screenshots are owned by the extension, not this page. A web page cannot
  // read another extension's storage, so the extension exposes a read-only door
  // and we ask through it. If it is not installed the list is simply empty.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const load = () =>
      listScreenshots().then((shots) => {
        if (!cancelled) setShots(shots);
      });
    load();
    // A visitor often clips a page, switches back to this tab, and reopens the
    // panel. Refreshing on focus keeps the list current without polling.
    window.addEventListener("focus", load);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", load);
    };
  }, [open]);

  const visible = useMemo(() => {
    if (!activeFolder) return items;
    return items.filter((item) => (folderOf ? folderOf(item.id) : null) === activeFolder);
  }, [items, activeFolder, folderOf]);

  if (!open) return null;

  const goneCount = items.filter((item) => healthByUrl[item.id] === "gone").length;
  const activeFolderName = folders.find((folder) => folder.id === activeFolder)?.name;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Saved stories">
      <button type="button" className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" aria-label="Close saved list" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div>
            <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">Saved for later</h2>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              {syncing
                ? "Syncing with your account…"
                : auth?.user
                  ? `${items.length} item${items.length === 1 ? "" : "s"} · synced to ${auth.user.email}`
                  : items.length
                    ? `${items.length} item${items.length === 1 ? "" : "s"} stored in this browser`
                    : "Stored in this browser only"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {items.length ? (
              <button
                type="button"
                onClick={onClear}
                className="rounded-full px-2.5 py-1 text-[11.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-white/5 dark:hover:text-rose-300"
              >
                Clear all
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/5 dark:hover:text-white"
              aria-label="Close"
            >
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </header>

        <Link
          to="/saved"
          onClick={onClose}
          className="flex items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 text-[12px] font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
        >
          <span className="flex items-center gap-2">
            <Icon name="image" className="h-3.5 w-3.5 text-cyan-500" />
            Screenshot library
          </span>
          <span className="flex items-center gap-1 text-[11px] font-medium text-slate-400 dark:text-slate-500">
            Folders, viewer, backup
            <Icon name="chevron-right" className="h-2.5 w-2.5" />
          </span>
        </Link>

        <FolderBar
          folders={folders}
          counts={folderCounts}
          active={activeFolder}
          onSelect={setActiveFolder}
          onCreate={(name) => onCreateFolder?.(name)}
        />

        <div className="flex-1 overflow-y-auto p-3">
          {goneCount > 0 && !activeFolder ? (
            <div
              role="status"
              className="mb-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11.5px] leading-relaxed text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
            >
              <strong className="font-semibold">
                {goneCount} saved {goneCount === 1 ? "link no longer" : "links no longer"} available.
              </strong>{" "}
              The page was removed or moved by its publisher. {goneCount === 1 ? "It is" : "They are"} still
              listed below and {goneCount === 1 ? "has" : "have"} not been deleted.
            </div>
          ) : null}

          {visible.length === 0 ? (
            <div className="mt-16 flex flex-col items-center gap-2 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/5">
                <Icon name="bookmark" className="h-5 w-5" />
              </span>
              <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">
                {activeFolder ? `Nothing in ${activeFolderName || "this folder"}` : "Nothing saved yet"}
              </p>
              <p className="max-w-[16rem] text-[12.5px] text-slate-500 dark:text-slate-400">
                {activeFolder
                  ? "Use the folder menu on any saved item to move it here."
                  : "Tap the bookmark icon on any story, repository or course to keep it here."}
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {visible.map((item) => {
                const accent = accentFor(item.section);
                const section = SECTION_BY_ID[item.section];
                const missing = healthByUrl[item.id] === "gone";
                return (
                  <li
                    key={item.id}
                    className={`group flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                      missing
                        ? "border-amber-300/60 bg-amber-50/40 dark:border-amber-400/25 dark:bg-amber-400/[0.04]"
                        : "border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20"
                    }`}
                  >
                    <span className={`mt-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${accent.chip}`}>
                      {section?.short || "Item"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        <span
                          className={`clamp-2 block text-[12.5px] font-semibold leading-snug ${
                            missing ? "text-slate-500 dark:text-slate-400" : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">
                          {item.source}
                          {item.publishedAt ? ` · ${relativeTime(item.publishedAt)}` : ""}
                        </span>
                      </a>
                      {missing ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
                          <Icon name="alert" className="h-2.5 w-2.5" />
                          Page no longer available
                        </span>
                      ) : null}
                      {folders.length ? (
                        <FolderPicker
                          folders={folders}
                          current={folderOf ? folderOf(item.id) : null}
                          onChange={(folderId) => onMoveToFolder?.(item.id, folderId)}
                        />
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="mt-0.5 rounded-full p-1 text-slate-300 transition hover:bg-slate-100 hover:text-rose-600 dark:text-slate-600 dark:hover:bg-white/5 dark:hover:text-rose-300"
                      aria-label={`Remove ${item.title} from saved`}
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {shots.length ? (
            <section aria-labelledby="shots-heading" className="mt-5 border-t border-slate-200 pt-3 dark:border-white/10">
              <div className="flex items-center justify-between gap-2">
                <h3 id="shots-heading" className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <Icon name="eye" className="h-3.5 w-3.5" />
                  Screenshots <span className="font-normal opacity-70">({shots.length})</span>
                </h3>
                <Link
                  to="/saved"
                  onClick={onClose}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2 py-0.5 text-[10.5px] font-semibold text-slate-600 transition hover:border-cyan-400 hover:text-cyan-700 dark:border-white/10 dark:text-slate-300 dark:hover:border-cyan-400/60 dark:hover:text-cyan-200"
                >
                  Open library
                  <Icon name="chevron-right" className="h-2.5 w-2.5" />
                </Link>
              </div>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                Clipped with ChipSift Clips and kept on this device, so a screenshot survives even if the article goes
                away. Tap one to download it.
              </p>
              <ul className="mt-2 grid grid-cols-3 gap-1.5">
                {shots.slice(0, 9).map((shot) => (
                  <li key={shot.id}>
                    <a
                      href={shot.dataUrl}
                      download={/^chipsift-/.test(shot.label || "") ? shot.label : `chipsift-${shot.id}.png`}
                      title={shot.title || shot.url}
                      className="block overflow-hidden rounded-lg border border-slate-200 transition hover:border-cyan-400 dark:border-white/10"
                    >
                      <img src={shot.dataUrl} alt={shot.title || "Screenshot"} className="h-16 w-full object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <footer className="border-t border-slate-200 px-4 py-2.5 text-[10.5px] leading-relaxed text-slate-400 dark:border-white/10 dark:text-slate-500">
          {auth?.user ? (
            <>Saved stories follow you to any device you sign in on.</>
          ) : (
            <>
              Saved items live in this browser&apos;s local storage.{" "}
              <a href="/login" className="font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300">
                Sign in
              </a>{" "}
              to keep them on every device.
            </>
          )}
          {items.length ? (
            <span className="mt-1 block">
              {checking ? (
                "Checking whether saved pages still exist…"
              ) : (
                <>
                  Saved items are never removed automatically.{" "}
                  <button
                    type="button"
                    onClick={() => onRecheck?.(items)}
                    className="font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300"
                  >
                    Check links again
                  </button>
                </>
              )}
            </span>
          ) : null}
          {syncError ? <span className="mt-1 block text-rose-500 dark:text-rose-400">{syncError}</span> : null}
        </footer>
      </aside>
    </div>
  );
}
