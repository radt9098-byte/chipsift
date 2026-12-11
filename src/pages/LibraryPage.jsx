import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";

import { Icon } from "../components/Icon.jsx";
import { LibrarySettings } from "../components/library/LibrarySettings.jsx";
import { LibraryToast, useToast } from "../components/LibraryToast.jsx";
import { ShotViewer } from "../components/library/ShotViewer.jsx";
import { hasExtension, readExtensionLibrary } from "../lib/extensionBridge.js";
import { useDriveSync } from "../hooks/useDriveSync.js";
import {
  createFolder,
  deleteFolder,
  deleteShot,
  importShots,
  moveShot,
  readLibrary,
  renameFolder,
  replaceImage,
  restoreShot,
} from "../lib/siteLibrary.js";

const EMPTY = { folders: [{ id: "default", name: "Screenshots", system: true, count: 0 }], shots: [] };

function shortDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function useObjectUrl(blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return undefined;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** One screenshot as a file tile, with a properly revoked preview URL. */
function ShotTile({ shot, onOpen }) {
  const url = useObjectUrl(shot.image);
  return (
    <button type="button" onClick={onOpen} className="group min-w-0 text-left">
      <span className="relative block overflow-hidden rounded-xl border border-slate-200 bg-slate-100 shadow-sm transition group-hover:-translate-y-0.5 group-hover:border-cyan-400 group-hover:shadow-md dark:border-white/10 dark:bg-white/5 dark:group-hover:border-cyan-400/70">
        {url ? (
          <img
            src={url}
            alt={shot.title || "Screenshot"}
            loading="lazy"
            className="aspect-[4/3] w-full object-cover object-left-top"
          />
        ) : (
          <span className="flex aspect-[4/3] w-full items-center justify-center text-slate-400">
            <Icon name="image" className="h-6 w-6" />
          </span>
        )}
        {shot.editedAt ? (
          <span className="absolute right-1.5 top-1.5 rounded-full bg-slate-900/80 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-lime-300">
            Edited
          </span>
        ) : null}
      </span>
      <span className="mt-1.5 block truncate text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
        {shot.title || "Screenshot"}
      </span>
      <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
        {shortDate(shot.editedAt || shot.createdAt)}
        {shot.url ? ` · ${shot.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}` : ""}
      </span>
    </button>
  );
}

function FolderTile({ folder, onOpen, onRename, onDelete, menuOpen, onMenu }) {
  return (
    <div className="group relative min-w-0">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-white/60 px-3 py-5 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-amber-300 hover:shadow-md dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-amber-300/60"
      >
        <Icon name="folder-filled" className="h-14 w-14 text-amber-400 drop-shadow-sm" />
        <span className="w-full truncate text-[13px] font-semibold text-slate-900 dark:text-white">{folder.name}</span>
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {folder.count} item{folder.count === 1 ? "" : "s"}
        </span>
      </button>

      {!folder.system ? (
        <>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onMenu(menuOpen ? null : folder.id);
            }}
            aria-label={`More options for ${folder.name}`}
            aria-expanded={menuOpen}
            className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-slate-900 focus:opacity-100 group-hover:opacity-100 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <Icon name="more" className="h-4 w-4" />
          </button>
          {menuOpen ? (
            <div className="absolute right-1.5 top-9 z-20 w-36 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-left shadow-xl dark:border-white/10 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => {
                  onMenu(null);
                  onRename();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
              >
                <Icon name="pencil" className="h-3.5 w-3.5" />
                Rename
              </button>
              <button
                type="button"
                onClick={() => {
                  onMenu(null);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-[12px] font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-400/10"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function NameDialog({ request, onCancel, onSubmit }) {
  const [name, setName] = useState(request?.folder?.name || "");
  const inputRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  if (!request) return null;

  const submit = (event) => {
    event.preventDefault();
    const clean = name.trim();
    if (clean) onSubmit(clean);
  };

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={request.mode === "rename" ? "Rename folder" : "New folder"}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
        <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">
          {request.mode === "rename" ? "Rename folder" : "New folder"}
        </h2>
        <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">
          {request.mode === "rename"
            ? "The screenshots inside keep their place."
            : "Give it a name you will recognise. Screenshots can be moved in later."}
        </p>
        <input
          ref={inputRef}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          placeholder="e.g. Design references"
          className="mt-3 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 dark:border-white/15 dark:bg-slate-950 dark:text-white"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim()}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-[12.5px] font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {request.mode === "rename" ? "Save name" : "Create folder"}
          </button>
        </div>
      </form>
    </div>
  );
}

function ConfirmDialog({ request, onCancel, onConfirm }) {
  useEffect(() => {
    if (!request) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [request, onCancel]);

  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Delete ${request.folder.name}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
        <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">
          Delete “{request.folder.name}”?
        </h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
          {request.folder.count
            ? `${request.folder.count} screenshot${request.folder.count === 1 ? "" : "s"} inside will move to the Screenshots folder. Nothing is deleted.`
            : "The folder is empty, so only the folder goes away."}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg px-3 py-1.5 text-[12.5px] font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-rose-500 px-3.5 py-1.5 text-[12.5px] font-bold text-white transition hover:bg-rose-400"
          >
            Delete folder
          </button>
        </div>
      </div>
    </div>
  );
}

export function LibraryPage() {
  const { auth } = useOutletContext() || {};
  const [library, setLibrary] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const [folderId, setFolderId] = useState(null);
  const [menuFor, setMenuFor] = useState(null);
  const [nameRequest, setNameRequest] = useState(null);
  const [confirmFolder, setConfirmFolder] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewer, setViewer] = useState(null);
  const importedRef = useRef(false);
  const lastImportRef = useRef(0);
  const { toast, show, dismiss } = useToast();

  const reload = useCallback(async () => {
    try {
      const next = await readLibrary();
      setLibrary(next);
      setProblem("");
      return next;
    } catch (cause) {
      setProblem(cause?.message || "The library could not be opened in this browser.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const pullFromExtension = useCallback(
    async (quiet) => {
      const { folders, screenshots } = await readExtensionLibrary();
      if (!screenshots.length && !folders.length) return { added: 0, foldersAdded: 0 };
      const result = await importShots(screenshots, folders);
      if (result.added || result.foldersAdded) {
        await reload();
        if (!quiet) {
          show(
            result.added
              ? `${result.added} screenshot${result.added === 1 ? "" : "s"} added to your library`
              : `${result.foldersAdded} folder${result.foldersAdded === 1 ? "" : "s"} added to your library`,
          );
        }
      }
      return result;
    },
    [reload, show],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      await reload();
      if (!alive || importedRef.current) return;
      importedRef.current = true;
      try {
        await pullFromExtension(true);
      } catch {
        /* the library still works without the extension */
      }
    })();
    return () => {
      alive = false;
    };
  }, [reload, pullFromExtension]);

  // New clips arrive while the tab is in the background; catching focus is what
  // makes them appear without a reload. Throttled so alt-tabbing is cheap.
  useEffect(() => {
    if (!hasExtension()) return undefined;
    const onFocus = () => {
      if (Date.now() - lastImportRef.current < 20000) return;
      lastImportRef.current = Date.now();
      pullFromExtension(true).catch(() => {});
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [pullFromExtension]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") setMenuFor(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const folder = folderId ? library.folders.find((entry) => entry.id === folderId) || null : null;

  useEffect(() => {
    if (folderId && !folder) setFolderId(null);
  }, [folderId, folder]);

  const shotsInFolder = useMemo(
    () => library.shots.filter((shot) => shot.folderId === (folderId || "default")),
    [library.shots, folderId],
  );

  // A viewer keeps the set it was opened with, so moving a picture to another
  // folder does not yank the viewer out from under the visitor.
  const viewerIds = viewer?.ids || [];
  const viewerShots = useMemo(
    () => viewerIds.map((id) => library.shots.find((shot) => shot.id === id)).filter(Boolean),
    [viewerIds, library.shots],
  );

  const counts = { screenshots: library.shots.length, folders: library.folders.length };

  const drive = useDriveSync({
    libraryEmpty: !loading && library.shots.length === 0,
    onRestored: reload,
    onToast: show,
  });

  const openFolder = (id) => {
    setFolderId(id);
    setMenuFor(null);
  };

  const submitName = async (name) => {
    const request = nameRequest;
    setNameRequest(null);
    try {
      if (request?.mode === "rename" && request.folder) {
        await renameFolder(request.folder.id, name);
        await reload();
        drive.queueSync();
        show(`Renamed to “${name}”`);
      } else {
        const created = await createFolder(name);
        await reload();
        drive.queueSync();
        show(`Folder “${created.name}” created`);
      }
    } catch (cause) {
      show(cause?.message || "The folder could not be saved.", { tone: "warn" });
    }
  };

  const removeFolder = async () => {
    const target = confirmFolder;
    setConfirmFolder(null);
    if (!target) return;
    try {
      const result = await deleteFolder(target.folder.id);
      if (folderId === target.folder.id) setFolderId(null);
      await reload();
      drive.queueSync();
      show(
        result.moved
          ? `Folder deleted · ${result.moved} screenshot${result.moved === 1 ? "" : "s"} moved to Screenshots`
          : `Folder “${target.folder.name}” deleted`,
      );
    } catch (cause) {
      show(cause?.message || "The folder could not be deleted.", { tone: "warn" });
    }
  };

  const saveShot = async (shot, blob, size) => {
    const previous = shot;
    await replaceImage(shot.id, blob, size);
    await reload();
    drive.queueSync();
    show("Screenshot saved", {
      action: "Undo",
      onAction: async () => {
        await restoreShot(previous);
        await reload();
        drive.queueSync();
        show("Edit undone");
      },
    });
  };

  const removeShot = async (shot) => {
    try {
      await deleteShot(shot.id);
      await reload();
      drive.queueSync();
      show("Screenshot deleted", {
        action: "Undo",
        onAction: async () => {
          await restoreShot(shot);
          await reload();
          drive.queueSync();
          show("Screenshot restored");
        },
      });
    } catch (cause) {
      show(cause?.message || "The screenshot could not be deleted.", { tone: "warn" });
    }
  };

  const moveShotTo = async (shot, target) => {
    try {
      await moveShot(shot.id, target);
      await reload();
      drive.queueSync();
      const name = library.folders.find((entry) => entry.id === target)?.name || "folder";
      show(`Moved to ${name}`);
    } catch (cause) {
      show(cause?.message || "The screenshot could not be moved.", { tone: "warn" });
    }
  };

  const importNow = async () => {
    try {
      const result = await pullFromExtension(false);
      if (!result.added && !result.foldersAdded) show("No new screenshots to import");
    } catch (cause) {
      show(cause?.message || "The extension could not be reached.", { tone: "warn" });
    }
  };

  const title = folder ? folder.name : "Saved screenshots";
  const subtitle = folder
    ? `${shotsInFolder.length} screenshot${shotsInFolder.length === 1 ? "" : "s"} in this folder`
    : `${library.folders.length} folder${library.folders.length === 1 ? "" : "s"} · ${library.shots.length} screenshot${library.shots.length === 1 ? "" : "s"}`;

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[12px] text-slate-500 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setFolderId(null)}
              className={folder ? "rounded px-1 py-0.5 font-medium transition hover:text-slate-900 dark:hover:text-white" : "rounded px-1 py-0.5 font-semibold text-slate-800 dark:text-slate-100"}
            >
              All folders
            </button>
            {folder ? (
              <>
                <Icon name="chevron-right" className="h-3 w-3 opacity-60" />
                <span className="truncate px-1 font-semibold text-slate-800 dark:text-slate-100">{folder.name}</span>
              </>
            ) : null}
          </nav>
          <h1 className="mt-1.5 truncate font-display text-[26px] font-bold leading-tight text-slate-900 dark:text-white sm:text-[30px]">
            {title}
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          {hasExtension() ? (
            <button
              type="button"
              onClick={importNow}
              title="Check the extension for new screenshots"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/70 text-slate-500 transition hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
              aria-label="Import new screenshots from the extension"
            >
              <Icon name="refresh" className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setNameRequest({ mode: "create" })}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 text-[12.5px] font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <Icon name="folder" className="h-3.5 w-3.5" />
            New folder
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Library settings"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/70 text-slate-500 transition hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:text-white"
          >
            <Icon name="gear" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {problem ? (
        <div role="alert" className="mt-5 rounded-xl border border-rose-300/60 bg-rose-50 px-4 py-3 text-[12.5px] text-rose-800 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-200">
          {problem} Screenshots need IndexedDB; a private window or a locked-down browser may block it.
        </div>
      ) : null}

      {drive.offer ? (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-300/60 bg-cyan-50 px-4 py-3 text-[12.5px] text-cyan-900 dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-cyan-100"
        >
          <span>
            <strong className="font-semibold">A backup is waiting in your Google Drive.</strong>{" "}
            {drive.offer.modifiedTime ? `Last saved ${new Date(drive.offer.modifiedTime).toLocaleDateString()}. ` : ""}
            Restore it to this browser?
          </span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={drive.restore}
              disabled={Boolean(drive.busy)}
              className="rounded-lg bg-cyan-700 px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-cyan-600 disabled:opacity-60 dark:bg-cyan-300 dark:text-slate-900 dark:hover:bg-cyan-200"
            >
              {drive.busy === "restore" ? "Restoring…" : "Restore"}
            </button>
            <button
              type="button"
              onClick={drive.dismissOffer}
              className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-cyan-800/80 transition hover:text-cyan-900 dark:text-cyan-100/70 dark:hover:text-white"
            >
              Not now
            </button>
          </span>
        </div>
      ) : null}

      {loading ? (
        <p className="mt-10 text-center text-[13px] text-slate-500 dark:text-slate-400">Opening your library…</p>
      ) : folder ? (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-white/10">
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Double-click or tap a screenshot to open it, download it, or edit it.
            </p>
            {!folder.system ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNameRequest({ mode: "rename", folder })}
                  className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmFolder({ folder })}
                  className="rounded-lg px-2 py-1 text-[11.5px] font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-400/10 dark:hover:text-rose-300"
                >
                  Delete
                </button>
              </div>
            ) : (
              <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
                Default folder
              </span>
            )}
          </div>

          {shotsInFolder.length ? (
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3 lg:grid-cols-4">
              {shotsInFolder.map((shot) => (
                <li key={shot.id} className="min-w-0">
                  <ShotTile shot={shot} onOpen={() => setViewer({ ids: shotsInFolder.map((entry) => entry.id), startId: shot.id })} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-10 flex flex-col items-center gap-2 text-center">
              <Icon name="image" className="h-9 w-9 text-slate-300 dark:text-slate-600" />
              <p className="text-[13.5px] font-semibold text-slate-800 dark:text-slate-100">This folder is empty</p>
              <p className="max-w-sm text-[12.5px] text-slate-500 dark:text-slate-400">
                Screenshots you clip with ChipSift Clips can be moved into it from the viewer, or from the extension
                before you save them.
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mt-5 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-white/10">
            <h2 className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
              Folders
            </h2>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {library.shots.length ? `${library.shots.length} screenshot${library.shots.length === 1 ? "" : "s"} in total` : "No screenshots yet"}
            </span>
          </div>

          <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {library.folders.map((entry) => (
              <li key={entry.id} className="min-w-0">
                <FolderTile
                  folder={entry}
                  menuOpen={menuFor === entry.id}
                  onMenu={setMenuFor}
                  onOpen={() => openFolder(entry.id)}
                  onRename={() => setNameRequest({ mode: "rename", folder: entry })}
                  onDelete={() => setConfirmFolder({ folder: entry })}
                />
              </li>
            ))}
            <li className="min-w-0">
              <button
                type="button"
                onClick={() => setNameRequest({ mode: "create" })}
                className="flex h-full min-h-[9.5rem] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 px-3 py-5 text-center text-slate-500 transition hover:border-slate-400 hover:text-slate-700 dark:border-white/15 dark:text-slate-400 dark:hover:border-white/30 dark:hover:text-slate-200"
              >
                <Icon name="folder" className="h-7 w-7" />
                <span className="text-[12.5px] font-semibold">New folder</span>
              </button>
            </li>
          </ul>

          {!hasExtension() && library.shots.length === 0 ? (
            <div className="mt-8 rounded-xl border border-slate-200 bg-white/60 px-4 py-3 text-[12.5px] leading-relaxed text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
              <strong className="font-semibold text-slate-900 dark:text-white">Nothing here yet.</strong> Screenshots
              clipped with the ChipSift Clips extension are copied into this library automatically, so they survive even
              if the extension or this browser is uninstalled. Until then, everything you keep here can be backed up
              from the gear icon.
            </div>
          ) : null}
        </>
      )}

      {menuFor ? <div className="fixed inset-0 z-10" onClick={() => setMenuFor(null)} aria-hidden="true" /> : null}

      <p className="mt-10 text-center text-[10.5px] text-slate-400 dark:text-slate-600">
        Screenshots stay in this browser. Use the gear icon to download a backup or restore one.
      </p>

      <NameDialog request={nameRequest} onCancel={() => setNameRequest(null)} onSubmit={submitName} />
      <ConfirmDialog request={confirmFolder} onCancel={() => setConfirmFolder(null)} onConfirm={removeFolder} />
      <LibrarySettings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        counts={counts}
        auth={auth}
        onChanged={reload}
        onToast={show}
        drive={drive}
      />
      {viewer ? (
        <ShotViewer
          shots={viewerShots}
          startId={viewer.startId}
          folders={library.folders}
          onClose={() => setViewer(null)}
          onSave={saveShot}
          onDelete={removeShot}
          onMove={moveShotTo}
        />
      ) : null}
      <LibraryToast toast={toast} onDismiss={dismiss} raised={Boolean(viewer)} />
    </div>
  );
}
