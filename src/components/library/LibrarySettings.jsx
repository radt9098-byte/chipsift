import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { buildBackupZip, restoreFromZip } from "../../lib/libraryBackup.js";
import { BACKUP_NAME, FOLDER_NAME } from "../../lib/driveSync.js";
import { downloadBlob } from "../../lib/zip.js";
import { Icon } from "../Icon.jsx";

function today() {
  return new Date().toISOString().slice(0, 10);
}

function Row({ title, children }) {
  return (
    <section className="border-t border-slate-200 px-5 py-4 first:border-t-0 dark:border-white/10">
      <h3 className="font-display text-[13.5px] font-bold text-slate-900 dark:text-white">{title}</h3>
      <div className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">{children}</div>
    </section>
  );
}

function when(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function DriveRow({ drive, onToast }) {
  if (!drive) return <p>Google Drive sync is not available on this page.</p>;

  const { config, connected, settings, busy, message } = drive;

  if (config.loading) return <p className="text-slate-500 dark:text-slate-400">Checking whether Drive sync is set up…</p>;

  if (!config.configured) {
    return (
      <div className="space-y-2">
        <p>
          Drive sync is built but not switched on for this site yet. It needs the Google Drive API enabled and
          <span className="font-semibold"> https://chipsift.pages.dev </span>
          added as an authorised JavaScript origin on the site&apos;s Google OAuth client. Until then, the .zip above is
          the way to move a library between devices.
        </p>
        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
          No secret is involved: the browser gets a short-lived token and uploads straight to your Drive, and ChipSift
          only ever sees files it created itself.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <p>
        Saves a single <span className="font-semibold">{BACKUP_NAME}</span> into a <span className="font-semibold">{FOLDER_NAME}</span>{" "}
        folder in your own Google Drive, and reads it back on another device. ChipSift can only see files it created;
        nothing else in your Drive is visible to it.
      </p>

      {connected ? (
        <p className="flex flex-wrap items-center gap-1.5 text-[11.5px] font-semibold text-emerald-700 dark:text-emerald-300">
          <Icon name="cloud-check" className="h-3.5 w-3.5" />
          Connected
          {settings.lastUploadAt ? <span className="font-normal text-slate-500 dark:text-slate-400">· last backup {when(settings.lastUploadAt)}</span> : null}
        </p>
      ) : (
        <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
          {settings.lastUploadAt ? `Last backup ${when(settings.lastUploadAt)}. Reconnect to update it.` : "Not connected yet."}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {connected ? (
          <button
            type="button"
            onClick={() => drive.upload()}
            disabled={Boolean(busy)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-[12.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <Icon name="cloud-check" className="h-3.5 w-3.5" />
            {busy === "upload" ? "Backing up…" : "Back up now"}
          </button>
        ) : (
          <button
            type="button"
            onClick={drive.connect}
            disabled={Boolean(busy)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-[12.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <Icon name="cloud" className="h-3.5 w-3.5" />
            {busy === "connect" ? "Connecting…" : "Connect Google Drive"}
          </button>
        )}

        <button
          type="button"
          onClick={drive.restore}
          disabled={Boolean(busy)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:border-slate-400 hover:text-slate-900 disabled:opacity-60 dark:border-white/20 dark:text-slate-200 dark:hover:border-white/35 dark:hover:text-white"
        >
          <Icon name="upload" className="h-3.5 w-3.5" />
          {busy === "restore" ? "Restoring…" : "Restore from Drive"}
        </button>
      </div>

      {connected ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-white/10">
          <label className="flex items-center gap-2 text-[12px] font-medium text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={settings.auto}
              onChange={(event) => {
                drive.setAuto(event.target.checked);
                onToast?.(event.target.checked ? "Drive backup after each change is on" : "Drive backup stays manual");
              }}
              className="h-3.5 w-3.5 accent-cyan-500"
            />
            Back up automatically after each change
          </label>
          <button
            type="button"
            onClick={drive.disconnect}
            className="text-[11.5px] font-semibold text-slate-500 underline-offset-2 hover:text-rose-600 hover:underline dark:text-slate-400 dark:hover:text-rose-300"
          >
            Disconnect
          </button>
        </div>
      ) : null}

      {message ? (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-[11.5px] font-medium ${
            message.tone === "err"
              ? "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-200"
              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200"
          }`}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The gear popup on the library page.
 *
 * It does two jobs: it explains where the data actually lives (so nobody
 * assumes an account is holding images it is not), and it gives the visitor a
 * file they can keep. Restore merges, so the worst outcome of pressing it twice
 * is a duplicate-free no-op.
 */
export function LibrarySettings({ open, onClose, counts, auth, onChanged, onToast, drive }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setError("");
    setNote("");
    setBusy(null);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const downloadBackup = async () => {
    setBusy("backup");
    setError("");
    setNote("");
    try {
      const { blob, counts: made } = await buildBackupZip();
      downloadBlob(blob, `chipsift-library-${today()}.zip`);
      setNote(`Backup saved - ${made.screenshots} screenshot${made.screenshots === 1 ? "" : "s"} and ${made.folders} folder${made.folders === 1 ? "" : "s"}.`);
      onToast?.("Backup downloaded", { tone: "ok" });
    } catch (cause) {
      setError(cause?.message || "The backup could not be built.");
    } finally {
      setBusy(null);
    }
  };

  const restore = async (file) => {
    if (!file) return;
    setBusy("restore");
    setError("");
    setNote("");
    try {
      const result = await restoreFromZip(file);
      await onChanged?.();
      const added = result.shotsAdded;
      const folders = result.foldersAdded;
      setNote(
        added || folders
          ? `Restored ${added} screenshot${added === 1 ? "" : "s"} and ${folders} folder${folders === 1 ? "" : "s"}.`
          : "Nothing new to add - everything in that backup is already here.",
      );
      onToast?.(
        added ? `Restored ${added} screenshot${added === 1 ? "" : "s"}` : "Backup checked - nothing new",
        { tone: "ok" },
      );
    } catch (cause) {
      setError(cause?.message || "That backup could not be restored.");
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Library settings"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-2xl">
        <header className="flex items-start justify-between gap-3 px-5 py-4">
          <div>
            <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">Library settings</h2>
            <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
              Backup, restore, and where your screenshots live
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/5 dark:hover:text-white"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </header>

        <Row title="What is stored here">
          <p>
            {counts.screenshots} screenshot{counts.screenshots === 1 ? "" : "s"} in {counts.folders} folder
            {counts.folders === 1 ? "" : "s"}, plus your saved stories. Everything sits in this browser, so it opens
            without a network and no account is required.
          </p>
          <p className="mt-1.5">
            {auth?.user ? (
              <>
                Signed in as <strong className="font-semibold text-slate-800 dark:text-slate-100">{auth.user.email}</strong>.
                Saved stories sync with your account; screenshots stay on this device and travel in the backup file.
              </>
            ) : (
              <>
                Not signed in, so nothing leaves this browser.{" "}
                <Link to="/login" onClick={onClose} className="font-semibold text-cyan-700 underline-offset-2 hover:underline dark:text-cyan-300">
                  Sign in
                </Link>{" "}
                to sync saved stories.
              </>
            )}
          </p>
        </Row>

        <Row title="Back up">
          <p>
            One .zip with every screenshot, folder and saved story. Keep it on a drive or email it to yourself - it is
            the copy that survives clearing this browser.
          </p>
          <button
            type="button"
            onClick={downloadBackup}
            disabled={busy === "backup"}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-[12.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            <Icon name="download" className="h-3.5 w-3.5" />
            {busy === "backup" ? "Building the backup…" : "Download backup (.zip)"}
          </button>
        </Row>

        <Row title="Restore">
          <p>
            Upload a backup made here - or on another device - to bring it in. Restoring only adds: an item already in
            this library is never replaced.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".zip,application/zip,application/x-zip-compressed"
            className="hidden"
            onChange={(event) => restore(event.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy === "restore"}
            className="mt-3 inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-[12.5px] font-semibold text-slate-700 transition hover:border-slate-400 hover:text-slate-900 disabled:opacity-60 dark:border-white/20 dark:text-slate-200 dark:hover:border-white/35 dark:hover:text-white"
          >
            <Icon name="upload" className="h-3.5 w-3.5" />
            {busy === "restore" ? "Restoring…" : "Choose a backup to restore"}
          </button>
        </Row>

        <Row title="Google Drive">
          <DriveRow drive={drive} onToast={onToast} />
        </Row>

        <Row title="What the backup contains">
          <ul className="list-disc space-y-1 pl-4 marker:text-slate-400">
            <li>Screenshots, exactly as they look after any edits.</li>
            <li>Folders, including the default Screenshots folder.</li>
            <li>Saved stories and their folder assignments.</li>
          </ul>
          <p className="mt-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
            Highlights and ink notes are kept by the ChipSift Clips extension itself, so they are not part of this
            file yet.
          </p>
        </Row>

        {note ? (
          <p role="status" className="mx-5 mb-4 rounded-lg bg-emerald-50 px-3 py-2 text-[12px] font-medium text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-200">
            {note}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mx-5 mb-4 rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-medium text-rose-700 dark:bg-rose-400/10 dark:text-rose-200">
            {error}
          </p>
        ) : null}

        <footer className="border-t border-slate-200 px-5 py-3 text-[10.5px] leading-relaxed text-slate-400 dark:border-white/10 dark:text-slate-500">
          Screenshots are image files, so they are too large for the site&apos;s account database. The .zip is the
          account-independent copy; syncing images to a cloud drive of your own can be added on top of it.
        </footer>
      </div>
    </div>
  );
}
