import { Link } from "react-router-dom";

import { accentFor, routeFor } from "../lib/sections.js";
import { ItemCard, itemGridClass } from "./ItemCard.jsx";
import { Icon } from "./Icon.jsx";

/**
 * A short homepage preview of one section.
 *
 * The point is a taste, not the archive: five top-ranked items and one clear
 * way into the section page. The full list, search and filters live there.
 */
export function SectionPreview({ section, items, total, isSaved, onToggleSaved }) {
  const accent = accentFor(section.id);
  const href = routeFor(section.id);
  const shown = items || [];
  const remaining = Math.max(0, (total || shown.length) - shown.length);

  return (
    <section aria-labelledby={`${section.id}-heading`} className="scroll-mt-24">
      <div className="mb-3.5 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2
            id={`${section.id}-heading`}
            className="flex items-center gap-2 font-display text-[19px] font-bold tracking-tight text-slate-900 dark:text-white sm:text-[21px]"
          >
            <span className={`h-4 w-1 rounded-full ${accent.dot}`} />
            {section.label}
            {total ? (
              <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-500 dark:bg-white/5 dark:text-slate-400">
                {total}
              </span>
            ) : null}
          </h2>
          <p className="mt-0.5 pl-3 text-[12px] text-slate-500 dark:text-slate-400">{section.blurb}</p>
        </div>

        <Link
          to={href}
          className={`group hidden shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition sm:inline-flex ${accent.bg} ${accent.text} border-transparent hover:border-slate-300 dark:hover:border-white/20`}
        >
          {remaining > 0 ? `See all ${total}` : "See all"}
          <Icon
            name="arrow-right"
            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      </div>

      {shown.length ? (
        <div className={itemGridClass(section.id)}>
          {shown.map((item, index) => (
            <ItemCard
              key={item.id}
              item={{ ...item, section: section.id }}
              sectionId={section.id}
              isSaved={isSaved(item.id)}
              onToggleSaved={() => onToggleSaved(item)}
              eager={index < 4 && section.id !== "courses"}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/50 px-4 py-8 text-center text-[12.5px] text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
          Nothing collected for this section today.{" "}
          <Link to={href} className={`font-semibold ${accent.text}`}>
            Open the section
          </Link>
        </div>
      )}

      <div className="mt-3 flex justify-center sm:hidden">
        <Link
          to={href}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-[12.5px] font-semibold ${accent.bg} ${accent.text} border-transparent`}
        >
          See all {section.label}
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}

