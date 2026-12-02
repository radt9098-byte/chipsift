import { Link } from "react-router-dom";

import { relativeTime, longDateTime, duration } from "../lib/format.js";
import { SECTION_BY_ID, accentFor, routeFor } from "../lib/sections.js";
import { Icon } from "./Icon.jsx";
import { BookmarkButton } from "./ui.jsx";

/**
 * Homepage hero: the single biggest story plus four runner-ups.
 *
 * Runner-ups keep a small section tag so the strip shows breadth instead of
 * four versions of the same topic.
 */
export function Hero({ items = [], updatedAt, totals, status, isSaved, onToggleSaved }) {
  if (!items.length) return null;
  const [lead, ...rest] = items;
  const leadSection = lead.section || lead.category;
  const leadAccent = accentFor(leadSection);

  return (
    <section className="relative overflow-hidden border-b border-slate-200/70 dark:border-white/10">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[52rem] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-3xl dark:bg-cyan-500/10" />
      <div className="relative mx-auto max-w-7xl px-4 pb-6 pt-6 sm:px-6 sm:pb-8 sm:pt-8">
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-pulse-ring rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Updated {relativeTime(updatedAt)}
          </span>
          <span className="text-slate-300 dark:text-slate-700">/</span>
          <span title={longDateTime(updatedAt)}>{totals || 0} stories today</span>
          <span className="text-slate-300 dark:text-slate-700">/</span>
          <span className="hidden sm:inline">Refreshes daily from free public feeds</span>
          {status?.degraded ? (
            <>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="text-amber-600 dark:text-amber-400" title={status.reason}>
                {status.degraded} source{status.degraded === 1 ? "" : "s"} unavailable
              </span>
            </>
          ) : null}
          {status?.durationMs ? (
            <span className="ml-auto hidden items-center gap-1 md:inline-flex">
              <Icon name="refresh" className="h-3 w-3" />
              built in {duration(status.durationMs)}
            </span>
          ) : null}
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
          <LeadStory
            item={lead}
            sectionId={leadSection}
            isSaved={isSaved(lead.id)}
            onToggleSaved={() => onToggleSaved(lead)}
            accent={leadAccent}
          />

          <div className="flex flex-col divide-y divide-slate-200/80 overflow-hidden rounded-2xl border border-slate-200 bg-white/70 dark:divide-white/5 dark:border-white/10 dark:bg-white/[0.03]">
            <div className="flex items-center justify-between px-4 py-2.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                Also today
              </h2>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">{rest.length} more</span>
            </div>
            {rest.map((item) => (
              <RunnerUp
                key={item.id}
                item={item}
                isSaved={isSaved(item.id)}
                onToggleSaved={() => onToggleSaved(item)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function LeadStory({ item, sectionId, isSaved, onToggleSaved, accent }) {
  const section = SECTION_BY_ID[sectionId];
  const isVideo = sectionId === "videos";

  return (
    <article className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card transition hover:shadow-lift dark:border-white/10 dark:bg-slate-900/60">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="block">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
          {item.image ? (
            <img
              src={item.image}
              alt=""
              loading="eager"
              fetchPriority="high"
              className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
            />
          ) : null}
          <div className={`absolute inset-0 bg-gradient-to-br ${accent.gradient}`} />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
          {isVideo ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg transition group-hover:scale-105">
                <Icon name="play" className="ml-0.5 h-6 w-6" />
              </span>
            </div>
          ) : null}
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5">
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] font-medium text-white/80">
              <Link
                to={routeFor(sectionId)}
                onClick={(event) => event.stopPropagation()}
                className="rounded-full bg-white/15 px-2 py-0.5 backdrop-blur transition hover:bg-white/25"
              >
                {section?.label || item.source}
              </Link>
              <span className="rounded-full bg-white/10 px-2 py-0.5 backdrop-blur">{item.source}</span>
              <span>{relativeTime(item.publishedAt)}</span>
            </div>
            <h1 className="clamp-3 max-w-2xl font-display text-[22px] font-bold leading-tight text-white sm:text-[27px]">
              {item.title}
            </h1>
          </div>
        </div>
        <div className="space-y-2 p-4 sm:p-5">
          {item.summary ? (
            <p className="clamp-2 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">{item.summary}</p>
          ) : null}
          <div className="flex items-center justify-between gap-3">
            <span className={`inline-flex items-center gap-1 text-[12px] font-semibold ${accent.text}`}>
              {isVideo ? "Watch on YouTube" : "Read the story"}
              <Icon name="external" className="h-3.5 w-3.5" />
            </span>
            <BookmarkButton
              active={isSaved}
              onClick={onToggleSaved}
              label={item.title}
              className="h-7 w-7"
            />
          </div>
        </div>
      </a>
    </article>
  );
}

function RunnerUp({ item, isSaved, onToggleSaved }) {
  const sectionId = item.section || item.category;
  const section = SECTION_BY_ID[sectionId];
  const accent = accentFor(sectionId);

  return (
    <div className="group relative flex gap-3 px-3 py-3 transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 gap-3">
        {item.image ? (
          <div className="relative hidden h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800 sm:block">
            <img src={item.image} alt="" loading="lazy" className="h-full w-full object-cover" />
          </div>
        ) : null}
        <div className="min-w-0">
          <p className="clamp-2 text-[13px] font-semibold leading-snug text-slate-800 transition dark:text-slate-100">
            {item.title}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className={`shrink-0 font-medium ${accent.text}`}>{section?.short}</span>
            <span className="text-slate-300 dark:text-slate-700">.</span>
            <span className="truncate">{item.source}</span>
            <span className="text-slate-300 dark:text-slate-700">.</span>
            <span className="whitespace-nowrap">{relativeTime(item.publishedAt)}</span>
          </p>
        </div>
      </a>
      <BookmarkButton
        active={isSaved}
        onClick={onToggleSaved}
        label={item.title}
        className="h-7 w-7 shrink-0"
      />
    </div>
  );
}
