import { useEffect, useRef } from "react";
import { Link, NavLink } from "react-router-dom";

import { SECTIONS, routeFor } from "../lib/sections.js";
import { AccountMenu } from "./AccountMenu.jsx";
import { Icon } from "./Icon.jsx";
import { Logo } from "./Logo.jsx";

/**
 * Sticky top navigation: brand, a link to every section page, search, saved
 * and theme. On mobile the section links become a horizontal scroller so the
 * bar stays one row tall.
 *
 * Chrome stays quiet on purpose: text links, ghost icon buttons, one ink
 * underline for the current section. Nothing here competes with the headlines.
 */
export function Header({
  sections = SECTIONS,
  counts,
  activeSection,
  savedCount,
  theme,
  auth,
  onToggleTheme,
  onOpenSaved,
  onOpenSearch,
}) {
  const ref = useRef(null);

  // The header changes height between mobile (extra scroller row) and
  // desktop, so publish the real height for sticky elements below it.
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    const apply = () => {
      const height = Math.round(node.getBoundingClientRect().height);
      document.documentElement.style.setProperty("--header-h", `${height}px`);
    };

    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const ghost =
    "flex h-9 items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white";

  return (
    <header
      ref={ref}
      className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#080a0d]/85"
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-4 sm:h-16 sm:px-6">
        <Link to="/" className="group flex shrink-0 items-center" aria-label="ChipSift home">
          <Logo size="md" />
        </Link>

        <nav aria-label="Sections" className="ml-6 hidden min-w-0 flex-1 items-center gap-5 lg:flex">
          {sections.map((section) => (
            <NavLink
              key={section.id}
              to={routeFor(section.id)}
              className={({ isActive }) =>
                `relative py-1 text-[13px] font-medium transition ${
                  isActive
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {section.short}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-0 -bottom-0.5 h-[1.5px] rounded-full bg-slate-900 transition-opacity dark:bg-cyan-300 ${
                      isActive || activeSection === section.id ? "opacity-100" : "opacity-0"
                    }`}
                  />
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
          <button
            type="button"
            onClick={onOpenSearch}
            className={`${ghost} hidden gap-2 px-2.5 text-[13px] sm:flex`}
            aria-label="Search all stories"
          >
            <Icon name="search" className="h-4 w-4" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden rounded border border-slate-200 px-1 text-[10px] font-semibold text-slate-400 dark:border-white/15 dark:text-slate-500 md:inline">
              /
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            className={`${ghost} w-9 justify-center sm:hidden`}
            aria-label="Search"
          >
            <Icon name="search" className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSaved}
            className={`${ghost} relative gap-1.5 px-2.5 text-[13px] font-medium`}
            aria-label={`Saved stories (${savedCount})`}
          >
            <Icon name="bookmark" className="h-4 w-4" />
            <span className="hidden md:inline">Saved</span>
            {savedCount > 0 ? (
              <span className="text-[11.5px] font-semibold tabular-nums text-cyan-700 dark:text-cyan-300">
                {savedCount > 99 ? "99+" : savedCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className={`${ghost} w-9 justify-center`}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} className="h-4 w-4" />
          </button>

          <AccountMenu auth={auth} onOpenSaved={onOpenSaved} savedCount={savedCount} />
        </div>
      </div>

      {/* Mobile section scroller: plain words with an underline, no pills. */}
      <nav
        aria-label="Sections"
        className="no-scrollbar flex gap-5 overflow-x-auto border-t border-slate-200/70 px-4 pb-2.5 pt-2 dark:border-white/[0.06] lg:hidden"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `relative whitespace-nowrap pb-1 text-[13px] font-medium transition ${
              isActive
                ? "text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:rounded-full after:bg-slate-900 dark:text-white dark:after:bg-cyan-300"
                : "text-slate-500 dark:text-slate-400"
            }`
          }
        >
          Home
        </NavLink>
        {sections.map((section) => (
          <NavLink
            key={section.id}
            to={routeFor(section.id)}
            className={({ isActive }) =>
              `relative whitespace-nowrap pb-1 text-[13px] font-medium transition ${
                isActive
                  ? "text-slate-900 after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:rounded-full after:bg-slate-900 dark:text-white dark:after:bg-cyan-300"
                  : "text-slate-500 dark:text-slate-400"
              }`
            }
          >
            {section.short}
            {counts?.[section.id] ? (
              <span className="ml-1.5 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                {counts[section.id]}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
