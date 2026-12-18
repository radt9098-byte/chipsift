import { compactNumber, formatStars, relativeTime } from "../lib/format.js";
import { Icon } from "./Icon.jsx";

/**
 * GitHub repository card.
 *
 * Spec: name, description, language, stars, and +stars this week.
 * When there is no history yet we say so instead of showing a made-up number.
 */
export function RepoCard({ item, isSaved, onToggleSaved }) {
  const gained = item.starsGained;
  const isNew = item.isNew;

  return (
    <article className="group flex h-full flex-col rounded-lg border border-slate-200 bg-white p-4 transition hover:border-slate-300 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/20">
      <div className="flex items-start gap-3">
        {item.image ? (
          <img
            src={item.image}
            alt=""
            loading="lazy"
            className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover dark:border-white/10"
            onError={(event) => {
              event.currentTarget.style.visibility = "hidden";
            }}
          />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-white/5">
            <Icon name="code" className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate text-[14px] font-semibold text-slate-900 underline-offset-4 transition group-hover:underline dark:text-white"
            title={item.fullName}
          >
            {item.fullName || item.title}
          </a>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            {item.language ? (
              <span className="inline-flex items-center gap-1">
                <LanguageDot language={item.language} />
                {item.language}
              </span>
            ) : null}
            {item.license ? <span className="truncate">{item.license}</span> : null}
          </p>
        </div>
        <SaveButton active={isSaved} onClick={onToggleSaved} label={item.fullName || item.title} />
      </div>

      <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2.5 flex flex-1 flex-col gap-2">
        <p className="clamp-2 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
          {item.summary || "No description provided."}
        </p>

        {item.topics?.length ? (
          <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
            {item.topics.slice(0, 3).join(" · ")}
          </p>
        ) : null}

        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 text-[11.5px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
            <Icon name="star" className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            {formatStars(item.stars)}
          </span>
          {gained !== null && gained !== undefined ? (
            <span
              className={`inline-flex items-center gap-0.5 font-medium ${
                gained > 0 ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"
              }`}
              title={item.starsGainedMeasured ? "Measured from the daily history file" : "New repository: all stars arrived recently"}
            >
              <Icon name="trending" className="h-3.5 w-3.5" />+{formatStars(gained)} this week
            </span>
          ) : isNew ? (
            <span className="font-medium text-cyan-700 dark:text-cyan-300">
              new {item.ageDays === 0 ? "today" : `${item.ageDays}d ago`}
            </span>
          ) : (
            <span className="text-slate-400 dark:text-slate-500" title="Star history is recorded on each daily run">
              tracking since today
            </span>
          )}
          {item.forks ? (
            <span className="inline-flex items-center gap-1 text-slate-400 dark:text-slate-500">
              <Icon name="fork" className="h-3.5 w-3.5" />
              {compactNumber(item.forks)}
            </span>
          ) : null}
          <span className="ml-auto whitespace-nowrap text-slate-400 dark:text-slate-500">
            {relativeTime(item.pushedAt || item.publishedAt)}
          </span>
        </div>
      </a>
    </article>
  );
}

const LANGUAGE_COLORS = {
  TypeScript: "bg-blue-500",
  JavaScript: "bg-yellow-400",
  Python: "bg-sky-500",
  Rust: "bg-orange-600",
  Go: "bg-cyan-500",
  C: "bg-slate-500",
  "C++": "bg-pink-600",
  "C#": "bg-violet-600",
  Java: "bg-red-500",
  Kotlin: "bg-purple-500",
  Swift: "bg-orange-500",
  PHP: "bg-indigo-400",
  Ruby: "bg-red-600",
  HTML: "bg-orange-400",
  Shell: "bg-green-600",
  Zig: "bg-yellow-500",
  Assembly: "bg-slate-400",
};

function LanguageDot({ language }) {
  return <span className={`h-2 w-2 rounded-full ${LANGUAGE_COLORS[language] || "bg-slate-400"}`} />;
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
