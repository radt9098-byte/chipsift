import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { useChrome } from "../lib/chrome.js";
import { googleStartUrl } from "../lib/api.js";
import { useSeo } from "../lib/seo.js";
import { Icon } from "../components/Icon.jsx";
import { Logo } from "../components/Logo.jsx";
import { Spinner } from "../components/ui.jsx";

/** Google's mark, inlined so no third-party request is made just to sign in. */
export function GoogleMark({ className = "h-4 w-4" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.6-5.2 3.6-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.4 14.4a7.2 7.2 0 0 1 0-4.6V6.7H1.4a12 12 0 0 0 0 10.8l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.7l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z"
      />
    </svg>
  );
}

const ERROR_TEXT = {
  google_unavailable: "Google sign-in is not switched on yet.",
  google_cancelled: "Google sign-in was cancelled.",
  google_failed: "Google sign-in did not complete. Please try again.",
  google_expired: "That sign-in link expired. Please try again.",
};

/**
 * Why Google's half of the exchange failed, in plain terms.
 *
 * Shown instead of the generic message so a fix is obvious: these two cases
 * account for almost every setup mistake, and they need opposite corrections.
 */
const REASON_TEXT = {
  redirect_uri_mismatch:
    "The callback address does not match the one registered in Google. Add https://chipsift.pages.dev/api/auth/google/callback to the OAuth client's authorized redirect URIs.",
  invalid_client:
    "Google rejected the app's credentials. Check that the client ID and secret in Cloudflare belong to the same OAuth client.",
  code_expired: "That sign-in took too long to come back. Please try again.",
  profile_unavailable:
    "Google would not share your profile details, so the account could not be created.",
  token_exchange_failed: "Google refused to exchange the sign-in code. Please try again.",
};

/**
 * Sign in or create an account.
 *
 * One form, two modes. The copy is deliberately plain: what an account is for
 * (saving across devices), and that saving still works without one.
 */
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  // The app owns one auth instance; using it here means signing in updates the
  // header immediately, without waiting for a page reload.
  const { auth } = useChrome();
  const { signedIn, signIn, signUp, refresh, configured } = auth;

  const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => {
    // A specific reason from the callback beats the generic failure message.
    const reason = REASON_TEXT[params.get("reason")] || "";
    return reason || ERROR_TEXT[params.get("error")] || "";
  });

  // "next" decides where a successful sign-in lands. Only same-site paths are
  // honoured, matching the server's own rule.
  const rawNext = params.get("next") || location.state?.next || "/";
  const next = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";

  useSeo({
    title: mode === "register" ? "Create an account - ChipSift" : "Sign in - ChipSift",
    description: "Sign in to ChipSift to keep your saved stories on every device.",
    path: "/login",
    noindex: true,
  });

  // Arriving back from Google sets ?signed_in=google. Confirm the cookie works
  // before redirecting, so a broken flow shows an error rather than a bounce.
  useEffect(() => {
    if (params.get("signed_in") !== "google") return;
    let active = true;
    refresh().then((user) => {
      if (!active) return;
      if (user) navigate(next, { replace: true });
      else setError(ERROR_TEXT.google_failed);
    });
    return () => {
      active = false;
    };
  }, [params, refresh, navigate, next]);

  useEffect(() => {
    if (signedIn) navigate(next, { replace: true });
  }, [signedIn, navigate, next]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "register") await signUp(email, password, name);
      else await signIn(email, password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(err.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[14px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-slate-400 focus:ring-2 focus:ring-slate-900/10 dark:border-white/10 dark:bg-white/5 dark:text-white dark:placeholder:text-slate-500 dark:focus:border-white/30";

  const shell =
    "mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-4 py-10 sm:px-6";

  if (!configured) {
    return (
      <div className={shell}>
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-[13.5px] leading-relaxed text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
          <p className="font-semibold">Accounts are not switched on yet</p>
          <p className="mt-1">
            Saving still works on this device. Once the database is connected, an account will keep
            your saved stories on every device.
          </p>
          <Link to="/" className="mt-3 inline-flex items-center gap-1.5 font-semibold underline">
            <Icon name="arrow-left" className="h-3.5 w-3.5" /> Back to the news
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={shell}>
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <Logo size="lg" />
        <h1 className="mt-1 font-display text-[22px] font-bold tracking-tight text-slate-900 dark:text-white">
          {mode === "register" ? "Create your account" : "Welcome back"}
        </h1>
        <p className="max-w-[24rem] text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">
          An account keeps your saved stories on every device. You can still save without one.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/60 sm:p-6">
        <a
          href={googleStartUrl(next)}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13.5px] font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
        >
          <GoogleMark />
          Continue with Google
        </a>

        <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
          or use email
          <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "register" ? (
            <label className="block">
              <span className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-300">
                Name <span className="font-normal text-slate-400">(optional)</span>
              </span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                maxLength={80}
                className={inputClass}
                placeholder="Alex"
              />
            </label>
          ) : null}

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-300">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              className={inputClass}
              placeholder="you@example.com"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-slate-600 dark:text-slate-300">Password</span>
            <input
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              minLength={mode === "register" ? 8 : undefined}
              className={inputClass}
              placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
            />
          </label>

          {error ? (
            <p
              role="alert"
              className="rounded-lg bg-rose-50 px-3 py-2 text-[12.5px] leading-snug text-rose-700 dark:bg-rose-400/10 dark:text-rose-300"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-[13.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            {busy ? <Spinner className="h-4 w-4" /> : null}
            {mode === "register" ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-4 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
          {mode === "register" ? "Already have an account?" : "No account yet?"}{" "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "register" ? "signin" : "register");
              setError("");
            }}
            className="font-semibold text-slate-900 underline-offset-2 hover:underline dark:text-white"
          >
            {mode === "register" ? "Sign in" : "Create one"}
          </button>
        </p>
      </div>

      <p className="mt-5 text-center text-[11.5px] leading-relaxed text-slate-400 dark:text-slate-500">
        We store your email and your saved stories. Nothing else.{" "}
        <Link to="/" className="underline-offset-2 hover:underline">
          Back to the news
        </Link>
      </p>
    </div>
  );
}
