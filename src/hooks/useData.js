import { useEffect, useState } from "react";

import { loadJson, clearCache } from "../lib/data.js";

/**
 * Loads one generated JSON file.
 *
 * `file` may be null while a page works out what it needs; the hook simply
 * stays idle until it gets a name.
 */
export function useJson(file, { enabled = true } = {}) {
  const [state, setState] = useState({ status: "loading", data: null, error: null });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!file || !enabled) {
      setState({ status: "idle", data: null, error: null });
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setState((current) => ({
      status: current.data ? "refreshing" : "loading",
      data: current.data,
      error: null,
    }));

    loadJson(file, { signal: controller.signal })
      .then((data) => {
        if (active) setState({ status: "ready", data, error: null });
      })
      .catch((error) => {
        if (!active || error.name === "AbortError") return;
        setState({ status: "error", data: null, error: error.message });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [file, enabled, nonce]);

  const reload = () => {
    clearCache(file);
    setNonce((value) => value + 1);
  };

  return { ...state, reload };
}

/** The homepage payload: hero plus a short preview of every section. */
export function useHome() {
  return useJson("home.json");
}

/** The full list for one section page. */
export function useSection(sectionId) {
  return useJson(sectionId ? `${sectionId}.json` : null);
}
