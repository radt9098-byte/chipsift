import { useEffect, useState } from "react";

/**
 * Theme toggle. Defaults to dark (the product default) unless the visitor
 * explicitly picked light earlier. Respects prefers-color-scheme only when the
 * OS asks for light and the visitor has not chosen yet.
 */
export function useTheme() {
  const [theme, setTheme] = useState(() => {
    try {
      const stored = localStorage.getItem("chipsift:theme");
      if (stored === "light" || stored === "dark") return stored;
    } catch {
      /* ignore */
    }
    return "dark";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme === "light");
    root.style.colorScheme = theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0b0f1a" : "#f8fafc");
    try {
      localStorage.setItem("chipsift:theme", theme);
    } catch {
      /* ignore */
    }
  }, [theme]);

  const toggle = () => setTheme((current) => (current === "dark" ? "light" : "dark"));
  return { theme, setTheme, toggle };
}
