import { useCallback, useEffect, useMemo, useState } from "react";

const STORAGE_KEY = "chipsift:bookmarks";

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

/**
 * Bookmarks stored in localStorage as { [id]: itemSnapshot } so the saved
 * list renders even for items that have rotated out of the daily feed.
 */
export function useBookmarks() {
  const [bookmarks, setBookmarks] = useState(read);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key === STORAGE_KEY) setBookmarks(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = useCallback((item) => {
    setBookmarks((current) => {
      const next = { ...current };
      if (next[item.id]) {
        delete next[item.id];
      } else {
        next[item.id] = {
          id: item.id,
          title: item.title,
          url: item.url,
          source: item.source,
          summary: item.summary,
          image: item.image,
          publishedAt: item.publishedAt,
          section: item.section || item.category,
          savedAt: new Date().toISOString(),
          language: item.language,
          stars: item.stars,
          level: item.level,
          provider: item.provider,
        };
      }
      write(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setBookmarks({});
    write({});
  }, []);

  const list = useMemo(
    () => Object.values(bookmarks).sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || "")),
    [bookmarks],
  );

  const has = useCallback((id) => Boolean(bookmarks[id]), [bookmarks]);

  return { bookmarks, list, count: list.length, toggle, clear, has };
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
