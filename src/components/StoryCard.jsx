import { useState } from "react";

import { compactNumber, relativeTime } from "../lib/format.js";
import { accentFor } from "../lib/sections.js";
import { Icon } from "./Icon.jsx";
import { SmartImage } from "./SmartImage.jsx";

/**
 * Standard news card used for Devices, Semiconductors, News and Dev.
 *
 * Flat by design: a picture, a small meta line, the headline and a short
 * summary. Many publishers hotlink-protect their feed images; when one fails
 * the card simply starts at the meta line instead of leaving an empty 16:9
 * block, so the headline still has room.
 */
export function StoryCard({ item, isSaved, onToggleSaved, sectionId, eager = false }) {
  const accent = accentFor(sectionId || item.section || item.category);
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(item.image) && !imageFailed;
  const isPaper = (item.tags || []).includes("paper");

  return (
    <article className="group glass-card glass-sheen flex h-full flex-col overflow-hidden rounded-2xl p-3">
      <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex flex-1 flex-col">
        {showImage ? (
          <SmartImage
            src={item.image}
            alt=""
            seed={item.title}
            ratio="aspect-[16/9]"
            eager={eager}
            className="rounded-xl"
            onFail={() => setImageFailed(true)}
          />
        ) : null}

        <div
          className={`flex flex-1 flex-col gap-1.5 ${showImage ? "px-1.5 pb-1 pt-3.5" : "p-1.5 pt-2"}`}
        >
          <div className="flex items-center gap-2 text-[11.5px] text-slate-500 dark:text-slate-400">
            <span className={`truncate font-semibold ${accent.text}`}>
              {isPaper ? "Research preprint" : item.source}
            </span>
            {item.hnPoints || item.stats?.points ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-slate-500 dark:text-slate-400">
                <Icon name="trending" className="h-3 w-3" />
                {compactNumber(item.hnPoints || item.stats.points)}
              </span>
            ) : null}
            <span className="ml-auto shrink-0 whitespace-nowrap text-slate-400 dark:text-slate-500">
              {relativeTime(item.publishedAt)}
            </span>
          </div>

          <h3
            className={`clamp-3 font-display text-[16.5px] font-bold leading-snug tracking-[-0.01em] text-slate-900 underline decoration-slate-300 underline-offset-4 transition group-hover:underline dark:text-white dark:decoration-slate-600 ${accent.hover}`}
          >
            {item.title}
          </h3>

          {item.summary ? (
            <p className="clamp-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
              {item.summary}
            </p>
          ) : null}

          <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
            <span className="truncate text-[11.5px] text-slate-400 dark:text-slate-500">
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
        active
          ? "text-cyan-700 dark:text-cyan-300"
          : "text-slate-300 hover:text-slate-700 dark:text-slate-600 dark:hover:text-slate-200"
      }`}
    >
      <Icon name={active ? "bookmark-filled" : "bookmark"} className="h-4 w-4" />
    </button>
  );
}
