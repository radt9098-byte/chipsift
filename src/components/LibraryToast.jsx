import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The small receipt that appears when something is saved.
 *
 * It is deliberately transient: three seconds, one optional action ("Undo"),
 * and it never covers the thing that was just saved. A notification that needs
 * dismissing is a dialog; this is a receipt.
 */
export const TOAST_MS = 3000;

export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  const dismiss = useCallback(() => {
    clearTimeout(timer.current);
    setToast((current) => (current ? { ...current, leaving: true } : null));
    // Let the exit transition finish before the node goes away.
    timer.current = setTimeout(() => setToast(null), 180);
  }, []);

  const show = useCallback(
    (message, options = {}) => {
      clearTimeout(timer.current);
      const { action = null, onAction = null, tone = "ok", ms = TOAST_MS } = options;
      setToast({ message, action, onAction, tone, id: Date.now(), leaving: false });
      if (ms > 0) timer.current = setTimeout(() => dismiss(), ms);
    },
    [dismiss],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return { toast, show, dismiss };
}

export function LibraryToast({ toast, onDismiss, raised = false }) {
  if (!toast) return null;

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 ${raised ? "bottom-24" : "bottom-6"} z-[70] flex justify-center px-4 ${
        toast.leaving ? "opacity-0" : "opacity-100"
      } transition-all duration-150`}
      role="status"
      aria-live="polite"
    >
      <div
        className={`pointer-events-auto flex max-w-[min(28rem,100%)] items-center gap-3 rounded-xl px-4 py-2.5 text-[12.5px] font-semibold shadow-[0_14px_40px_rgba(2,6,23,0.35)] ${
          toast.tone === "warn" ? "bg-amber-400 text-amber-950" : "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
        }`}
      >
        <span>{toast.message}</span>
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              const run = toast.onAction;
              onDismiss();
              run?.();
            }}
            className="rounded-md px-1.5 py-0.5 text-[12.5px] font-bold underline underline-offset-2 hover:bg-black/10 dark:hover:bg-slate-900/10"
          >
            {toast.action}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mr-1 rounded-md px-1 text-[14px] font-normal opacity-60 hover:opacity-100"
        >
          ×
        </button>
      </div>
    </div>
  );
}
