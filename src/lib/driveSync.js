/**
 * Google Drive backup, entirely in the browser.
 *
 * Why this shape:
 *
 *   A screenshot library is too big for the site's account database, so the
 *   account cannot hold it. Google Drive can, and the visitor already has one.
 *   The alternative design - the server keeps a refresh token and uploads on
 *   the visitor's behalf - would mean storing a long-lived credential that can
 *   read their Drive. That is a serious thing to be trusted with, and it is not
 *   needed: Google's browser token flow hands the page a short-lived access
 *   token, the upload happens straight from the page to Drive, and the site
 *   never sees either.
 *
 * Scope is `drive.file` only, which is Google's non-sensitive per-file scope:
 * the app can see and touch files it created, and nothing else in the Drive.
 *
 * What is stored where:
 *   - The access token lives in a module variable, in memory. A reload forgets
 *     it, and nothing is written to localStorage that could be replayed.
 *   - The file id and the time of the last upload are kept in localStorage, so
 *     the page can say when it last backed up without connecting again.
 */

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const DRIVE = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const GIS_SRC = "https://accounts.google.com/gsi/client";

export const BACKUP_NAME = "chipsift-library.zip";
export const FOLDER_NAME = "ChipSift backups";
const STATE_KEY = "chipsift:drive";

/* -------------------------------- settings -------------------------------- */

function readState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeState(next) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({ ...readState(), ...next }));
  } catch {
    /* storage may be full or blocked; the sync still works this session */
  }
}

export function driveState() {
  const state = readState();
  return {
    auto: state.auto !== false && Boolean(state.connectedOnce),
    connectedOnce: Boolean(state.connectedOnce),
    lastUploadAt: state.lastUploadAt || null,
    fileId: state.fileId || null,
  };
}

export function setDriveAuto(auto) {
  writeState({ auto: Boolean(auto) });
}

/* ---------------------------------- token --------------------------------- */

let session = null; // { token, expiresAt }
let configPromise = null;

/** The public client id, or null when the site has no Google client set up. */
export async function loadDriveConfig() {
  if (configPromise) return configPromise;
  configPromise = fetch("/api/auth/google/config", { credentials: "same-origin" })
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => ({ configured: Boolean(data?.configured && data?.clientId), clientId: data?.clientId || null }))
    .catch(() => ({ configured: false, clientId: null }));
  return configPromise;
}

function loadGis() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  if (typeof document === "undefined") return Promise.reject(new Error("Google sign-in needs a browser."));

  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SRC}"]`);
    const done = () => (globalThis.google?.accounts?.oauth2 ? resolve() : reject(new Error("Google could not be loaded.")));
    if (existing) {
      existing.addEventListener("load", done, { once: true });
      existing.addEventListener("error", () => reject(new Error("Google could not be loaded.")), { once: true });
      if (globalThis.google?.accounts?.oauth2) resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = done;
    script.onerror = () => reject(new Error("Google could not be loaded. Check the connection and try again."));
    document.head.appendChild(script);
  });
}

export function isDriveConnected() {
  return Boolean(session && session.expiresAt > Date.now() + 30_000);
}

/**
 * Ask Google for an access token.
 *
 * `interactive: false` is the silent attempt: it succeeds only if the visitor
 * has already agreed and the browser still allows it, which is the polite way
 * to find out whether a backup is waiting on a new device.
 */
export async function connectDrive({ interactive = true } = {}) {
  if (isDriveConnected()) return session.token;

  const config = await loadDriveConfig();
  if (!config.configured) throw new Error("Google Drive is not set up on this site yet.");

  await loadGis();

  const clientId = config.clientId;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(value);
    };

    let client;
    try {
      client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        // Silent requests must not show a popup at all.
        prompt: interactive ? "" : "none",
        hint: "",
        callback: (response) => {
          if (response?.error) {
            finish(new Error(describeOauthError(response.error)));
            return;
          }
          if (!response?.access_token) {
            finish(new Error("Google did not return an access token."));
            return;
          }
          const lifetime = Number(response.expires_in || 3600);
          session = { token: response.access_token, expiresAt: Date.now() + lifetime * 1000 };
          writeState({ connectedOnce: true });
          finish(null, response.access_token);
        },
        error_callback: (error) => {
          // Closing the consent window is not a failure worth a red banner.
          finish(new Error(error?.type === "popup_closed" ? "Google sign-in was closed." : describeOauthError(error?.type)));
        },
      });
      client.requestAccessToken({ prompt: interactive ? "" : "none" });
    } catch (error) {
      finish(error instanceof Error ? error : new Error("Google Drive could not start."));
    }

    // A blocked popup sometimes reports nothing at all.
    setTimeout(() => finish(new Error("Google did not respond. Check that pop-ups are allowed and try again.")), 120000);
  });
}

