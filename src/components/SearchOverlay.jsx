import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import { accentFor, SECTION_BY_ID, SECTIONS, routeFor } from "../lib/sections.js";
import { relativeTime } from "../lib/format.js";
import { useJson } from "../hooks/useData.js";
import { Icon } from "./Icon.jsx";

const LIMIT = 8;

/**
 * Command-palette style search over every collected item.
 *
 * The full dataset is only downloaded the first time the panel opens, so the
 * homepage stays light for visitors who never search.
 */
export function SearchOverlay({ open, onClose }) {
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);
  const navigate = useNavigate();
  const feed = useJson("feed.json", { enabled: open });

  useEffect(() => {
    if (!open) return undefined;
    setQuery("");
    const timer = setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  const all = useMemo(() => {
    const sections = feed.data?.sections;
    if (!sections) return [];
    return Object.entries(sections).flatMap(([id, items]) =>
      (items || []).map((item) => ({ ...item, section: id })),
    );
  }, [feed.data]);

  const results = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    return all
      .filter((item) => {
        const haystack = [
          item.title,
          item.summary,
          item.source,
          item.fullName,
          item.provider,
          item.language,
          ...(item.topics || []),
          ...(item.tags || []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, LIMIT);
  }, [all, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-3 pt-[8vh] backdrop-blur-sm sm:pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Search stories"
    >
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close search" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-slate-900">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 dark:border-white/10">
          <Icon name="search" className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search every section: chips, laptops, Rust, courses..."
            className="h-12 w-full bg-transparent text-[14px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
            aria-label="Search query"
          />
          <kbd className="hidden shrink-0 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 dark:border-white/10 sm:block">
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2">
          {!query.trim() ? (
            <div className="px-2 py-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                Jump to a section
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {SECTIONS.map((section) => {
                  const accent = accentFor(section.id);
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => {
                        navigate(routeFor(section.id));
                        onClose();
                      }}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 text-left text-[12.5px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
                    >
                      <span className={`h-2 w-2 rounded-full ${accent.dot}`} />
                      <span className="min-w-0 flex-1 truncate">{section.label}</span>
                      <Icon name="chevron-right" className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : results.length === 0 ? (
            <p className="px-3 py-8 text-center text-[13px] text-slate-500 dark:text-slate-400">
              {feed.status === "loading"
                ? "Loading the full index…"
                : `No matches for "${query}". Try a shorter word.`}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {results.map((item) => {
                const accent = accentFor(item.section);
                const section = SECTION_BY_ID[item.section];
                return (
                  <li key={`${item.section}-${item.id}`}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="group flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition hover:bg-slate-50 dark:hover:bg-white/5"
                    >
                      <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${accent.dot}`} />
                      <span className="min-w-0 flex-1">
                        <span className="clamp-2 block text-[13px] font-medium leading-snug text-slate-900 dark:text-slate-100">
                          <span className={`mr-1.5 text-[10.5px] font-bold uppercase tracking-wide ${accent.text}`}>
                            {section?.short}
                          </span>
                          {item.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="truncate">{item.source}</span>
                          <span className="text-slate-300 dark:text-slate-700">.</span>
                          <span className="whitespace-nowrap">{relativeTime(item.publishedAt)}</span>
                        </span>
                      </span>
                      <Icon name="external" className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-300 dark:text-slate-600" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
