import { Link } from "react-router-dom";

import { longDateTime, duration } from "../lib/format.js";
import { SECTIONS, routeFor } from "../lib/sections.js";
import { dataUrl } from "../lib/data.js";
import { Icon } from "./Icon.jsx";
import { Logo } from "./Logo.jsx";

/** Site footer: update time, source health and the free-data promise. */
export function Footer({ info, onOpenSources, onOpenSaved }) {
  const updated = info?.updatedAt;
  const meta = info?.meta || {};
  const sources = info?.sources || [];
  const failed = sources.filter((source) => !source.ok);
  const kept = info?.totals?.kept;

  return (
    <footer className="mt-14 border-t border-slate-200 bg-slate-50/70 dark:border-white/10 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-md">
            <Logo size="sm" />
            <p className="mt-2 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
              Your daily bit of what's next in tech. A digest built from free public sources:
              headlines and short summaries link straight to the original publisher, so the
              traffic and credit belong to them.
            </p>
            <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">
              No tracking, no ads, no paid APIs. Saved items work without an account;{" "}
              <Link
                to="/login"
                className="underline underline-offset-2 transition hover:text-cyan-600 dark:hover:text-cyan-300"
              >
                sign in
              </Link>{" "}
              to keep them across devices.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-4 text-[12px] sm:gap-x-12">
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-widest text-slate-400">
                Data
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                <li>
                  <button
                    type="button"
                    onClick={onOpenSources}
                    className="text-left transition hover:text-cyan-600 dark:hover:text-cyan-300"
                  >
                    Sources ({sources.length})
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onOpenSaved}
                    className="text-left transition hover:text-cyan-600 dark:hover:text-cyan-300"
                  >
                    Saved items
                  </button>
                </li>
                <li>
                  <a
                    href={dataUrl("feed.json")}
                    className="transition hover:text-cyan-600 dark:hover:text-cyan-300"
                  >
                    Raw feed.json
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-widest text-slate-400">
                Sections
              </p>
              <ul className="space-y-1 text-slate-600 dark:text-slate-300">
                {SECTIONS.map((section) => (
                  <li key={section.id}>
                    <Link
                      to={routeFor(section.id)}
                      className="transition hover:text-cyan-600 dark:hover:text-cyan-300"
                    >
                      {section.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200 pt-4 text-[11px] text-slate-400 dark:border-white/5 dark:text-slate-500">
          <span className="inline-flex items-center gap-1" title={updated ? longDateTime(updated) : undefined}>
            <Icon name="clock" className="h-3 w-3" />
            {updated ? `Collected ${longDateTime(updated)}` : "Not collected yet"}
          </span>
          {typeof kept === "number" ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="star" className="h-3 w-3" />
              {kept} items today
            </span>
          ) : null}
          {meta.durationMs ? (
            <span className="inline-flex items-center gap-1">
              <Icon name="refresh" className="h-3 w-3" />
              build {duration(meta.durationMs)}
            </span>
          ) : null}
          {failed.length ? (
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <Icon name="alert" className="h-3 w-3" />
              {failed.length} source{failed.length === 1 ? "" : "s"} unavailable
            </span>
          ) : sources.length ? (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <Icon name="check" className="h-3 w-3" />
              all sources healthy
            </span>
          ) : null}
          <span className="ml-auto flex items-center gap-3">
            <Link to="/privacy" className="transition hover:text-cyan-600 dark:hover:text-cyan-300">
              Privacy
            </Link>
            <Link to="/terms" className="transition hover:text-cyan-600 dark:hover:text-cyan-300">
              Terms
            </Link>
            <span className="hidden sm:inline">Built with React, Vite and Tailwind CSS</span>
          </span>
        </div>
      </div>
    </footer>
  );
}

/** Modal listing every source and whether today's fetch succeeded. */
export function SourcesDialog({ open, onClose, info }) {
  if (!open) return null;
  const sources = info?.sources || [];
  const healthy = sources.filter((source) => source.ok);
  const failing = sources.filter((source) => !source.ok);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-3"
      role="dialog"
      aria-modal="true"
      aria-label="Data sources"
    >
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
        aria-label="Close"
        onClick={onClose}
      />
      <div className="relative max-h-[80vh] w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div>
            <h2 className="font-display text-[15px] font-bold text-slate-900 dark:text-white">Sources</h2>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
              {healthy.length} healthy{failing.length ? `, ${failing.length} unavailable today` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-white/5 dark:hover:text-white"
            aria-label="Close"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </header>
        <ul className="max-h-[62vh] divide-y divide-slate-100 overflow-y-auto dark:divide-white/5">
          {sources.map((source) => (
            <li key={source.id} className="flex items-center gap-2 px-4 py-2 text-[12px]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  source.ok ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span className="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-200">
                {source.name}
              </span>
              {source.ok ? (
                <span className="shrink-0 text-slate-400">{source.items} items</span>
              ) : (
                <span
                  className="shrink-0 truncate text-[11px] text-amber-600 dark:text-amber-400"
                  title={source.error}
                >
                  unavailable
                </span>
              )}
            </li>
          ))}
          {!sources.length ? (
            <li className="px-4 py-6 text-center text-[12px] text-slate-500">No source report in this build.</li>
          ) : null}
        </ul>
        <footer className="border-t border-slate-200 px-4 py-2.5 text-[10.5px] text-slate-400 dark:border-white/10 dark:text-slate-500">
          A source can fail without breaking the site: the job skips it and keeps the rest.
        </footer>
      </div>
    </div>
  );
}
