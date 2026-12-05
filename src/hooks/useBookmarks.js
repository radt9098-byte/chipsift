import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { api } from "../lib/api.js";
import { checkLinks, normalizeUrl } from "../lib/linkHealth.js";

const STORAGE_KEY = "chipsift:bookmarks";
const OWNER_KEY = "chipsift:bookmarks-owner";

function readOwner() {
  try {
    return localStorage.getItem(OWNER_KEY) || null;
  } catch {
    return null;
  }
}

function writeOwner(value) {
  try {
    if (value) localStorage.setItem(OWNER_KEY, value);
    else localStorage.removeItem(OWNER_KEY);
  } catch {
    /* ignore */
  }
}

function read() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function write(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    /* storage full or disabled: bookmarks simply do not persist */
  }
}

/** Shape sent to the server, kept small: the fields the saved panel renders. */
function toRecord(item) {
  return {
    id: item.id,
    title: item.title,
    url: item.url,
    source: item.source,
    summary: item.summary,
    image: item.image,
    publishedAt: item.publishedAt,
    section: item.section || item.category,
    savedAt: item.savedAt || new Date().toISOString(),
    language: item.language,
    stars: item.stars,
    level: item.level,
    provider: item.provider,
  };
}

/**
 * Bookmarks.
 *
 * Saving always works: the first click writes to localStorage and nothing waits
 * on a network round trip. When a visitor is signed in the same change is also
 * sent to the account, and the account's list becomes the source of truth — so
 * a story saved on a phone appears on a laptop.
 *
 * The local copy is kept as a cache even when signed in: a cold load renders
 * instantly, and the site still works if the API is unreachable.
 */
export function useBookmarks({ signedIn = false, userId = null } = {}) {
  const [bookmarks, setBookmarks] = useState(read);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(null);

  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;

  // The current map, readable synchronously. `toggle` must decide add-vs-remove
  // and tell the server in the same tick, so it cannot wait for a re-render.
  const bookmarksRef = useRef(bookmarks);
  bookmarksRef.current = bookmarks;

  const commit = useCallback((next) => {
    bookmarksRef.current = next;
    write(next);
    setBookmarks(next);
  }, []);

  // Keep other tabs on the same device in step.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY) return;
      const next = read();
      bookmarksRef.current = next;
      setBookmarks(next);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const applyServerList = useCallback(
    (items) => {
      const next = {};
      for (const entry of items || []) {
        if (!entry || !entry.id || !entry.payload) continue;
        next[entry.id] = { ...entry.payload, id: entry.id, savedAt: entry.savedAt || entry.payload.savedAt };
      }
      commit(next);
    },
    [commit],
  );

  /**
   * Runs when the visitor becomes signed in: push everything saved on this
   * device to the account, then take the merged list back. Nothing is deleted,
   * so a device that has been collecting saves for months does not lose them.
   *
   * The local cache is tagged with the account that owns it. If someone else
   * signs in on this device (a shared computer), the previous person's saves are
   * not uploaded into the new account: the cache is replaced instead.
   */
  useEffect(() => {
    if (!signedIn) return undefined;

    let active = true;
    setSyncing(true);
    setSyncError(null);

    const owner = readOwner();
    const localItems = owner && userId && owner !== userId ? [] : Object.values(read());

    api
      .mergeBookmarks(localItems)
      .then((data) => {
        if (!active) return;
        if (userId) writeOwner(userId);
        applyServerList(data?.items);
      })
      .catch(() => {
        if (!active) return;
        // Offline or the API is unhappy: keep working locally and say so once.
        setSyncError("Saved items are on this device only right now.");
      })
      .finally(() => {
        if (active) setSyncing(false);
      });

    return () => {
      active = false;
    };
  }, [signedIn, userId, applyServerList]);

  const toggle = useCallback(
    (item) => {
      const current = bookmarksRef.current;
      const next = { ...current };
      let removed;

      if (current[item.id]) {
        delete next[item.id];
        removed = true;
      } else {
        next[item.id] = toRecord({ ...item, savedAt: new Date().toISOString() });
        removed = false;
      }

      commit(next);

      if (signedInRef.current) {
        setSyncError(null);
        if (removed) {
          api.removeBookmark(item.id).catch(() => setSyncError("Could not update your account."));
        } else {
          api
            .mergeBookmarks([next[item.id]])
            .catch(() => setSyncError("Could not update your account."));
        }
      }
    },
    [commit],
  );

  const clear = useCallback(() => {
    commit({});

    if (signedInRef.current) {
      api.clearBookmarks().catch(() => setSyncError("Could not update your account."));
    }
  }, [commit]);

  const list = useMemo(
    () => Object.values(bookmarks).sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || "")),
    [bookmarks],
  );

  const has = useCallback((id) => Boolean(bookmarks[id]), [bookmarks]);

  // ---------------------------------------------------------------- link health
  //
  // Whether each saved page still exists. Deliberately separate from the
  // bookmarks themselves: this only ever decorates the list, so a failed or
  // ambiguous check can never remove something the visitor saved.
  const [health, setHealth] = useState({});
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);

  const recheck = useCallback(async (items) => {
    if (checkingRef.current || !items?.length) return;
    checkingRef.current = true;
    setChecking(true);
    try {
      const result = await checkLinks(items);
      setHealth(result);
    } catch {
      // A check is a nicety; failing it must not disturb the list.
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, []);

  const healthByUrl = useMemo(() => {
    const out = {};
    for (const item of list) {
      const url = normalizeUrl(item.url);
      if (url && health[url]) out[item.id] = health[url].state;
    }
    return out;
  }, [list, health]);

  return {
    bookmarks,
    list,
    count: list.length,
    toggle,
    clear,
    has,
    syncing,
    syncError,
    healthByUrl,
    checking,
    recheck,
  };
}

export function useLocalStorageState(key, initialValue) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initialValue : JSON.parse(raw);
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* ignore quota errors */
    }
  }, [key, value]);

  return [value, setValue];
}
