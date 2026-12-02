import { useState } from "react";

import { compactNumber, relativeTime } from "../lib/format.js";
import { accentFor } from "../lib/sections.js";
import { Icon } from "./Icon.jsx";
import { SmartImage } from "./SmartImage.jsx";

/**
 * Standard news card used for Devices, Semiconductors, News and Dev.
 *
 * Many publishers hotlink-protect their feed images. When one fails we drop to
 * a compact text header instead of leaving an empty 16:9 block. The meta row
 * (publisher and age) sits in the same place either way so a mixed grid still
 * lines up.
 */
export function StoryCard({ item, isSaved, onToggleSaved, sectionId, eager = false }) {
  const accent = accentFor(sectionId || item.section || item.category);
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(item.image) && !imageFailed;
  const isPaper = (item.tags || []).includes("paper");

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-lift dark:border-white/10 dark:bg-slate-900/50 dark:hover:border-white/20">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex flex-1 flex-col">
        {showImage ? (
          <SmartImage
            src={item.image}
            alt=""
            seed={item.title}
            ratio="aspect-[16/9]"
            eager={eager}
            onFail={() => setImageFailed(true)}
          />
        ) : (
          <div className={`flex h-9 items-center gap-1.5 px-3.5 ${accent.bg}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${accent.dot}`} />
            <span className={`truncate text-[10.5px] font-bold uppercase tracking-wide ${accent.text}`}>
              {isPaper ? "Research preprint" : item.source}
            </span>
          </div>
        )}

        <div className="flex flex-1 flex-col gap-2 p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className={`truncate font-medium ${accent.text}`}>{item.source}</span>
            {item.hnPoints || item.stats?.points ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/10 dark:text-amber-300">
                <Icon name="trending" className="h-2.5 w-2.5" />
                {compactNumber(item.hnPoints || item.stats.points)}
              </span>
            ) : null}
            <span className="ml-auto inline-flex shrink-0 items-center gap-1">
              <Icon name="clock" className="h-3 w-3 opacity-60" />
              {relativeTime(item.publishedAt)}
            </span>
          </div>

          <h3
            className={`clamp-3 text-[14px] font-semibold leading-snug text-slate-900 transition dark:text-white ${accent.hover}`}
          >
            {item.title}
          </h3>

          {item.summary ? (
            <p className="clamp-2 text-[12.5px] leading-relaxed text-slate-500 dark:text-slate-400">{item.summary}</p>
          ) : null}

          <div className="mt-auto flex items-center justify-between gap-2 pt-1">
            <span className="truncate text-[11px] text-slate-400 dark:text-slate-500">
              {item.rankParts?.coverage > 1 ? `${item.rankParts.coverage} outlets` : ""}
              {item.rankParts?.coverage > 1 && isPaper ? " · " : ""}
              {isPaper ? "preprint" : ""}
            </span>
            <SaveButton active={isSaved} onClick={onToggleSaved} label={item.title} />
          </div>
        </div>
      </a>
    </article>
  );
}

function SaveButton({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
      }}
      aria-pressed={active}
      aria-label={active ? `Remove ${label} from saved` : `Save ${label}`}
      className={`-m-1 shrink-0 rounded-full p-1 transition ${
        active ? "text-amber-500 dark:text-amber-300" : "text-slate-300 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300"
      }`}
    >
      <Icon name={active ? "bookmark-filled" : "bookmark"} className="h-4 w-4" />
    </button>
  );
}
