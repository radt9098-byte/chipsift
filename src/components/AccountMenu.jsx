import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Icon } from "./Icon.jsx";

/**
 * Header control for the account.
 *
 * Signed out it is a single "Sign in" link; signed in it is a button showing
 * the first letter of the name, opening a small menu with the email, the saved
 * list and sign out. Deliberately small: an account is a convenience here, not
 * the point of the site.
 */
export function AccountMenu({ auth, onOpenSaved, savedCount }) {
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

  if (auth.status === "loading") {
    return <span className="h-9 w-9 animate-pulse rounded-full bg-slate-200 dark:bg-white/10" aria-hidden="true" />;
  }

  if (!auth.user) {
    return (
      <Link
        to="/login"
        className="flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white/70 px-3 text-[13px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-white/20 dark:hover:text-white"
      >
        <Icon name="user" className="h-4 w-4" />
        <span className="hidden sm:inline">Sign in</span>
      </Link>
    );
  }

  const label = auth.user.name || auth.user.email || "Account";
  const initial = label.trim().charAt(0).toUpperCase() || "?";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${label}`}
        className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-slate-900 text-[12.5px] font-bold text-white transition hover:opacity-90 dark:border-white/15 dark:bg-white dark:text-slate-900"
      >
        {auth.user.picture ? (
          <img src={auth.user.picture} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          initial
        )}
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-11 z-50 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 px-3.5 py-3 dark:border-white/10">
            <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">{label}</p>
            {auth.user.name ? (
              <p className="truncate text-[11.5px] text-slate-500 dark:text-slate-400">{auth.user.email}</p>
            ) : null}
            <p className="mt-1.5 flex items-center gap-1 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
              <Icon name="cloud-check" className="h-3 w-3" />
              Saved stories sync to this account
            </p>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenSaved();
            }}
            className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <Icon name="bookmark" className="h-3.5 w-3.5" />
            Saved stories
            {savedCount > 0 ? (
              <span className="ml-auto rounded-full bg-slate-100 px-1.5 text-[10.5px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300">
                {savedCount}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onOpenSaved?.();
            }}
            className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-slate-700 transition hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <Icon name="image" className="h-3.5 w-3.5" />
            Screenshot library
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              auth.signOut();
            }}
            className="flex w-full items-center gap-2 border-t border-slate-100 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"
          >
            <Icon name="logout" className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
