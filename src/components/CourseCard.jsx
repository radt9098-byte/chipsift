import { COURSE_TOPIC_LABELS } from "../lib/sections.js";
import { hostOf, relativeTime } from "../lib/format.js";
import { Icon } from "./Icon.jsx";

const LEVEL_LABELS = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

/**
 * Course card. Every card links to the official page. A link that failed the
 * daily check is marked, not silently removed, so the learner knows why.
 */
export function CourseCard({ item, isSaved, onToggleSaved }) {
  const broken = item.linkOk === false;
  const checkedRecently = item.lastCheckedAt && Date.now() - new Date(item.lastCheckedAt).getTime() < 36 * 3600 * 1000;

  return (
    <article
      className={`group relative flex h-full flex-col rounded-lg border bg-white p-4 transition dark:bg-white/[0.02] ${
        broken
          ? "border-amber-300/70 dark:border-amber-400/30"
          : "border-slate-200 hover:border-slate-300 dark:border-white/[0.08] dark:hover:border-white/20"
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              {LEVEL_LABELS[item.level] || LEVEL_LABELS.beginner}
            </span>
            {item.durationHours ? <span>~{item.durationHours}h</span> : null}
            {item.certificate ? (
              <span title="Optional certificate available">certificate</span>
            ) : null}
          </p>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 block font-display text-[15.5px] font-bold leading-snug tracking-[-0.01em] text-slate-900 underline-offset-4 transition group-hover:underline dark:text-white"
          >
            {item.title}
          </a>
          <p className="mt-1 text-[12px] text-slate-500 dark:text-slate-400">{item.provider}</p>
        </div>
        <SaveButton active={isSaved} onClick={onToggleSaved} label={item.title} />
      </div>

      <p className="mt-2 flex-1 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">{item.summary}</p>

      {item.topics?.length ? (
        <p className="mt-3 text-[11.5px] text-slate-500 dark:text-slate-400">
          {item.topics.slice(0, 4).map((topic) => COURSE_TOPIC_LABELS[topic] || topic).join(" · ")}
        </p>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11.5px] dark:border-white/[0.06]">
        <span className="truncate text-slate-400 dark:text-slate-500">{hostOf(item.url)}</span>
        {broken ? (
          <span
            className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400"
            title={item.linkStatus ? `Last check returned HTTP ${item.linkStatus}` : "Last link check failed"}
          >
            <Icon name="alert" className="h-3 w-3" />
            link may be down
          </span>
        ) : checkedRecently ? (
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400" title={relativeTime(item.lastCheckedAt)}>
            <Icon name="check" className="h-3 w-3" />
            link checked
          </span>
        ) : (
          <span className="text-slate-400 dark:text-slate-500">free</span>
        )}
      </div>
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
      className={`shrink-0 rounded-full p-1 transition ${
        active ? "text-cyan-700 dark:text-cyan-300" : "text-slate-300 hover:text-slate-700 dark:text-slate-600 dark:hover:text-slate-200"
      }`}
    >
      <Icon name={active ? "bookmark-filled" : "bookmark"} className="h-4 w-4" />
    </button>
  );
}
