import { useCallback, useEffect, useRef, useState } from "react";

import { buildBackupZip, restoreFromZip } from "../lib/libraryBackup.js";import {
  connectDrive,
  disconnectDrive,
  driveState,
  findBackup,
  ensureFolder,
  isDriveConnected,
  loadDriveConfig,
  setDriveAuto,
  uploadBackup,
  downloadBackup,
} from "../lib/driveSync.js";

/**
 * Google Drive sync for the library.
 *
 * One hook so the settings sheet and the page agree on the same connection.
 * Nothing here runs on its own until the visitor has connected once, and the
 * automatic upload is debounced: a burst of edits becomes one upload, not five.
 */
export function useDriveSync({ libraryEmpty = false, onRestored, onToast } = {}) {
  const [config, setConfig] = useState({ loading: true, configured: false });
  const [connected, setConnected] = useState(false);
  const [settings, setSettings] = useState(() => driveState());
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);
  const [offer, setOffer] = useState(null);
  const timer = useRef(null);
  const autoRef = useRef(settings.auto);
  autoRef.current = settings.auto;

  useEffect(() => {
    let alive = true;
    loadDriveConfig().then((next) => {
      if (alive) setConfig({ loading: false, ...next });
    });
    return () => {
      alive = false;
    };
  }, []);

  const upload = useCallback(async ({ quiet = false } = {}) => {
    setMessage(null);
    setBusy("upload");
    try {
      const token = await connectDrive({ interactive: false }).catch(() => connectDrive({ interactive: true }));
      setConnected(true);
      const { blob } = await buildBackupZip();
      const saved = await uploadBackup(token, blob);
      setSettings(driveState());
      if (!quiet) setMessage({ tone: "ok", text: saved?.replaced ? "Google Drive backup updated." : "Backed up to Google Drive." });
      return { ok: true, saved };
    } catch (error) {
      if (!quiet) setMessage({ tone: "err", text: error?.message || "The backup could not be uploaded." });
      return { ok: false, error };
    } finally {
      setBusy(null);
    }
  }, []);

  const restore = useCallback(async () => {
    setMessage(null);
    setBusy("restore");
    try {
      const token = await connectDrive({ interactive: true });
      setConnected(true);
      const { blob, file } = await downloadBackup(token);
      const result = await restoreFromZip(new File([blob], "chipsift-library.zip", { type: "application/zip" }));
      await onRestored?.();
      setOffer(null);
      const added = result?.shotsAdded || 0;
      setMessage({
        tone: "ok",
        text: added
          ? `Restored ${added} screenshot${added === 1 ? "" : "s"} from Google Drive.`
          : "Everything in that Drive backup is already here.",
      });
      onToast?.(
        added ? `Restored ${added} screenshot${added === 1 ? "" : "s"} from Google Drive` : "Drive backup checked - nothing new",
      );
      return result;
    } catch (error) {
      setMessage({ tone: "err", text: error?.message || "Google Drive could not be read." });
      return null;
    } finally {
      setBusy(null);
    }
  }, [onRestored, onToast]);

  const connect = useCallback(async () => {
    setMessage(null);
    setBusy("connect");
    try {
      await connectDrive({ interactive: true });
      setConnected(true);
      setSettings(driveState());
      setMessage({ tone: "ok", text: "Google Drive connected. Press “Back up now” to send the library." });
      return true;
    } catch (error) {
      setMessage({ tone: "err", text: error?.message || "Google Drive could not be connected." });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  const setAuto = useCallback((value) => {
    setDriveAuto(value);
    setSettings((current) => ({ ...current, auto: Boolean(value) }));
  }, []);

  const disconnect = useCallback(() => {
    disconnectDrive();
    setConnected(false);
    setSettings(driveState());
    setOffer(null);
    setMessage({ tone: "ok", text: "Disconnected. The file stays in your Drive; ChipSift can no longer see it." });
  }, []);

  /* A new device: if the browser remembers a connection, ask Google silently
     whether a backup is waiting, and offer it only when the library is empty. */
  useEffect(() => {
    if (!config.configured || !settings.connectedOnce || !libraryEmpty) return undefined;
    let alive = true;
    (async () => {
      try {
        const token = await connectDrive({ interactive: false });
        if (!alive) return;
        setConnected(true);
        const folderId = await ensureFolder(token);
        const file = await findBackup(token, folderId);
        if (alive && file) setOffer({ modifiedTime: file.modifiedTime || null, size: Number(file.size || 0) });
      } catch {
        /* silence is correct here: no prompt to someone who did not ask */
      }
    })();
    return () => {
      alive = false;
    };
    // Only on mount, and only while the library is still empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.configured, libraryEmpty]);

  /** Call after any change to the library. Coalesces edits into one upload. */
  const queueSync = useCallback(() => {
    if (!autoRef.current) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (isDriveConnected()) {
        upload({ quiet: true }).catch(() => {});
        return;
      }
      // A silent refresh keeps a long session working without a popup.
      connectDrive({ interactive: false })
        .then(() => upload({ quiet: true }))
        .catch(() => {});
    }, 2500);
  }, [upload]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    config,
    connected,
    settings,
    busy,
    message,
    offer,
    dismissOffer: () => setOffer(null),
    connect,
    upload,
    restore,
    setAuto,
    disconnect,
    queueSync,
    clearMessage: () => setMessage(null),
  };
}
