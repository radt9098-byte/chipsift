import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";

import { googleStartUrl } from "../lib/api.js";
import { useSeo } from "../lib/seo.js";
import { Icon } from "../components/Icon.jsx";
import { GoogleMark } from "./LoginPage.jsx";
import { PrivacyContent } from "./PrivacyPage.jsx";
import { TermsContent } from "./TermsPage.jsx";

/**
 * Get started: the one page a first-time visitor sees before the news.
 *
 * It explains what the site is and what it costs without describing how it is
 * built, compares it honestly with the alternatives, and carries the full terms
 * and privacy text so nobody has to hunt for them. Leaving through "Get
 * started" (or signing in) records that this has been seen, and the gate in
 * main.jsx never sends that browser here again.
 */

export const WELCOME_KEY = "chipsift:welcome-seen";

export function markWelcomeSeen() {
  try {
    window.localStorage.setItem(WELCOME_KEY, "1");
  } catch {
    // Private mode or a locked-down browser: the gate then simply shows this
    // page again, which is better than failing to open the site.
  }
}

/** True once this browser has been through the tour. */
export function hasSeenWelcome() {
  try {
    return window.localStorage.getItem(WELCOME_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * Search engines and preview fetchers are not visitors.
 *
 * The gate below would otherwise send Googlebot to the tour, and the tour would
 * become what gets indexed as the home page - burying the news the site exists
 * to show. Headless browsers are deliberately *not* on this list: the test
 * harness runs headless and has to see the same first-visit page a person does.
 */
export function isCrawler() {
  const agent = navigator.userAgent || "";
  return /bot\b|crawler|spider|slurp|bingpreview|facebookexternalhit|embedly|lighthouse|ia_archiver|semrush|ahrefs|petalbot/i.test(
    agent,
  );
}

const FEATURES = [
  {
    icon: "spark",
    title: "One brief a day",
    text: "AI, devices, chips, games, open source, dev news, videos and free courses, gathered into a single readable page instead of a dozen tabs.",
  },
  {
    icon: "code",
    title: "Eight desks, one place",
    text: "Every section has its own page, its own ranking and the same calm layout, so you can go deep on chips without losing the rest of the day.",
  },
  {
    icon: "search",
    title: "Search that respects you",
    text: "Press / or Ctrl+K to search every headline and summary. No search history, no suggested-for-you feed.",
  },
  {
    icon: "bookmark",
    title: "Saved for later",
    text: "Keep a story with one tap, sort it into folders, and it stays put even when the original link rots. Sign in to carry saved stories to another device.",
  },
  {
    icon: "image",
    title: "Screenshots that survive",
    text: "Clip a page with the ChipSift Clips extension, then keep it in the Screenshots library inside the Saved panel. Links change; your copy does not.",
  },
  {
    icon: "pen",
    title: "An editor built in",
    text: "Crop, rotate, draw freehand, highlight, and add shapes or lines with arrow and dot ends. Everything is baked into the saved image.",
  },
  {
    icon: "cloud",
    title: "Backups you own",
    text: "Download the whole library as a ZIP, or connect Google Drive so a fresh copy is written after every change.",
  },
  {
    icon: "moon",
    title: "Free, quiet, and yours",
    text: "No ads, no analytics, no tracking scripts, no paywall. Light and dark themes, and nothing to install unless you want the extension.",
  },
];

const COMPARISON = [
  {
    label: "Coverage",
    chipsift: "AI, chips, devices, games, open source, dev and courses in one brief",
    typical: "Usually one beat per site, so you keep several open",
    social: "Whatever the ranking system decides to show",
  },
  {
    label: "Pace",
    chipsift: "One brief, refreshed once a day",
    typical: "A rolling feed that rewards constant checking",
    social: "Endless, and designed to be endless",
  },
  {
    label: "Cost",
    chipsift: "Free. No account needed to read",
    typical: "Ads, or a subscription for the full story",
    social: "Free, paid for with attention and data",
  },
  {
    label: "Saving",
    chipsift: "Stories in folders, synced only if you sign in",
    typical: "Bookmarks tied to an account",
    social: "Likes and saves that stay inside the app",
  },
  {
    label: "Screenshots",
    chipsift: "Built-in library, editor and backup",
    typical: "Rarely offered",
    social: "Not offered",
  },
  {
    label: "Tracking",
    chipsift: "No analytics, no ad trackers",
    typical: "Usually ad and analytics scripts",
    social: "Extensive profiling",
  },
  {
    label: "Open data",
    chipsift: "A public JSON feed for every section",
    typical: "Rarely published",
    social: "Closed",
  },
];

function GetStarted({ onStart, className = "" }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-lime-300 px-5 py-3 text-[14px] font-bold text-slate-900 shadow-sm transition hover:bg-lime-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-400 ${className}`}
    >
      Get started
      <Icon name="arrow-right" className="h-4 w-4" />
    </button>
  );
}

export function WelcomePage() {
  const navigate = useNavigate();

  // This page sits outside <App />, so <App />'s theme hook has not run. A
  // visitor who chose light would otherwise get a dark tour.
  useEffect(() => {
    let theme = "dark";
    try {
      const stored = window.localStorage.getItem("chipsift:theme");
      if (stored === "light" || stored === "dark") theme = stored;
    } catch {
      /* ignore */
    }
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.classList.toggle("light", theme === "light");
  }, []);

  useSeo({
    title: "Get started - ChipSift",
    description:
      "What ChipSift is, what you get, how it compares with other tech news sites, and the full terms and privacy policy. Free, no ads, no account needed.",
    path: "/welcome",
    // The tour is a doorway, not a destination. Crawlers skip the gate and get
    // the real home page, so this page must not compete with it in results.
    noindex: true,
  });

  const start = () => {
    markWelcomeSeen();
    navigate("/", { replace: true });
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Link to="/welcome" className="flex items-center gap-2" aria-label="ChipSift">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-900 text-[13px] font-black text-lime-300 dark:bg-white dark:text-slate-900">
            CS
          </span>
          <span className="font-display text-[16px] font-bold tracking-tight">ChipSift</span>
        </Link>
        <button
          type="button"
          onClick={start}
          className="text-[12.5px] font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          Skip to the site
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-20 sm:px-6">
        <section className="pt-10 sm:pt-16">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-lime-300/20 px-3 py-1 text-[11.5px] font-bold uppercase tracking-wide text-lime-700 dark:text-lime-300">
            Free · No ads · No account needed
          </p>
          <h1 className="mt-5 max-w-3xl font-display text-[34px] font-black leading-[1.1] tracking-tight sm:text-[46px]">
            The day in tech, in one calm brief.
          </h1>
          <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            ChipSift gathers the technology stories that matter — AI, chips, devices, games, open
            source, developer news, videos and free courses — and puts them on one page you can read
            in a few minutes. Keep what you want, clip what you need, then get on with your day.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <GetStarted onStart={start} />
            <a
              href={googleStartUrl("/")}
              onClick={markWelcomeSeen}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-5 py-3 text-[14px] font-semibold text-slate-800 transition hover:border-slate-500 hover:bg-slate-50 dark:border-white/20 dark:text-white dark:hover:border-white/40 dark:hover:bg-white/5"
            >
              <GoogleMark />
              Sign in with Google
            </a>
          </div>
          <p className="mt-3 text-[12px] text-slate-500 dark:text-slate-400">
            Signing in is optional. It keeps saved stories on every device you use.
          </p>
        </section>

        <section className="mt-16" aria-labelledby="features-heading">
          <h2 id="features-heading" className="font-display text-[22px] font-bold tracking-tight">
            What you get
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            Everything here is part of the site. Nothing is an upgrade, and nothing is locked behind
            an account.
          </p>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feature) => (
              <li
                key={feature.title}
                className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]"
              >
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-lime-300">
                  <Icon name={feature.icon} className="h-4.5 w-4.5" />
                </span>
                <h3 className="mt-3 font-display text-[14px] font-bold">{feature.title}</h3>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {feature.text}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-16" aria-labelledby="compare-heading">
          <h2 id="compare-heading" className="font-display text-[22px] font-bold tracking-tight">
            How it compares
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            ChipSift is a small, independent digest, not a newsroom. The other two columns describe
            what is common rather than any one site — plenty of good outlets sit somewhere in
            between.
          </p>
          <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 dark:border-white/10">
            <table className="w-full min-w-[760px] border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-white/[0.04]">
                  <th scope="col" className="p-3 font-semibold text-slate-500 dark:text-slate-400">
                    &nbsp;
                  </th>
                  <th scope="col" className="p-3 font-display text-[13px] font-bold text-slate-900 dark:text-white">
                    ChipSift
                  </th>
                  <th scope="col" className="p-3 font-semibold text-slate-500 dark:text-slate-400">
                    Typical tech news site
                  </th>
                  <th scope="col" className="p-3 font-semibold text-slate-500 dark:text-slate-400">
                    Social feed
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-t border-slate-200 dark:border-white/10">
                    <th scope="row" className="p-3 align-top font-semibold text-slate-700 dark:text-slate-200">
                      {row.label}
                    </th>
                    <td className="p-3 align-top font-medium text-slate-900 dark:text-white">
                      {row.chipsift}
                    </td>
                    <td className="p-3 align-top text-slate-600 dark:text-slate-300">{row.typical}</td>
                    <td className="p-3 align-top text-slate-600 dark:text-slate-300">{row.social}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-16" aria-labelledby="about-heading">
          <h2 id="about-heading" className="font-display text-[22px] font-bold tracking-tight">
            About me
          </h2>
          <div className="mt-4 max-w-2xl space-y-3 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              ChipSift is an independent, one-person project. There is no newsroom, no advertising and
              no analytics, and reading it never needs an account.
            </p>
            <p>
              Headlines and summaries always link to the people who did the reporting. The value here
              is the sorting, the saving, and the fact that nothing on the page is trying to sell you
              anything.
            </p>
            <p>
              Want to say hello, or suggest a source worth following? Write to{" "}
              <a
                href="mailto:radt9098@gmail.com"
                className="font-medium underline underline-offset-2"
              >
                radt9098@gmail.com
              </a>
              .
            </p>
          </div>
        </section>

        <section className="mt-16" aria-labelledby="legal-heading">
          <h2 id="legal-heading" className="font-display text-[22px] font-bold tracking-tight">
            Terms and privacy
          </h2>
          <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            The full text, not a summary. The same policies also live at{" "}
            <Link to="/terms" className="font-medium underline underline-offset-2">
              /terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className="font-medium underline underline-offset-2">
              /privacy
            </Link>
            .
          </p>

          <div className="mt-5 space-y-3">
            <details className="group rounded-2xl border border-slate-200 dark:border-white/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-display text-[15px] font-bold [&::-webkit-details-marker]:hidden">
                Terms of use
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="px-4 pb-5">
                <TermsContent />
              </div>
            </details>

            <details className="group rounded-2xl border border-slate-200 dark:border-white/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 font-display text-[15px] font-bold [&::-webkit-details-marker]:hidden">
                Privacy policy
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="px-4 pb-5">
                <PrivacyContent />
              </div>
            </details>
          </div>
        </section>

        <section className="mt-14 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center dark:border-white/10 dark:bg-white/[0.03]">
          <h2 className="font-display text-[20px] font-bold tracking-tight">That is everything.</h2>
          <p className="mx-auto mt-2 max-w-xl text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
            No tour, no checklist, no second welcome screen. The site is one page away.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <GetStarted onStart={start} />
            <a
              href={googleStartUrl("/")}
              onClick={markWelcomeSeen}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-5 py-3 text-[14px] font-semibold text-slate-800 transition hover:border-slate-500 hover:bg-white dark:border-white/20 dark:text-white dark:hover:border-white/40"
            >
              <GoogleMark />
              Sign in with Google
            </a>
          </div>
        </section>
      </main>
    </div>
  );
}
