import { SECTION_BY_ID, accentFor } from "../lib/sections.js";
import { relativeTime } from "../lib/format.js";
import { Icon } from "./Icon.jsx";

/** Slide-over panel listing everything the visitor saved. */
export function SavedPanel({
  open,
  onClose,
  items,
  onRemove,
  onClear,
  auth,
  syncing,
  syncError,
  healthByUrl = {},
  checking = false,
  onRecheck,
}) {
  if (!open) return null;

  // Only links confirmed missing get called out. An "unknown" is usually a site
  // blocking the check, so it is shown as ordinary.
  const goneCount = items.filter((item) => healthByUrl[item.id] === "gone").length;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Saved stories">
      <button type="button" className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" aria-label="Close saved list" onClick={onClose} />
      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div>
            <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">Saved for later</h2>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              {syncing
                ? "Syncing with your account…"
                : auth?.user
                  ? `${items.length} item${items.length === 1 ? "" : "s"} · synced to ${auth.user.email}`
                  : items.length
                    ? `${items.length} item${items.length === 1 ? "" : "s"} stored in this browser`
                    : "Stored in this browser only"}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {items.length ? (
              <button
                type="button"
                onClick={onClear}
                className="rounded-full px-2.5 py-1 text-[11.5px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-white/5 dark:hover:text-rose-300"
              >
                Clear all
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/5 dark:hover:text-white"
              aria-label="Close"
            >
              <Icon name="close" className="h-4 w-4" />
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-3">
          {items.length > 0 && goneCount > 0 ? (
            <div
              role="status"
              className="mb-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-[11.5px] leading-relaxed text-amber-800 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
            >
              <strong className="font-semibold">
                {goneCount} saved {goneCount === 1 ? "link no longer" : "links no longer"} available.
              </strong>{" "}
              The page was removed or moved by its publisher. {goneCount === 1 ? "It is" : "They are"} still
              listed below and {goneCount === 1 ? "has" : "have"} not been deleted.
            </div>
          ) : null}

          {items.length === 0 ? (
            <div className="mt-16 flex flex-col items-center gap-2 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-white/5">
                <Icon name="bookmark" className="h-5 w-5" />
              </span>
              <p className="text-[13px] font-semibold text-slate-800 dark:text-slate-100">Nothing saved yet</p>
              <p className="max-w-[16rem] text-[12.5px] text-slate-500 dark:text-slate-400">
                Tap the bookmark icon on any story, repository or course to keep it here.
              </p>
            </div>
          ) : (
            <ul className="space-y-1.5">
              {items.map((item) => {
                const accent = accentFor(item.section);
                const section = SECTION_BY_ID[item.section];
                const missing = healthByUrl[item.id] === "gone";
                return (
                  <li
                    key={item.id}
                    className={`group flex items-start gap-2.5 rounded-xl border p-2.5 transition ${
                      missing
                        ? "border-amber-300/60 bg-amber-50/40 dark:border-amber-400/25 dark:bg-amber-400/[0.04]"
                        : "border-slate-200 hover:border-slate-300 dark:border-white/10 dark:hover:border-white/20"
                    }`}
                  >
                    <span className={`mt-0.5 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide ${accent.chip}`}>
                      {section?.short || "Item"}
                    </span>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1"
                    >
                      <span
                        className={`clamp-2 block text-[12.5px] font-semibold leading-snug ${
                          missing
                            ? "text-slate-500 dark:text-slate-400"
                            : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.source}
                        {item.publishedAt ? ` · ${relativeTime(item.publishedAt)}` : ""}
                      </span>
                      {missing ? (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-400/15 dark:text-amber-200">
                          <Icon name="alert" className="h-2.5 w-2.5" />
                          Page no longer available
                        </span>
                      ) : null}
                    </a>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="mt-0.5 rounded-full p-1 text-slate-300 transition hover:bg-slate-100 hover:text-rose-600 dark:text-slate-600 dark:hover:bg-white/5 dark:hover:text-rose-300"
                      aria-label={`Remove ${item.title} from saved`}
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <footer className="border-t border-slate-200 px-4 py-2.5 text-[10.5px] leading-relaxed text-slate-400 dark:border-white/10 dark:text-slate-500">
          {auth?.user ? (
            <>Saved stories follow you to any device you sign in on.</>
          ) : (
            <>
              Saved items live in this browser&apos;s local storage.{" "}
              <a href="/login" className="font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300">
                Sign in
              </a>{" "}
              to keep them on every device.
            </>
          )}
          {items.length ? (
            <span className="mt-1 block">
              {checking ? (
                "Checking whether saved pages still exist…"
              ) : (
                <>
                  Saved items are never removed automatically.{" "}
                  <button
                    type="button"
                    onClick={() => onRecheck?.(items)}
                    className="font-semibold text-slate-600 underline-offset-2 hover:underline dark:text-slate-300"
                  >
                    Check links again
                  </button>
                </>
              )}
            </span>
          ) : null}
          {syncError ? <span className="mt-1 block text-rose-500 dark:text-rose-400">{syncError}</span> : null}
        </footer>
      </aside>
    </div>
  );
}
