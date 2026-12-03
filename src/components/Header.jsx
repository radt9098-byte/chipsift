import { useEffect, useRef } from "react";
import { Link, NavLink } from "react-router-dom";

import { accentFor, SECTIONS, routeFor } from "../lib/sections.js";
import { AccountMenu } from "./AccountMenu.jsx";
import { Icon } from "./Icon.jsx";
import { Logo } from "./Logo.jsx";

/**
 * Sticky top navigation: brand, a link to every section page, search, saved
 * and theme. On mobile the section links become a horizontal scroller so the
 * bar stays one row tall.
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

  return (
    <header
      ref={ref}
      className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/80"
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:h-16 sm:px-6">
        <Link to="/" className="group flex shrink-0 items-center" aria-label="ChipSift home">
          <Logo size="md" />
        </Link>

        <nav aria-label="Sections" className="ml-2 hidden min-w-0 flex-1 items-center gap-1 lg:flex">
          {sections.map((section) => (
            <NavLink
              key={section.id}
              to={routeFor(section.id)}
              className={({ isActive }) =>
                `group relative rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition ${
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
                    className={`absolute inset-x-2.5 -bottom-[1px] h-[2px] rounded-full transition-opacity ${
                      isActive || activeSection === section.id ? "opacity-100" : "opacity-0"
                    } ${accentFor(section.id).dot}`}
                  />
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            className="hidden h-9 items-center gap-2 rounded-full border border-slate-200 bg-white/70 px-3 text-[13px] text-slate-500 transition hover:border-slate-300 hover:text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:hover:border-white/20 dark:hover:text-white sm:flex"
            aria-label="Search all stories"
          >
            <Icon name="search" className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Search</span>
            <kbd className="hidden rounded border border-slate-200 px-1 text-[10px] font-semibold text-slate-400 dark:border-white/10 dark:text-slate-500 md:inline">
              /
            </kbd>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/70 text-slate-500 transition hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-400 dark:hover:text-white sm:hidden"
            aria-label="Search"
          >
            <Icon name="search" className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSaved}
            className="relative flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white/70 px-2.5 text-[13px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
            aria-label={`Saved stories (${savedCount})`}
          >
            <Icon name="bookmark" className="h-4 w-4" />
            <span className="hidden md:inline">Saved</span>
            {savedCount > 0 ? (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-slate-900">
                {savedCount > 99 ? "99+" : savedCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white/70 text-slate-500 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} className="h-4 w-4" />
          </button>

          <AccountMenu auth={auth} onOpenSaved={onOpenSaved} savedCount={savedCount} />
        </div>
      </div>

      {/* Mobile section scroller */}
      <nav
        aria-label="Sections"
        className="no-scrollbar flex gap-1 overflow-x-auto border-t border-slate-200/60 px-3 pb-2 pt-1.5 dark:border-white/5 lg:hidden"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${
              isActive
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300"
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
              `whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-medium transition ${
                isActive
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300"
              }`
            }
          >
            {section.short}
            {counts?.[section.id] ? (
              <span className="ml-1.5 text-[10px] opacity-60">{counts[section.id]}</span>
            ) : null}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
