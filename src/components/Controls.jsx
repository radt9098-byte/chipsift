import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "./Icon.jsx";

/** Accessible dropdown built from a button + menu, keyboard closable. */
export function FilterSelect({ label, value, options, onChange, allLabel = "All" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const current = options.find((option) => option.value === value);
  // A sort control has no "All": passing allLabel={null} drops that entry so the
  // same option is not listed twice.
  const options_ = allLabel === null ? options : [{ value: "", label: allLabel, count: null }, ...options];

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition ${
          value
            ? "border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900"
            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
        }`}
      >
        <span className="text-slate-400 dark:text-slate-500">{label}</span>
        <span className="max-w-[10rem] truncate">{current ? current.label : allLabel}</span>
        <Icon name="chevron-down" className="h-3 w-3 opacity-60" />
      </button>
      {open ? (
        <div
          role="listbox"
          className="absolute left-0 z-30 mt-1.5 max-h-72 w-56 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-white/10 dark:bg-slate-900"
        >
          {options_.map((option) => (
            <button
              key={option.value || "__all"}
              type="button"
              role="option"
              aria-selected={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition ${
                option.value === value
                  ? "bg-slate-100 font-semibold text-slate-900 dark:bg-white/10 dark:text-white"
                  : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-white/5"
              }`}
            >
              <span className="truncate">{option.label}</span>
              {typeof option.count === "number" ? (
                <span className="shrink-0 text-[11px] text-slate-400">{option.count}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Segmented({ options, value, onChange, label }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex h-8 items-center gap-0.5 rounded-full border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-white/5"
    >
      {options.map((option) => (
        <button
          key={option.value || "__all"}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={`rounded-full px-2.5 py-1 text-[11.5px] font-medium transition ${
            value === option.value
              ? "bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder, autoFocus = false, onEscape, size = "md" }) {
  const ref = useRef(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <label
      className={`relative flex w-full items-center gap-2 rounded-full border border-slate-200 bg-white px-3 transition focus-within:border-cyan-400 focus-within:ring-2 focus-within:ring-cyan-400/20 dark:border-white/10 dark:bg-white/5 dark:focus-within:border-cyan-300/50 ${
        size === "lg" ? "h-11" : "h-9"
      }`}
    >
      <Icon name="search" className="h-4 w-4 shrink-0 text-slate-400" />
      <input
        ref={ref}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onEscape?.();
        }}
        placeholder={placeholder}
        className="w-full bg-transparent text-[13px] text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
        aria-label={placeholder}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="shrink-0 rounded-full p-0.5 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
          aria-label="Clear search"
        >
          <Icon name="close" className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </label>
  );
}
