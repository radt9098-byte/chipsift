import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { googleStartUrl } from "../lib/api.js";
import { loadJson } from "../lib/data.js";
import { relativeTime } from "../lib/format.js";
import { SECTIONS, SECTION_BY_ID, routeFor } from "../lib/sections.js";
import { useSeo } from "../lib/seo.js";
import { Icon } from "../components/Icon.jsx";
import { Logo } from "../components/Logo.jsx";
import { GoogleMark } from "./LoginPage.jsx";
import { PrivacyContent } from "./PrivacyPage.jsx";
import { TermsContent } from "./TermsPage.jsx";

/**
 * Get started: the one page a first-time visitor sees before the news.
 *
 * It explains what the site is and what it costs without describing how it is
 * built, shows a live sample of the day's brief, compares the site honestly
 * with the alternatives, and carries the full terms and privacy text so nobody
 * has to hunt for them. Leaving through "Get started" (or signing in) records
 * that this has been seen, and the gate in main.jsx never sends that browser
 * here again.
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

/** What you can do with what you save, as plain rows: label left, fact right. */
const KEEPS = [
  {
    term: "Saved stories",
    text: "Tap the bookmark on any story to keep it and sort saves into folders. They live in this browser, and reach your other devices only if you sign in.",
  },
  {
    term: "Screenshots",
    text: "Clip a page with the ChipSift Clips extension and it lands in the library inside the Saved panel. Links rot and pages change; your copy does not.",
  },
  {
    term: "Editor",
    text: "Crop, rotate, draw with a pen or highlighter, and add shapes or lines with an arrow or dot at either end. Marks are baked into the saved image.",
  },
  {
    term: "Backups",
    text: "Download the whole library as a ZIP whenever you like, or connect Google Drive and a fresh copy is written after every change.",
  },
];

const linkFocus =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500";

function GetStarted({ onStart, className = "" }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className={`inline-flex items-center justify-center rounded-lg bg-slate-900 px-6 py-3.5 text-[14px] font-semibold text-white transition hover:bg-slate-700 dark:bg-cyan-300 dark:text-slate-950 dark:hover:bg-cyan-200 ${linkFocus} ${className}`}
    >
      Get started
    </button>
  );
}

function SignInLink({ className = "" }) {
  return (
    <a
      href={googleStartUrl("/")}
      onClick={markWelcomeSeen}
      className={`inline-flex items-center gap-2 text-[14px] font-semibold text-slate-700 underline decoration-slate-300 underline-offset-[6px] transition hover:text-slate-900 hover:decoration-slate-900 dark:text-slate-200 dark:decoration-slate-600 dark:hover:text-white dark:hover:decoration-white ${linkFocus} ${className}`}
    >
      <GoogleMark />
      Sign in with Google
    </a>
  );
}

function SectionHeading({ id, children, note }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
      <h2
        id={id}
        className="font-display text-[26px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[32px]"
      >
        {children}
      </h2>
      {note ? <span className="text-[12px] text-slate-500 dark:text-slate-400">{note}</span> : null}
    </div>
  );
}

/**
 * A live sample of the day's brief, taken from the same home.json the homepage
 * loads. Nothing here is invented: if the file is missing the section quietly
 * drops out, and while it loads the space is held by a plain skeleton.
 */
