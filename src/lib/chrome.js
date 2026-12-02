import { createContext, useContext } from "react";

/**
 * Shared page chrome: the panels, bookmarks, theme and the homepage manifest.
 *
 * Every route needs the same header, footer, search and saved panels, so they
 * live in one place instead of being re-created per page.
 */
export const ChromeContext = createContext(null);

export function useChrome() {
  const value = useContext(ChromeContext);
  if (!value) throw new Error("useChrome must be used inside <App />");
  return value;
}
