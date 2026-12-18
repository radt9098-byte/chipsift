import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useSection, useHome } from "../hooks/useData.js";
import { prefersReducedMotion } from "../hooks/useMotion.js";
import { useChrome } from "../lib/chrome.js";
import { useSeo } from "../lib/seo.js";
import { SECTION_BY_ID, SORT_OPTIONS } from "../lib/sections.js";
import { applyFilters, activeFilterCount, buildFacets } from "../lib/filter.js";
import { ItemCard, itemGridClass } from "../components/ItemCard.jsx";
import { Reveal } from "../components/Reveal.jsx";
import { FilterSelect, SearchInput } from "../components/Controls.jsx";
import { SectionDock } from "../components/SectionDock.jsx";
import { EmptyState, Spinner } from "../components/ui.jsx";
import { Icon } from "../components/Icon.jsx";
import { PlayStrip } from "../components/PlayStrip.jsx";

const PAGE_SIZE = 24;

/** Human labels for the tag facet. Falls back to the raw tag. */
const TAG_LABELS = {
  gaming: "General",
  esports: "Esports",
  gamepass: "Subscriptions",
  indie: "Indie",
  release: "Releases",
};

/**
 * One full section: the whole ranked list, search, facet filters, sorting and
 * "load more". Reached from the homepage preview and from the header.
 */