function describeOauthError(code) {
  const value = String(code || "");
  if (value.includes("access_denied")) return "Access was not granted, so nothing was uploaded.";
  if (value.includes("immediate_failed") || value === "none") {
    return "Google needs you to connect once before it can back up automatically.";
  }
  if (value.includes("popup")) return "The Google window was closed before it finished.";
  return "Google Drive could not be connected. Please try again.";
}

export function forgetDriveToken() {
  if (session?.token && globalThis.google?.accounts?.oauth2?.revoke) {
    try {
      google.accounts.oauth2.revoke(session.token, () => {});
    } catch {
      /* revoking is best effort */
    }
  }
  session = null;
}

/* ---------------------------------- drive --------------------------------- */

async function driveJson(response, what) {
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = data?.error?.message || `HTTP ${response.status}`;
    if (response.status === 401) throw new Error("Google Drive access expired. Connect again.");
    if (response.status === 403 && /quota|storage/i.test(message)) {
      throw new Error("Google Drive is out of space, so the backup was not saved.");
    }
    throw new Error(`${what} failed: ${message}`);
  }
  return data;
}

const auth = (token) => ({ authorization: `Bearer ${token}` });
const escapeName = (value) => String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** The backup folder's id, creating it the first time. */
export async function ensureFolder(token) {
  const query = [
    `name = '${escapeName(FOLDER_NAME)}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    "trashed = false",
    "'root' in parents",
  ].join(" and ");

  const found = await driveJson(
    await fetch(`${DRIVE}/files?q=${encodeURIComponent(query)}&fields=files(id,name)&spaces=drive`, {
      headers: auth(token),
    }),
    "Looking for the backup folder",
  );
  if (found?.files?.length) return found.files[0].id;

  const created = await driveJson(
    await fetch(`${DRIVE}/files?fields=id`, {
      method: "POST",
      headers: { ...auth(token), "content-type": "application/json" },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
    }),
    "Creating the backup folder",
  );
  if (!created?.id) throw new Error("Google Drive did not create the backup folder.");
  return created.id;
}

/** The backup already in the folder, if there is one. */
export async function findBackup(token, folderId) {
  const query = [`name = '${escapeName(BACKUP_NAME)}'`, "trashed = false", folderId ? `'${folderId}' in parents` : ""]
    .filter(Boolean)
    .join(" and ");

  const data = await driveJson(
    await fetch(
      `${DRIVE}/files?q=${encodeURIComponent(query)}&fields=files(id,name,size,modifiedTime)&orderBy=modifiedTime desc`,
      { headers: auth(token) },
    ),
    "Looking for a backup",
  );
  return data?.files?.[0] || null;
}

function multipartBody(metadata, blob) {
  const boundary = `chipsift${Math.random().toString(36).slice(2)}`;
  const head =
    `--${boundary}\r\n` +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    "Content-Type: application/zip\r\n\r\n";
  const tail = `\r\n--${boundary}--`;
  return { body: new Blob([head, blob, tail]), contentType: `multipart/related; boundary=${boundary}` };
}

/**
 * Write the archive to Drive, replacing the previous one in place.
 *
 * Overwriting keeps a single file with a stable link, so the visitor's Drive
 * does not fill with copies, and "the backup" always means the newest one.
 */
export async function uploadBackup(token, blob, fileName = BACKUP_NAME) {
  const folderId = await ensureFolder(token);
  const existing = await findBackup(token, folderId);
  // A new file must be told its folder, or it lands loose in My Drive. An update
  // already lives somewhere and only needs its name and contents refreshed.
  const metadata = existing?.id
    ? { name: fileName, mimeType: "application/zip" }
    : { name: fileName, mimeType: "application/zip", parents: [folderId] };
  const { body, contentType } = multipartBody(metadata, blob);

  const url = existing?.id
    ? `${UPLOAD}/files/${existing.id}?uploadType=multipart&fields=id,name,modifiedTime,size`
    : `${UPLOAD}/files?uploadType=multipart&fields=id,name,modifiedTime,size`;

  const saved = await driveJson(
    await fetch(url, {
      method: existing?.id ? "PATCH" : "POST",
      headers: { ...auth(token), "content-type": contentType },
      body,
    }),
    "Uploading the backup",
  );

  writeState({ fileId: saved?.id || existing?.id || null, lastUploadAt: new Date().toISOString(), connected: true });
  return { ...saved, folderId, replaced: Boolean(existing?.id) };
}

/** Download the newest backup's bytes. */
export async function downloadBackup(token) {
  const folderId = await ensureFolder(token);
  const file = await findBackup(token, folderId);
  if (!file?.id) throw new Error("There is no ChipSift backup in this Google Drive yet.");

  const response = await fetch(`${DRIVE}/files/${file.id}?alt=media`, { headers: auth(token) });
  if (!response.ok) throw await driveJson(response, "Downloading the backup");
  return { blob: await response.blob(), file };
}

/** Revoke and forget: the file stays in Drive, the site loses access to it. */
export function disconnectDrive() {
  forgetDriveToken();
  writeState({ auto: false, connectedOnce: false, fileId: null, lastUploadAt: null });
}
