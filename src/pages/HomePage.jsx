import { useMemo } from "react";
import { Link } from "react-router-dom";

import { useHome } from "../hooks/useData.js";
import { useChrome } from "../lib/chrome.js";
import { useSeo } from "../lib/seo.js";
import { HOME_ORDER, SECTION_BY_ID, SECTIONS, routeFor, accentFor } from "../lib/sections.js";
import { Hero } from "../components/Hero.jsx";
import { SectionPreview } from "../components/SectionPreview.jsx";
import { Spinner, EmptyState } from "../components/ui.jsx";
import { Icon } from "../components/Icon.jsx";

/**
 * Homepage: one lead story plus four runner-ups, then a short, ranked preview
 * of every section. Each preview ends in a link to the section's own page.
 */
export function HomePage() {
  const { data, status, error, reload } = useHome();
  const { isSaved, onToggleSaved } = useChrome();

  useSeo({
    title: "ChipSift - Your daily bit of what's next in tech",
    description:
      "Daily hardware, semiconductor, open source, video, developer and free AI course news, ranked by importance. Updated every day.",
    path: "/",
  });

  const heroItems = useMemo(() => {
    if (!data?.hero?.length) return [];
    const known = new Map();
    for (const items of Object.values(data.sections || {})) {
      for (const item of items) known.set(item.id, item);
    }
    return data.hero
      .map((item) => known.get(item.id) || item)
      .filter(Boolean);
  }, [data]);

  if (status === "loading") return <Loading />;
  if (status === "error" || !data) return <LoadError error={error} onRetry={reload} />;

  const sources = data.sources || [];
  const statusInfo = {
    degraded: sources.filter((source) => !source.ok).length,
    reason: sources
      .filter((source) => !source.ok)
      .map((source) => `${source.name}: ${source.error}`)
      .join("\n"),
    durationMs: data.meta?.durationMs,
  };

  const previews = HOME_ORDER.map((id) => SECTION_BY_ID[id])
    .filter(Boolean)
    .map((section) => ({
      section,
      items: data.sections?.[section.id] || [],
      total: data.counts?.[section.id] || 0,
    }));

  return (
    <>
      <Hero
        items={heroItems}
        updatedAt={data.generatedAt}
        totals={data.totals?.kept}
        status={statusInfo}
        isSaved={isSaved}
        onToggleSaved={onToggleSaved}
      />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="space-y-11 sm:space-y-14">
          {previews.map(({ section, items, total }) => (
            <SectionPreview
              key={section.id}
              section={section}
              items={items}
              total={total}
              isSaved={isSaved}
              onToggleSaved={onToggleSaved}
            />
          ))}
        </div>

        <SectionIndex counts={data.counts} />
      </div>
    </>
  );
}

/** A plain list of every section, so the homepage has an obvious map. */
function SectionIndex({ counts }) {
  return (
    <section className="mt-14 rounded-2xl border border-slate-200 bg-white/60 p-5 dark:border-white/10 dark:bg-white/[0.02] sm:p-6">
      <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">All sections</h2>
      <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400">
        The homepage shows a short preview. Each section page has the full list with search, filters and sorting.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {SECTIONS.map((section) => {
          const accent = accentFor(section.id);
          return (
            <Link
              key={section.id}
              to={routeFor(section.id)}
              className={`group flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:-translate-y-0.5 hover:shadow-card dark:border-white/10 dark:bg-slate-900/50 ${accent.border}`}
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${accent.dot}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-slate-800 dark:text-slate-100">
                  {section.label}
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {section.blurb}
                </span>
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-slate-400">
                {counts?.[section.id] || 0}
              </span>
              <Icon
                name="chevron-right"
                className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-slate-500 dark:text-slate-600"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function Loading() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
      <Spinner className="h-6 w-6 text-cyan-500" />
      <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Loading today's stories...</p>
    </div>
  );
}

function LoadError({ error, onRetry }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <EmptyState
        icon="alert"
        title="The daily data did not load"
        hint={`${error || "The homepage file is missing."} If you are running this locally, run the fetch script first.`}
      />
      <div className="mt-4 flex justify-center">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-[12.5px] font-semibold text-white dark:bg-white dark:text-slate-900"
        >
          <Icon name="refresh" className="h-3.5 w-3.5" />
          Try again
        </button>
      </div>
    </div>
  );
}