export function SectionPage({ sectionId }) {
  const section = SECTION_BY_ID[sectionId];
  const { data, status, error, reload } = useSection(sectionId);
  const home = useHome();
  const { isSaved, onToggleSaved } = useChrome();

  useSeo({
    title: section ? `${section.label} - ChipSift` : "ChipSift",
    description: section
      ? `${section.blurb}. Updated daily on ChipSift, your daily bit of what's next in tech.`
      : undefined,
    path: section ? `/${section.slug}` : "/",
    noindex: !section,
  });

  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState({});
  const [sort, setSort] = useState("rank");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const controlsRef = useRef(null);
  const [showDock, setShowDock] = useState(false);

  const items = data?.items || [];
  const kind = section?.kind || "story";

  // The floating glass dots only appear once the inline controls have scrolled
  // away under the header capsule.
  useEffect(() => {
    const node = controlsRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShowDock(false);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setShowDock(!entry.isIntersecting);
      },
      { rootMargin: "-84px 0px 0px 0px", threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [status, items.length]);

  const sourceOptions = useMemo(() => {
    const counts = new Map();
    for (const item of items) counts.set(item.source, (counts.get(item.source) || 0) + 1);
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([value, count]) => ({ value, label: value, count }));
  }, [items]);

  const facets = useMemo(() => buildFacets(items, kind), [items, kind]);

  const filtered = useMemo(
    () => applyFilters(items, { query, filters, sort }),
    [items, query, filters, sort],
  );

  const shown = filtered.slice(0, visible);
  const filterCount = activeFilterCount(filters);

  const reset = () => {
    setQuery("");
    setFilters({});
    setSort("rank");
    setVisible(PAGE_SIZE);
  };

  const update = (patch) => {
    setFilters((current) => ({ ...current, ...patch }));
    setVisible(PAGE_SIZE);
  };

  if (!section) return null;

  const updatedAt = data?.generatedAt || home.data?.generatedAt;
  const sortOptions = SORT_OPTIONS[kind] || SORT_OPTIONS.story;

  const applyQuery = (value) => {
    setQuery(value);
    setVisible(PAGE_SIZE);
  };

  const applySort = (value) => {
    setSort(value || "rank");
    setVisible(PAGE_SIZE);
  };

  const filterFields = (
    <>
      <FilterSelect
        label="Source"
        value={filters.source || ""}
        options={sourceOptions}
        onChange={(value) => update({ source: value })}
      />
      {kind === "repo" ? (
        <FilterSelect
          label="Language"
          value={filters.language || ""}
          options={facets.language || []}
          onChange={(value) => update({ language: value })}
        />
      ) : null}
      {kind === "video" ? (
        <FilterSelect
          label="Channel"
          value={filters.channel || ""}
          options={facets.channel || []}
          onChange={(value) => update({ channel: value })}
          allLabel="All channels"
        />
      ) : null}
      {section.id === "games" && facets.tag?.length ? (
        <FilterSelect
          label="Topic"
          value={filters.tag || ""}
          options={facets.tag.slice(0, 12).map((option) => ({
            ...option,
            label: TAG_LABELS[option.value] || option.value,
          }))}
          onChange={(value) => update({ tag: value })}
          allLabel="All topics"
        />
      ) : null}
      {kind === "course" ? (
        <>
          <FilterSelect
            label="Level"
            value={filters.level || ""}
            options={facets.level || []}
            onChange={(value) => update({ level: value })}
          />
          <FilterSelect
            label="Provider"
            value={filters.provider || ""}
            options={facets.provider || []}
            onChange={(value) => update({ provider: value })}
          />
        </>
      ) : null}
    </>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 pb-4 pt-5 sm:px-6 sm:pt-7">
      <div className="mb-5 flex items-center gap-1.5 text-[12px] text-slate-500 dark:text-slate-400">
        <Link
          to="/"
          className="inline-flex items-center gap-1 font-medium transition hover:text-slate-900 dark:hover:text-white"
        >
          <Icon name="arrow-left" className="h-3.5 w-3.5" />
          Home
        </Link>
        <Icon name="chevron-right" className="h-3 w-3 text-slate-300 dark:text-slate-600" />
        <span className="font-medium text-slate-700 dark:text-slate-200">{section.label}</span>
      </div>

      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-slate-900/[0.07] pb-5 dark:border-white/[0.08]">
        <div className="min-w-0">
          {/* The item count sits outside the h1 so the page's main heading is
              just the section name. Search engines were reading the badge as
              part of the heading ("Hardware & Devices110"). */}
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-[30px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[40px]">
              {section.label}
            </h1>
            {items.length ? (
              <span className="text-[13px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                {items.length}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-[14px] text-slate-500 dark:text-slate-400">{section.blurb}</p>
        </div>
        {section.id === "videos" ? (
          <p className="max-w-xs text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
            Only hand-picked channels, last 30 days. No Shorts, no live streams, no recommendations.
          </p>
        ) : null}
      </header>

      {/* The arcade lives above the news on the Games page, and only there. */}
      {section.id === "games" ? <PlayStrip accent={section.accent} /> : null}

      {status === "loading" ? (
        <div className="flex flex-col items-center justify-center gap-3 py-24">
          <Spinner className="h-6 w-6 text-cyan-500" />
          <p className="text-[12.5px] text-slate-500 dark:text-slate-400">Loading {section.label.toLowerCase()}...</p>
        </div>
      ) : status === "error" ? (
        <div className="py-10">
          <EmptyState
            icon="alert"
            title="This section did not load"
            hint={error || "The daily file for this section is missing."}
          />
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={reload}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-[12.5px] font-semibold text-white dark:bg-white dark:text-slate-900"
            >
              <Icon name="refresh" className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        </div>
      ) : !items.length ? (
        <div className="py-10">
          <EmptyState
            icon={kind === "course" ? "book" : "alert"}
            title={`No ${section.label.toLowerCase()} collected yet`}
            hint="The daily job fills this section from free public sources. If it stays empty, check the build log for a failed fetch."
          />
        </div>
      ) : (
        <>
          <div ref={controlsRef} className="mt-5 flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {filterFields}
              {filterCount || query ? (
                <button
                  type="button"
                  onClick={reset}
                  className="glass-field inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white"
                >
                  <Icon name="close" className="h-3 w-3" />
                  Reset
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <FilterSelect
                label="Sort"
                value={sort}
                options={sortOptions}
                onChange={applySort}
                allLabel={null}
              />
              <div className="min-w-0 flex-1 lg:w-56">
                <SearchInput
                  value={query}
                  onChange={applyQuery}
                  placeholder={`Search ${section.short.toLowerCase()}...`}
                />
              </div>
            </div>
          </div>

          <SectionDock
            show={showDock}
            filterCount={filterCount}
            query={query}
            sort={sort}
            sortOptions={sortOptions}
            onSort={applySort}
            onQuery={applyQuery}
            onReset={reset}
            searchPlaceholder={`Search ${section.short.toLowerCase()}...`}
            filterFields={filterFields}
          />

          <div className="mt-3 flex items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-slate-400">
            <span>
              Showing <strong className="font-semibold text-slate-700 dark:text-slate-200">{shown.length}</strong> of{" "}
              <strong className="font-semibold text-slate-700 dark:text-slate-200">{filtered.length}</strong>
              {filtered.length !== items.length ? ` (${items.length} total)` : ""}
            </span>
            {updatedAt ? <span className="hidden sm:inline">Updated {relativeDay(updatedAt)}</span> : null}
          </div>

          {filtered.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                title="Nothing matches those filters"
                hint="Try a different source or clear the search box."
                icon="filter"
              />
            </div>
          ) : (
            <>
              <div className={`mt-5 ${itemGridClass(section.id)}`}>
                {shown.map((item, index) => (
                  <Reveal key={item.id} className="h-full" delay={(index % 8) * 45}>
                    <ItemCard
                      item={{ ...item, section: section.id }}
                      sectionId={section.id}
                      isSaved={isSaved(item.id)}
                      onToggleSaved={() => onToggleSaved(item)}
                      eager={index < 6}
                    />
                  </Reveal>
                ))}
              </div>

              {filtered.length > shown.length ? (
                <div className="mt-6 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVisible((value) => value + PAGE_SIZE)}
                    className="glass-field inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-[13px] font-semibold text-slate-900 hover:text-cyan-700 dark:text-white dark:hover:text-cyan-300"
                  >
                    Load more
                    <span className="font-normal tabular-nums text-slate-400 dark:text-slate-500">
                      {filtered.length - shown.length} left
                    </span>
                    <Icon name="chevron-down" className="h-3.5 w-3.5" />
                  </button>
                  {visible > PAGE_SIZE ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVisible(PAGE_SIZE);
                        window.scrollTo({
                          top: 0,
                          behavior: prefersReducedMotion() ? "auto" : "smooth",
                        });
                      }}
                      className="text-[11.5px] font-medium text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      Back to top
                    </button>
                  ) : null}
                </div>
              ) : filtered.length > PAGE_SIZE ? (
                <p className="mt-6 text-center text-[11.5px] text-slate-400 dark:text-slate-500">
                  That is every item in this view.
                </p>
              ) : null}
            </>
          )}

          <div className="mt-12 border-t border-slate-200 pt-6 dark:border-white/[0.08]">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-600 underline decoration-slate-300 underline-offset-4 transition hover:text-slate-900 hover:decoration-slate-900 dark:text-slate-300 dark:decoration-slate-600 dark:hover:text-white dark:hover:decoration-white"
            >
              <Icon name="arrow-left" className="h-3.5 w-3.5" />
              Back to home
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function relativeDay(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