function TodaysBrief() {
  const [brief, setBrief] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    loadJson("home.json")
      .then((data) => {
        if (active) setBrief(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (failed) return null;

  const hero = brief?.hero?.[0];
  const rest = brief?.hero?.slice(1, 5) || [];
  const total = brief?.totals?.kept;
  const desks = brief?.counts ? Object.keys(brief.counts).length : 0;

  return (
    <section aria-labelledby="brief-heading" className="mt-20 sm:mt-24">
      <SectionHeading
        id="brief-heading"
        note={brief?.generatedAt ? `Updated ${relativeTime(brief.generatedAt)}` : null}
      >
        Today's brief
      </SectionHeading>

      {hero ? (
        <>
          <div className="mt-6 grid gap-x-10 gap-y-7 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <p className="text-[12px]">
                <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                  {SECTION_BY_ID[hero.section || hero.category]?.label || hero.category}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {" "}
                  · {hero.source} · {relativeTime(hero.publishedAt)}
                </span>
              </p>
              <p className="mt-2 font-display text-[24px] font-bold leading-[1.12] tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[30px]">
                {hero.title}
              </p>
              {hero.summary ? (
                <p className="clamp-2 mt-3 max-w-xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {hero.summary}
                </p>
              ) : null}
            </div>

            <div className="lg:col-span-5">
              <ol className="divide-y divide-slate-200/80 border-t border-slate-200 dark:divide-white/[0.07] dark:border-white/[0.08] lg:border-t-0">
                {rest.map((item, index) => {
                  const desk = SECTION_BY_ID[item.section || item.category];
                  return (
                    <li key={item.id} className="flex gap-3 py-3 lg:py-2.5">
                      <span className="w-4 shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                        {index + 2}
                      </span>
                      <div className="min-w-0">
                        <p className="clamp-2 text-[14px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                          {desk?.short || item.category} · {item.source} · {relativeTime(item.publishedAt)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          {typeof total === "number" ? (
            <p className="mt-6 text-[12.5px] text-slate-500 dark:text-slate-400">
              {total} stories across {desks} sections in this build. Every headline links to the publisher who
              reported it.
            </p>
          ) : null}
        </>
      ) : (
        <div className="mt-6 space-y-3" aria-hidden="true">
          <div className="h-3 w-40 animate-pulse rounded bg-slate-200 dark:bg-white/[0.07]" />
          <div className="h-8 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-white/[0.07]" />
          <div className="h-8 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-white/[0.07]" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-white/[0.07]" />
        </div>
      )}
    </section>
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

  const textLink =
    "font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 transition hover:decoration-slate-900 dark:text-white dark:decoration-slate-600 dark:hover:decoration-white";

  return (
    <div className="min-h-screen bg-[#fafaf9] text-slate-900 dark:bg-[#080a0d] dark:text-slate-100">
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Link to="/welcome" className="flex items-center" aria-label="ChipSift">
          <Logo size="md" />
        </Link>
        <button
          type="button"
          onClick={start}
          className={`rounded text-[13px] font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white ${linkFocus}`}
        >
          Skip to the site
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24 sm:px-6">
        {/* 1. Opening: what it is and the one next step, clear in three seconds. */}
        <section className="pt-10 sm:pt-16">
          <h1 className="max-w-3xl font-display text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-slate-900 dark:text-white sm:text-[68px]">
            The day in tech, in one calm brief.
          </h1>
          <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-[17px]">
            ChipSift puts one day of technology news on a single page and ranks it by importance — AI,
            chips, devices, games, open source, developer news, videos and free courses. It takes a few
            minutes to read.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4">
            <GetStarted onStart={start} />
            <SignInLink />
          </div>
          <p className="mt-4 text-[12.5px] text-slate-500 dark:text-slate-400">
            Signing in is optional. It keeps saved stories on every device you use.
          </p>
        </section>

        {/* 2. The product itself, from the same file the homepage loads. */}
        <TodaysBrief />

        {/* 3. What is on the page, as an index rather than a card grid. */}
        <section aria-labelledby="desks-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="desks-heading" note="Links open the desk">
            Eight desks, one page a day
          </SectionHeading>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            Every desk has its own page with the full list, search, filters and sorting. On the homepage,
            each one gets a short preview.
          </p>
          <ul className="mt-6 grid grid-cols-1 gap-x-10 sm:grid-cols-2">
            {SECTIONS.map((section) => (
              <li key={section.id} className="border-t border-slate-200 dark:border-white/[0.08]">
                <Link
                  to={routeFor(section.id)}
                  onClick={markWelcomeSeen}
                  className="group flex flex-col gap-0.5 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                >
                  <span className="text-[16px] font-semibold text-slate-900 underline-offset-4 group-hover:underline dark:text-slate-100">
                    {section.label}
                  </span>
                  <span className="text-[12.5px] text-slate-500 dark:text-slate-400 sm:shrink-0 sm:text-right">
                    {section.blurb}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* 4. The one standalone statement on the page. */}
        <section className="mt-20 border-y border-slate-200 py-10 dark:border-white/[0.08] sm:mt-24 sm:py-14">
          <p className="max-w-3xl font-display text-[26px] font-bold leading-[1.12] tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[38px]">
            No ads. No analytics. No paywall. Reading never needs an account.
          </p>
        </section>

        {/* 5. What happens to what you keep. */}
        <section aria-labelledby="keep-heading" className="mt-20 grid gap-x-10 gap-y-6 sm:mt-24 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2
              id="keep-heading"
              className="font-display text-[26px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[32px]"
            >
              What you save stays saved
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
              Saved stories and screenshots live in the Saved panel, not on a separate page. Nothing there
              is removed because a link rotted or a page changed.
            </p>
          </div>
          <dl className="lg:col-span-7 lg:col-start-6">
            {KEEPS.map((row) => (
              <div
                key={row.term}
                className="grid gap-1 border-t border-slate-200 py-4 dark:border-white/[0.08] sm:grid-cols-[9rem_1fr] sm:gap-6"
              >
                <dt className="text-[13.5px] font-semibold text-slate-900 dark:text-slate-100">
                  {row.term}
                </dt>
                <dd className="text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">{row.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* 6. The honest comparison. */}
        <section aria-labelledby="compare-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="compare-heading">How it compares</SectionHeading>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            ChipSift is a small, independent digest, not a newsroom. The other two columns describe what
            is common rather than any one site — plenty of good outlets sit somewhere in between.
          </p>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-slate-300 dark:border-white/20">
                  <th scope="col" className="w-[15%] pb-2.5 pr-4 font-medium text-slate-500 dark:text-slate-400">
                    <span className="sr-only">Aspect</span>
                  </th>
                  <th
                    scope="col"
                    className="w-[34%] pb-2.5 pr-4 font-display text-[15px] font-bold text-slate-900 dark:text-white"
                  >
                    ChipSift
                  </th>
                  <th scope="col" className="pb-2.5 pr-4 font-medium text-slate-500 dark:text-slate-400">
                    Typical tech news site
                  </th>
                  <th scope="col" className="pb-2.5 font-medium text-slate-500 dark:text-slate-400">
                    Social feed
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-t border-slate-200/80 first:border-t-0 dark:border-white/[0.07]">
                    <th
                      scope="row"
                      className="py-3 pr-4 align-top font-semibold text-slate-700 dark:text-slate-200"
                    >
                      {row.label}
                    </th>
                    <td className="py-3 pr-4 align-top font-medium text-slate-900 dark:text-white">
                      {row.chipsift}
                    </td>
                    <td className="py-3 pr-4 align-top text-slate-500 dark:text-slate-400">{row.typical}</td>
                    <td className="py-3 align-top text-slate-500 dark:text-slate-400">{row.social}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 7. About the person behind it (wording to be replaced by the author). */}
        <section aria-labelledby="about-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="about-heading">About me</SectionHeading>
          <div className="mt-5 max-w-2xl space-y-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              ChipSift is an independent, one-person project. There is no newsroom, no advertising and no
              analytics, and reading it never needs an account.
            </p>
            <p>
              Headlines and summaries always link to the people who did the reporting. The value here is
              the sorting, the saving, and the fact that nothing on the page is trying to sell you
              anything.
            </p>
            <p>
              Want to say hello, or suggest a source worth following? Write to{" "}
              <a href="mailto:radt9098@gmail.com" className={textLink}>
                radt9098@gmail.com
              </a>
              .
            </p>
          </div>
        </section>

        {/* 8. The full legal text, the same copy as /terms and /privacy. */}
        <section aria-labelledby="legal-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="legal-heading">Terms and privacy</SectionHeading>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            The full text, not a summary. The same policies also live at{" "}
            <Link to="/terms" className={textLink}>
              /terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className={textLink}>
              /privacy
            </Link>
            .
          </p>

          <div className="mt-6 border-b border-slate-200 dark:border-white/[0.08]">
            <details className="group border-t border-slate-200 dark:border-white/[0.08]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-display text-[17px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden dark:text-white">
                Terms of use
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="pb-6">
                <TermsContent />
              </div>
            </details>

            <details className="group border-t border-slate-200 dark:border-white/[0.08]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-display text-[17px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden dark:text-white">
                Privacy policy
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="pb-6">
                <PrivacyContent />
              </div>
            </details>
          </div>
        </section>

        {/* 9. Close: the same two ways in, standing on the page itself. */}
        <section className="mt-20 border-t border-slate-200 pt-10 dark:border-white/[0.08] sm:mt-24">
          <h2 className="font-display text-[30px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[38px]">
            Everything above is free.
          </h2>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            No tour, no checklist, no second welcome screen. The site is one page away.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
            <GetStarted onStart={start} />
            <SignInLink />
          </div>
        </section>
      </main>
    </div>
  );
}
