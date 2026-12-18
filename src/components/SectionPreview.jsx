import { Link } from "react-router-dom";

import { accentFor, routeFor } from "../lib/sections.js";
import { ItemCard } from "./ItemCard.jsx";
import { Reveal } from "./Reveal.jsx";
import { Icon } from "./Icon.jsx";

/**
 * A short homepage preview of one section.
 *
 * The point is a taste, not the archive: a handful of top-ranked items and one
 * clear way into the section page. The count is chosen so the grid always
 * fills its rows - four cards for the story and video desks, three for repos
 * and courses - never an orphan card beside empty columns.
 */
export function SectionPreview({ section, items, total, isSaved, onToggleSaved }) {
  const accent = accentFor(section.id);
  const href = routeFor(section.id);
  const isThreeUp = section.id === "opensource" || section.id === "courses";
  const limit = isThreeUp ? 3 : 4;
  const shown = (items || []).slice(0, limit);
  const remaining = Math.max(0, (total || shown.length) - shown.length);

  return (
    <Reveal as="section" aria-labelledby={`${section.id}-heading`} className="scroll-mt-24">
      <div className="mb-5 flex items-end justify-between gap-4 border-b border-slate-900/[0.07] pb-3 dark:border-white/[0.08]">
        <div className="min-w-0">
          <h2
            id={`${section.id}-heading`}
            className="font-display text-[22px] font-bold tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[26px]"
          >
            {section.label}
            {total ? (
              <span className="ml-2 align-middle font-sans text-[13px] font-medium tabular-nums text-slate-400 dark:text-slate-500">
                {total}
              </span>
            ) : null}
          </h2>
          <p className="mt-1 text-[13px] text-slate-500 dark:text-slate-400">{section.blurb}</p>
        </div>

        <Link
          to={href}
          className="group hidden shrink-0 items-center gap-1 pb-0.5 text-[13px] font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 transition hover:decoration-slate-900 dark:text-white dark:decoration-slate-600 dark:hover:decoration-white sm:inline-flex"
        >
          {remaining > 0 ? `See all ${total}` : "See all"}
          <Icon
            name="arrow-right"
            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      </div>

      {shown.length ? (
        <div
          className={
            isThreeUp
              ? "grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-3"
              : "grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-4"
          }
        >
          {shown.map((item, index) => (
            <Reveal key={item.id} className="h-full" delay={index * 70}>
              <ItemCard
                item={{ ...item, section: section.id }}
                sectionId={section.id}
                isSaved={isSaved(item.id)}
                onToggleSaved={() => onToggleSaved(item)}
                eager={index < 4 && section.id !== "courses"}
              />
            </Reveal>
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-[13px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Nothing collected for this section today.{" "}
          <Link to={href} className={`font-semibold underline-offset-4 hover:underline ${accent.text}`}>
            Open the section
          </Link>
        </div>
      )}

      <div className="mt-6 text-center sm:hidden">
        <Link
          to={href}
          className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-900 underline decoration-slate-300 underline-offset-4 dark:text-white dark:decoration-slate-600"
        >
          See all {section.label}
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </Reveal>
  );
}
