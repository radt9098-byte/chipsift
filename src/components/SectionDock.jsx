import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icon } from "./Icon.jsx";
import { SearchInput } from "./Controls.jsx";

/**
 * Floating liquid-glass dock for section pages.
 *
 * It appears once the inline controls scroll out of view, as three glass
 * "dots" (filter, sort, search). Each dot opens a small glass panel with the
 * same controls that sit at the top of the list, so the toolbar band is no
 * longer pinned across the page. With reduced motion the dock simply fades in
 * (the global reduced-motion rule neutralises the transform animation).
 */
export function SectionDock({
  show,
  filterCount = 0,
  query = "",
  sort,
  sortOptions = [],
  onSort,
  onQuery,
  onReset,
  searchPlaceholder,
  filterFields,
}) {
  const [panel, setPanel] = useState(null);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!show) setPanel(null);
  }, [show]);

  useEffect(() => {
    if (!panel) return undefined;
    const onDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setPanel(null);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setPanel(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  if (!show) return null;

  const toggle = (name) => setPanel((current) => (current === name ? null : name));

  const dotClass = (active) =>
    `glass-dot inline-flex h-11 w-11 items-center justify-center rounded-full text-slate-700 dark:text-slate-100 ${
      active ? "glass-dot-active" : ""
    }`;

  // Portal to <body>: page wrappers animate with transforms, which would
  // otherwise turn position:fixed into "fixed to the transformed ancestor"
  // and drag the dock down the document with the scroll position.
  return createPortal(
    <div
      ref={rootRef}
      className="dock-in fixed bottom-5 right-4 z-30 flex flex-col items-end gap-3 sm:bottom-7 sm:right-6"
    >
      {panel ? (
        <div className="glass-panel dock-panel-in w-[min(21rem,calc(100vw-2rem))] rounded-3xl p-3 text-slate-800 dark:text-slate-100">
          {panel === "filter" ? (
            <div className="space-y-2.5">
              <p className="px-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">
                Filters
              </p>
              <div className="flex flex-wrap gap-1.5">{filterFields}</div>
              {filterCount ? (
                <button
                  type="button"
                  onClick={() => {
                    onReset?.();
                    setPanel(null);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline dark:text-slate-300 dark:hover:text-white"
                >
                  <Icon name="close" className="h-3 w-3" />
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : null}

          {panel === "sort" ? (
            <div role="listbox" aria-label="Sort stories" className="space-y-0.5">
              {sortOptions.map((option) => {
                const selected = option.value === sort;
                return (
                  <button
                    key={option.value || "__default"}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onSort?.(option.value || "rank");
                      setPanel(null);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-left text-[13px] transition ${
                      selected
                        ? "bg-slate-900/[0.07] font-semibold text-slate-900 dark:bg-white/[0.12] dark:text-white"
                        : "text-slate-700 hover:bg-slate-900/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    }`}
                  >
                    <span>{option.label}</span>
                    {selected ? <Icon name="check" className="h-4 w-4 text-cyan-600 dark:text-cyan-300" /> : null}
                  </button>
                );
              })}
            </div>
          ) : null}

          {panel === "search" ? (
            <div>
              <p className="mb-2 px-1 text-[12px] font-semibold text-slate-600 dark:text-slate-300">Search</p>
              <SearchInput
                value={query}
                onChange={(value) => onQuery?.(value)}
                placeholder={searchPlaceholder}
                autoFocus
                onEscape={() => setPanel(null)}
                size="lg"
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="glass-capsule flex items-center gap-1.5 rounded-full p-1.5">
        <button
          type="button"
          onClick={() => toggle("filter")}
          aria-label="Filter stories"
          aria-expanded={panel === "filter"}
          className={`${dotClass(panel === "filter")} relative`}
        >
          <Icon name="filter" className="h-4 w-4" />
          {filterCount ? (
            <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 text-[10px] font-bold text-white dark:bg-cyan-300 dark:text-slate-950">
              {filterCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => toggle("sort")}
          aria-label="Sort stories"
          aria-expanded={panel === "sort"}
          className={dotClass(panel === "sort")}
        >
          <Icon name="sort" className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => toggle("search")}
          aria-label="Search this section"
          aria-expanded={panel === "search"}
          className={`${dotClass(panel === "search")} relative`}
        >
          <Icon name="search" className="h-4 w-4" />
          {query ? (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-cyan-500 ring-2 ring-white dark:bg-cyan-300 dark:ring-slate-900" />
          ) : null}
        </button>
      </div>
    </div>,
    document.body,
  );
}
