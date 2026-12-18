import { Link } from "react-router-dom";

import { relativeTime, longDateTime } from "../lib/format.js";
import { SECTION_BY_ID, accentFor, routeFor } from "../lib/sections.js";
import { Icon } from "./Icon.jsx";
import { BookmarkButton } from "./ui.jsx";

/**
 * Homepage hero: the single biggest story plus four runner-ups.
 *
 * The lead carries the headline at display size; the runner-ups are a ranked,
 * ruled list beside it so the strip shows breadth instead of four versions of
 * the same topic. No glow, no chips: type and space do the work.
 */
export function Hero({ items = [], updatedAt, totals, status, isSaved, onToggleSaved }) {
  if (!items.length) return null;
  const [lead, ...rest] = items;
  const leadSection = lead.section || lead.category;
  const leadAccent = accentFor(leadSection);

  return (
    <section className="border-b border-slate-200/80 dark:border-white/[0.08]">
      <div className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 sm:pb-12 sm:pt-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-slate-500 dark:text-slate-400">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            Updated {relativeTime(updatedAt)}
          </span>
          <span title={longDateTime(updatedAt)}>{totals || 0} stories today</span>
          <span className="hidden sm:inline">From free public feeds, refreshed daily</span>
          {status?.degraded ? (
            <span className="text-amber-600 dark:text-amber-400" title={status.reason}>
              {status.degraded} source{status.degraded === 1 ? "" : "s"} unavailable
            </span>
          ) : null}
        </div>

        <div className="mt-5 grid gap-x-10 gap-y-9 sm:mt-7 lg:grid-cols-12">
          <div className="lg:col-span-7 xl:col-span-8">
            <LeadStory
              item={lead}
              sectionId={leadSection}
              isSaved={isSaved(lead.id)}
              onToggleSaved={() => onToggleSaved(lead)}
              accent={leadAccent}
            />
          </div>

          <aside className="lg:col-span-5 xl:col-span-4" aria-label="Also today">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-2 dark:border-white/[0.08]">
              <h2 className="font-display text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                Also today
              </h2>
              <span className="text-[12px] text-slate-500 dark:text-slate-400">{rest.length} more</span>
            </div>
            <ol className="divide-y divide-slate-200/80 dark:divide-white/[0.07]">
              {rest.map((item, index) => (
                <RunnerUp
                  key={item.id}
                  item={item}
                  rank={index + 2}
                  isSaved={isSaved(item.id)}
                  onToggleSaved={() => onToggleSaved(item)}
                />
              ))}
            </ol>
          </aside>
        </div>
      </div>
    </section>
  );
}

function LeadStory({ item, sectionId, isSaved, onToggleSaved, accent }) {
  const section = SECTION_BY_ID[sectionId];
  const isVideo = sectionId === "videos";
  const label = isVideo ? "Watch on YouTube" : "Read the story";

  return (
    <article className="group">
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="relative block aspect-[16/9] w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-800/70"
        tabIndex={-1}
        aria-hidden="true"
      >
        {item.image ? (
          <img
            src={item.image}
            alt=""
            loading="eager"
            fetchPriority="high"
            className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.02]"
          />
        ) : (
          <span
            className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${accent.gradient}`}
          >
            <span className="font-display text-[15px] font-semibold text-white/50">
              {section?.label || item.source}
            </span>
          </span>
        )}
        {isVideo ? (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-slate-900 shadow-lg transition group-hover:scale-105">
              <Icon name="play" className="ml-0.5 h-6 w-6" />
            </span>
          </span>
        ) : null}
      </a>

      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
          <Link
            to={routeFor(sectionId)}
            className={`font-semibold underline-offset-4 hover:underline ${accent.text}`}
          >
            {section?.label || item.source}
          </Link>
          <span className="text-slate-400 dark:text-slate-500">{item.source}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="text-slate-500 dark:text-slate-400">{relativeTime(item.publishedAt)}</span>
        </div>

        <h1 className="mt-2 font-display text-[28px] font-bold leading-[1.08] tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[38px] xl:text-[42px]">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="decoration-slate-300 underline-offset-[6px] transition hover:underline dark:decoration-slate-600"
          >
            {item.title}
          </a>
        </h1>

        {item.summary ? (
          <p className="clamp-2 mt-3 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            {item.summary}
          </p>
        ) : null}

        <div className="mt-4 flex items-center gap-2">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 transition hover:decoration-slate-900 dark:text-white dark:decoration-slate-600 dark:hover:decoration-white"
          >
            {label}
          </a>
          <BookmarkButton
            active={isSaved}
            onClick={onToggleSaved}
            label={item.title}
            className="-ml-1 h-8 w-8"
          />
        </div>
      </div>
    </article>
  );
}

function RunnerUp({ item, rank, isSaved, onToggleSaved }) {
  const sectionId = item.section || item.category;
  const section = SECTION_BY_ID[sectionId];
  const accent = accentFor(sectionId);

  return (
    <li className="group flex items-start gap-3 py-3">
      <span className="w-5 shrink-0 pt-0.5 font-display text-[13px] font-bold tabular-nums text-slate-300 dark:text-slate-600">
        {rank}
      </span>
      <div className="min-w-0 flex-1">
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="block">
          <h3 className="clamp-2 text-[14px] font-semibold leading-snug text-slate-900 underline-offset-4 transition group-hover:underline dark:text-slate-100">
            {item.title}
          </h3>
        </a>
        <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
          <span className={`shrink-0 font-medium ${accent.text}`}>{section?.short}</span>
          <span className="truncate text-slate-400 dark:text-slate-500">{item.source}</span>
          <span aria-hidden="true" className="shrink-0 text-slate-300 dark:text-slate-600">
            ·
          </span>
          <span className="whitespace-nowrap">{relativeTime(item.publishedAt)}</span>
        </p>
      </div>
      <BookmarkButton
        active={isSaved}
        onClick={onToggleSaved}
        label={item.title}
        className="-mr-1 -mt-1 h-8 w-8"
      />
    </li>
  );
}
