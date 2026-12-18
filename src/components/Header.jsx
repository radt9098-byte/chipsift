import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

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
  const location = useLocation();
  const navRef = useRef(null);
  const linkRefs = useRef(new Map());
  const [hoveredId, setHoveredId] = useState(null);
  const [lens, setLens] = useState(null);

  const routeActiveId = sections.find((section) => routeFor(section.id) === location.pathname)?.id;
  const activeId = activeSection || routeActiveId;
  const lensTarget = hoveredId || activeId;

  // Measure the target nav item so the glass lens can slide under it.
  const measureLens = useCallback(() => {
    const nav = navRef.current;
    const link = navRef.current && lensTarget ? linkRefs.current.get(lensTarget) : null;
    if (!nav || !link) {
      setLens((previous) => (previous ? { ...previous, visible: false } : null));
      return;
    }
    const navRect = nav.getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    setLens({
      left: rect.left - navRect.left,
      width: rect.width,
      visible: true,
    });
  }, [lensTarget]);

  useLayoutEffect(() => {
    measureLens();
    const nav = navRef.current;
    if (!nav) return undefined;
    const observer = new ResizeObserver(measureLens);
    observer.observe(nav);
    window.addEventListener("resize", measureLens);
    document.fonts?.ready?.then(measureLens).catch(() => {});
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureLens);
    };
  }, [measureLens]);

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
    "flex h-9 items-center rounded-full text-slate-500 transition duration-300 hover:bg-slate-900/[0.05] hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white";

  return (
    <header ref={ref} className="pointer-events-none sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
      <div className="pointer-events-auto mx-auto max-w-7xl">
        <div className="glass-capsule flex h-12 items-center gap-1.5 rounded-full px-2.5 sm:h-14 sm:gap-2 sm:px-3.5">
          <Link to="/" className="group flex shrink-0 items-center px-1" aria-label="ChipSift home">
            <Logo size="md" />
          </Link>

          <nav
            ref={navRef}
            aria-label="Sections"
            onMouseLeave={() => setHoveredId(null)}
            className="relative ml-3 hidden min-w-0 flex-1 items-center gap-0.5 lg:flex"
          >
            {lens ? (
              <span
                aria-hidden="true"
                className={`nav-lens ${lens.visible ? "opacity-100" : "opacity-0"}`}
                style={{
                  transform: `translate3d(${lens.left}px, -50%, 0)`,
                  width: `${lens.width}px`,
                }}
              />
            ) : null}
            {sections.map((section) => (
              <NavLink
                key={section.id}
                to={routeFor(section.id)}
                ref={(node) => {
                  if (node) linkRefs.current.set(section.id, node);
                  else linkRefs.current.delete(section.id);
                }}
                onMouseEnter={() => setHoveredId(section.id)}
                onFocus={() => setHoveredId(section.id)}
                onBlur={() => setHoveredId(null)}
                className={`relative z-10 whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-medium transition-colors duration-300 ${
                  activeId === section.id
                    ? "text-cyan-700 dark:text-cyan-300"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {section.short}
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
              <kbd className="hidden rounded-md border border-slate-900/10 px-1 text-[10px] font-semibold text-slate-400 dark:border-white/15 dark:text-slate-500 md:inline">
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

        {/* Mobile section scroller: a second, slimmer capsule beneath the main bar. */}
        <div className="glass-capsule mt-2 rounded-full px-2.5 py-1.5 lg:hidden">
          <nav aria-label="Sections" className="no-scrollbar flex items-center gap-1 overflow-x-auto">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `shrink-0 whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-[12.5px] font-medium transition ${
                  isActive
                    ? "nav-chip-active text-cyan-700 dark:text-cyan-300"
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
                  `shrink-0 whitespace-nowrap rounded-full border border-transparent px-2.5 py-1 text-[12.5px] font-medium transition ${
                    isActive
                      ? "nav-chip-active text-cyan-700 dark:text-cyan-300"
                      : "text-slate-500 dark:text-slate-400"
                  }`
                }
              >
                {section.short}
                {counts?.[section.id] ? (
                  <span className="ml-1 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                    {counts[section.id]}
                  </span>
                ) : null}
              </NavLink>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
}
