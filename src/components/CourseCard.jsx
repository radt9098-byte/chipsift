import { COURSE_TOPIC_LABELS } from "../lib/sections.js";
import { hostOf, relativeTime } from "../lib/format.js";
import { Icon } from "./Icon.jsx";

const LEVEL_STYLES = {
  beginner: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/10 dark:text-emerald-300",
  intermediate: "bg-amber-100 text-amber-900 dark:bg-amber-400/10 dark:text-amber-300",
  advanced: "bg-rose-100 text-rose-800 dark:bg-rose-400/10 dark:text-rose-300",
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
      className={`group relative flex h-full flex-col rounded-xl border bg-white p-4 transition duration-200 hover:-translate-y-0.5 hover:shadow-lift dark:bg-slate-900/50 ${
        broken
          ? "border-amber-300/70 dark:border-amber-400/30"
          : "border-slate-200 hover:border-rose-400/40 dark:border-white/10 dark:hover:border-rose-300/25"
      }`}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                LEVEL_STYLES[item.level] || LEVEL_STYLES.beginner
              }`}
            >
              {item.level}
            </span>
            {item.durationHours ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/5 dark:text-slate-300">
                ~{item.durationHours}h
              </span>
            ) : null}
            {item.certificate ? (
              <span
                className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-400/10 dark:text-sky-300"
                title="Optional certificate available"
              >
                <Icon name="check" className="h-2.5 w-2.5" />
                cert
              </span>
            ) : null}
          </div>
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 block text-[14px] font-semibold leading-snug text-slate-900 transition group-hover:text-rose-600 dark:text-white dark:group-hover:text-rose-300"
          >
            {item.title}
          </a>
          <p className="mt-1 text-[11.5px] font-medium text-slate-500 dark:text-slate-400">{item.provider}</p>
        </div>
        <SaveButton active={isSaved} onClick={onToggleSaved} label={item.title} />
      </div>

      <p className="mt-2 flex-1 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">{item.summary}</p>

      {item.topics?.length ? (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {item.topics.slice(0, 4).map((topic) => (
            <span
              key={topic}
              className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-white/5 dark:text-slate-400"
            >
              {COURSE_TOPIC_LABELS[topic] || topic}
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-white/5">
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
            verified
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
        active ? "text-amber-500 dark:text-amber-300" : "text-slate-300 hover:text-slate-600 dark:text-slate-600 dark:hover:text-slate-300"
      }`}
    >
      <Icon name={active ? "bookmark-filled" : "bookmark"} className="h-4 w-4" />
    </button>
  );
}
