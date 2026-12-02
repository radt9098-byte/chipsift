import { Icon } from "./Icon.jsx";

export function BookmarkButton({ active, onClick, label, className = "" }) {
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
      title={active ? "Saved - click to remove" : "Save for later"}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border backdrop-blur transition ${
        active
          ? "border-amber-400/60 bg-amber-400/20 text-amber-500 dark:text-amber-300"
          : "border-slate-200/80 bg-white/70 text-slate-500 hover:border-slate-300 hover:text-slate-800 dark:border-white/10 dark:bg-slate-900/70 dark:text-slate-400 dark:hover:border-white/20 dark:hover:text-slate-100"
      } ${className}`}
    >
      <Icon name={active ? "bookmark-filled" : "bookmark"} className="h-4 w-4" strokeWidth={1.9} />
    </button>
  );
}

export function SourcePill({ children, tone = "slate", title }) {
  const tones = {
    slate:
      "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-white/5 dark:text-slate-300 dark:ring-white/10",
    cyan: "bg-cyan-100 text-cyan-800 ring-cyan-200 dark:bg-cyan-400/10 dark:text-cyan-200 dark:ring-cyan-300/20",
    violet:
      "bg-violet-100 text-violet-800 ring-violet-200 dark:bg-violet-400/10 dark:text-violet-200 dark:ring-violet-300/20",
    amber:
      "bg-amber-100 text-amber-900 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-200 dark:ring-amber-300/20",
    emerald:
      "bg-emerald-100 text-emerald-800 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-200 dark:ring-emerald-300/20",
    sky: "bg-sky-100 text-sky-800 ring-sky-200 dark:bg-sky-400/10 dark:text-sky-200 dark:ring-sky-300/20",
    rose: "bg-rose-100 text-rose-800 ring-rose-200 dark:bg-rose-400/10 dark:text-rose-200 dark:ring-rose-300/20",
  };
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-tight ring-1 ring-inset ${
        tones[tone] || tones.slate
      }`}
    >
      {children}
    </span>
  );
}

export function ExternalLink({ href, children, className = "", ...props }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} {...props}>
      {children}
    </a>
  );
}

/**
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.hint]
 * @param {string} [options.icon]
 * @param {boolean} [options.heading]  Render the title as an <h1>. Use this when
 *   the empty state is the whole page (the 404), so the page still has a real
 *   heading for search engines and screen readers.
 */
export function EmptyState({ title, hint, icon = "search", heading = false }) {
  const text = "text-sm font-semibold text-slate-800 dark:text-slate-100";
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/50 px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400">
        <Icon name={icon} className="h-5 w-5" />
      </span>
      {heading ? (
        <h1 className={text}>{title}</h1>
      ) : (
        <p className={text}>{title}</p>
      )}
      {hint ? <p className="max-w-sm text-sm text-slate-500 dark:text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function Spinner({ className = "h-5 w-5" }) {
  return (
    <span
      className={`${className} inline-block animate-spin rounded-full border-2 border-current border-t-transparent text-slate-400`}
      aria-hidden="true"
    />
  );
}
