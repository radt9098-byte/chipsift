import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { googleStartUrl } from "../lib/api.js";
import { loadJson } from "../lib/data.js";
import { relativeTime } from "../lib/format.js";
import { SECTIONS, SECTION_BY_ID, routeFor } from "../lib/sections.js";
import { useSeo } from "../lib/seo.js";
import { useInView, useReducedMotion } from "../hooks/useMotion.js";
import { Icon } from "../components/Icon.jsx";
import { Logo } from "../components/Logo.jsx";
import { CountUp, Reveal, Words } from "../components/Reveal.jsx";
import { GoogleMark } from "./LoginPage.jsx";
import { PrivacyContent } from "./PrivacyPage.jsx";
import { TermsContent } from "./TermsPage.jsx";

/**
 * Get started: the one page a first-time visitor sees before the news.
 *
 * It shows what the site is, lets the day's brief rotate past so the value is
 * seen instead of read about, and keeps the full terms and privacy text one
 * click away. Every animation here is decoration: the page reads the same
 * with motion reduced or scripting off. "Get started" (or signing in) records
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

const KEEP_LABELS = [
  { icon: "bookmark", label: "Saved", note: "in folders" },
  { icon: "image", label: "Clipped", note: "screenshots" },
  { icon: "pen", label: "Marked up", note: "crop, pen, shapes" },
  { icon: "cloud-check", label: "Backed up", note: "ZIP or Drive" },
];

const SLIDE_MS = 5200;

const linkFocus =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500";

function GetStarted({ onStart, glow = false, className = "" }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className={`inline-flex items-center justify-center rounded-full bg-slate-900 px-6 py-3.5 text-[14px] font-semibold text-white transition duration-300 hover:bg-slate-700 dark:bg-cyan-300 dark:text-slate-950 dark:hover:bg-cyan-200 ${
        glow ? "cta-glow" : ""
      } ${linkFocus} ${className}`}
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
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-slate-900/[0.08] pb-3 dark:border-white/[0.08]">
      <h2
        id={id}
        className="font-display text-[26px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[32px]"
      >
        {typeof children === "string" ? <Words text={children} /> : children}
      </h2>
      {note ? <span className="text-[12px] text-slate-500 dark:text-slate-400">{note}</span> : null}
    </div>
  );
}

/**
 * Today's brief as a carousel: the lead rotates through the five top stories
 * from home.json, with the other four always listed beside it. Nothing here
 * is invented; if the file is missing the section quietly drops out. With
 * reduced motion it stays on the first story and is driven only by its
 * previous/next buttons.
 */
function TodaysBrief() {
  const [brief, setBrief] = useState(null);
  const [failed, setFailed] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cardRef, inView] = useInView();
  const reduced = useReducedMotion();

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

  const stories = brief?.hero || [];
  const count = stories.length;
  const active = count ? Math.min(index, count - 1) : 0;

  useEffect(() => {
    if (reduced || paused || !inView || count < 2) return undefined;
    const timer = window.setTimeout(() => {
      setIndex((active + 1) % count);
    }, SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [reduced, paused, inView, count, active]);

  if (failed) return null;

  const lead = stories[active];
  const rest = lead ? stories.filter((_, i) => i !== active).slice(0, 4) : [];
  const total = brief?.totals?.kept;
  const desks = brief?.counts ? Object.keys(brief.counts).length : 0;

  const step = (delta) => setIndex((active + delta + count) % count);

  return (
    <section aria-labelledby="brief-heading" className="mt-16 sm:mt-20">
      <SectionHeading
        id="brief-heading"
        note={brief?.generatedAt ? `Updated ${relativeTime(brief.generatedAt)}` : null}
      >
        Today's brief
      </SectionHeading>

      {lead ? (
        <>
          <Reveal className="mt-6" delay={60}>
            <div ref={cardRef} className="glass-surface overflow-hidden rounded-3xl p-4 sm:p-6">
              <div key={active} className="brief-slide grid gap-x-10 gap-y-6 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <p className="text-[12px]">
                  <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                    {SECTION_BY_ID[lead.section || lead.category]?.label || lead.category}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {" "}
                    · {lead.source} · {relativeTime(lead.publishedAt)}
                  </span>
                </p>
                <p className="mt-2 font-display text-[24px] font-bold leading-[1.12] tracking-[-0.02em] text-slate-900 dark:text-white sm:text-[30px]">
                  {lead.title}
                </p>
                {lead.summary ? (
                  <p className="clamp-2 mt-3 max-w-xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                    {lead.summary}
                  </p>
                ) : null}
              </div>

              <div className="lg:col-span-5">
                <ol className="divide-y divide-slate-900/[0.07] border-t border-slate-900/[0.07] dark:divide-white/[0.07] dark:border-white/[0.08] lg:border-t-0">
                  {rest.map((item, position) => {
                    const desk = SECTION_BY_ID[item.section || item.category];
                    const rank = stories.indexOf(item) + 1;
                    return (
                      <li key={item.id} className="flex gap-3 py-3 lg:py-2.5">
                        <span className="w-4 shrink-0 pt-0.5 text-[12px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                          {rank || position + 2}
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

            <div className="mt-5 flex items-center gap-3 border-t border-slate-900/[0.07] pt-4 dark:border-white/[0.08]">
              {!reduced && count > 1 ? (
                <span
                  className="relative hidden h-1 flex-1 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/10 sm:block"
                  aria-hidden="true"
                >
                  <span
                    key={active}
                    className="progress-run block h-full w-full rounded-full bg-cyan-500/80 dark:bg-cyan-300/80"
                    style={{
                      "--progress-ms": `${SLIDE_MS}ms`,
                      animationPlayState: paused ? "paused" : "running",
                    }}
                  />
                </span>
              ) : (
                <span className="flex-1" />
              )}
              <span
                className="text-[11.5px] font-medium tabular-nums text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              >
                {active + 1} / {count}
              </span>
              {count > 1 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label="Previous story in today's brief"
                    className={`glass-field inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white ${linkFocus}`}
                  >
                    <Icon name="chevron-left" className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => step(1)}
                    aria-label="Next story in today's brief"
                    className={`glass-field inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white ${linkFocus}`}
                  >
                    <Icon name="chevron-right" className="h-4 w-4" />
                  </button>
                  {!reduced ? (
                    <button
                      type="button"
                      onClick={() => setPaused((value) => !value)}
                      aria-label={paused ? "Play the brief carousel" : "Pause the brief carousel"}
                      aria-pressed={paused}
                      className={`glass-field inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white ${linkFocus}`}
                    >
                      <Icon name={paused ? "play" : "pause"} className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ) : null}
              </div>
            </div>
          </Reveal>

          {typeof total === "number" ? (
            <p className="mt-4 text-[12.5px] text-slate-500 dark:text-slate-400">
              <CountUp value={total} className="font-semibold text-slate-900 dark:text-white" /> stories
              across {desks} desks. Every headline links to the publisher who reported it.
            </p>
          ) : null}
        </>
      ) : (
        <div className="glass-surface mt-6 space-y-3 rounded-3xl p-6" aria-hidden="true">
          <div className="h-3 w-40 animate-pulse rounded bg-slate-900/10 dark:bg-white/[0.07]" />
          <div className="h-8 w-3/4 animate-pulse rounded bg-slate-900/10 dark:bg-white/[0.07]" />
          <div className="h-8 w-1/2 animate-pulse rounded bg-slate-900/10 dark:bg-white/[0.07]" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-slate-900/10 dark:bg-white/[0.07]" />
        </div>
      )}
    </section>
  );
}

/** One moving row of desk links. The second copy exists only to close the loop. */
function MarqueeRow({ sections, reverse = false }) {
  return (
    <div className={`marquee ${reverse ? "marquee-reverse" : ""}`}>
      <div className="marquee-track">
        <div className="marquee-seq">
          {sections.map((section) => (
            <MarqueeItem key={section.id} section={section} />
          ))}
        </div>
        <div className="marquee-seq marquee-clone" aria-hidden="true">
          {sections.map((section) => (
            <MarqueeItem key={`clone-${section.id}`} section={section} clone />
          ))}
        </div>
      </div>
    </div>
  );
}

function MarqueeItem({ section, clone = false }) {
  return (
    <Link
      to={routeFor(section.id)}
      onClick={markWelcomeSeen}
      tabIndex={clone ? -1 : undefined}
      className="marquee-item group inline-flex shrink-0 items-center gap-2.5 px-5 py-2.5 font-display text-[22px] font-bold tracking-[-0.02em] text-slate-900 underline-offset-[6px] transition-colors duration-300 hover:text-cyan-700 hover:underline dark:text-white dark:hover:text-cyan-300 sm:px-7 sm:text-[28px]"
    >
      {section.label}
      <Icon
        name="arrow-right"
        className="h-4 w-4 shrink-0 text-slate-400 transition-transform duration-300 group-hover:translate-x-1 group-hover:text-cyan-600 dark:text-slate-500 dark:group-hover:text-cyan-300 sm:h-5 sm:w-5"
      />
    </Link>
  );
}

function DeskMarquee() {
  const reversed = [...SECTIONS].reverse();
  return (
    <Reveal as="section" aria-labelledby="desks-heading" className="mt-20 sm:mt-24">
      <SectionHeading id="desks-heading">Eight desks, one brief a day</SectionHeading>
      <p className="mt-4 max-w-xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
        Each desk has its own page with the full list, search, filters and sorting.
      </p>
      <div className="-mx-4 mt-6 sm:-mx-6">
        <MarqueeRow sections={SECTIONS} />
        <div className="marquee-alt mt-1 border-t border-slate-900/[0.06] pt-1 dark:border-white/[0.07]">
          <MarqueeRow sections={reversed} reverse />
        </div>
      </div>
    </Reveal>
  );
}

/** Animated mock of the Saved panel: clip, mark up, file, back up. */
function KeepShowcase() {
  return (
    <Reveal className="lg:col-span-7" delay={120}>
      <div className="glass-surface rounded-3xl p-3 sm:p-4">
        <div className="relative" aria-hidden="true">
          <div className="overflow-hidden rounded-2xl border border-slate-900/[0.06] bg-white/75 dark:border-white/[0.08] dark:bg-white/[0.04]">
            <div className="flex items-center gap-1.5 border-b border-slate-900/[0.06] px-3.5 py-2.5 dark:border-white/[0.07]">
              <span className="h-2 w-2 rounded-full bg-cyan-400/80" />
              <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-white/20" />
              <span className="h-2 w-2 rounded-full bg-slate-300 dark:bg-white/20" />
              <span className="ml-2 h-1.5 w-24 rounded-full bg-slate-900/[0.07] dark:bg-white/10" />
            </div>

            <div className="relative aspect-[16/9] p-4 sm:p-6">
              <div className="h-2.5 w-1/3 rounded-full bg-cyan-500/60 dark:bg-cyan-300/60" />
              <div className="mt-3.5 h-4 w-[86%] rounded-full bg-slate-900/[0.12] dark:bg-white/[0.14]" />
              <div className="mt-2 h-4 w-[62%] rounded-full bg-slate-900/[0.12] dark:bg-white/[0.14]" />
              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="h-14 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06]" />
                <div className="h-14 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06]" />
                <div className="h-14 rounded-lg bg-slate-900/[0.06] dark:bg-white/[0.06]" />
              </div>

              <svg
                viewBox="0 0 300 60"
                fill="none"
                preserveAspectRatio="none"
                className="absolute left-[8%] top-[27%] h-[15%] w-[64%]"
              >
                <path
                  pathLength="1"
                  d="M8 38 C 70 12, 160 10, 236 26 S 290 42, 292 32"
                  stroke="rgba(34,211,238,0.8)"
                  strokeWidth="14"
                  strokeLinecap="round"
                  className="keep-draw"
                />
              </svg>

              <span className="keep-scan absolute inset-x-3 h-px bg-gradient-to-r from-transparent via-cyan-500/80 to-transparent dark:via-cyan-300/80" />

              <span className="absolute left-3 top-3 h-4 w-4 rounded-tl border-l-2 border-t-2 border-cyan-500/80 dark:border-cyan-300/80" />
              <span className="absolute right-3 top-3 h-4 w-4 rounded-tr border-r-2 border-t-2 border-cyan-500/80 dark:border-cyan-300/80" />
              <span className="absolute bottom-3 left-3 h-4 w-4 rounded-bl border-b-2 border-l-2 border-cyan-500/80 dark:border-cyan-300/80" />
              <span className="absolute bottom-3 right-3 h-4 w-4 rounded-br border-b-2 border-r-2 border-cyan-500/80 dark:border-cyan-300/80" />

              <span
                className="keep-pop absolute right-4 top-4 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white shadow-md dark:bg-cyan-300 dark:text-slate-950"
                style={{ "--i": 0 }}
              >
                <Icon name="bookmark-filled" className="h-4 w-4" />
              </span>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-3 px-1">
            <span className="keep-bob inline-flex text-cyan-600 dark:text-cyan-300">
              <Icon name="cloud-check" className="h-4 w-4" />
            </span>
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900/[0.08] dark:bg-white/10">
              <span className="keep-fill block h-full w-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-500" />
            </span>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Backed up</span>
          </div>
        </div>

        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {KEEP_LABELS.map((item, position) => (
            <li
              key={item.label}
              className="keep-item flex items-center gap-2 rounded-xl bg-white/45 px-2.5 py-2 dark:bg-white/[0.04]"
              style={{ "--i": position }}
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900/[0.06] text-slate-700 dark:bg-white/[0.08] dark:text-slate-200">
                <Icon name={item.icon} className="h-3.5 w-3.5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[12.5px] font-semibold text-slate-900 dark:text-white">
                  {item.label}
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {item.note}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Reveal>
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
    <div className="relative min-h-screen overflow-x-clip text-slate-900 dark:text-slate-100">
      {/* Soft colour field over the whole page; the glass panels sit above it. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="orb orb-c" />
      </div>

      <header className="relative z-10 mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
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

      <main className="relative z-10 mx-auto max-w-5xl px-4 pb-24 sm:px-6">
        {/* 1. Opening: what it is and the one next step, clear in three seconds. */}
        <section className="pt-8 sm:pt-14">
          <h1 className="max-w-3xl font-display text-[40px] font-extrabold leading-[0.98] tracking-[-0.035em] text-slate-900 dark:text-white sm:text-[68px]">
            <Words text="The day in tech, in one calm brief." onLoad />
          </h1>
          <p
            className="rise-in mt-5 max-w-xl text-[16px] leading-relaxed text-slate-600 dark:text-slate-300 sm:text-[17px]"
            style={{ "--d": "260ms" }}
          >
            Eight desks, ranked by importance, on one page. A few minutes to read.
          </p>
          <div
            className="rise-in mt-7 flex flex-wrap items-center gap-x-6 gap-y-4"
            style={{ "--d": "380ms" }}
          >
            <GetStarted onStart={start} glow />
            <SignInLink />
          </div>
          <p
            className="rise-in mt-4 text-[12.5px] text-slate-500 dark:text-slate-400"
            style={{ "--d": "480ms" }}
          >
            Reading never needs an account. Signing in just keeps saves on every device.
          </p>
        </section>

        {/* 2. The product itself, rotating through the same file the homepage loads. */}
        <TodaysBrief />

        {/* 3. What is on the page, as two moving rows rather than a card grid. */}
        <DeskMarquee />

        {/* 4. The one standalone statement on the page. */}
        <Reveal as="section" className="mt-20 border-y border-slate-900/[0.08] py-10 dark:border-white/[0.08] sm:mt-24 sm:py-14">
          <p className="max-w-3xl font-display text-[26px] font-bold leading-[1.12] tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[38px]">
            <Words text="No ads. No analytics. No paywall. Reading never needs an account." />
          </p>
        </Reveal>

        {/* 5. What happens to what you keep, shown as motion instead of a list. */}
        <section aria-labelledby="keep-heading" className="mt-20 grid gap-x-10 gap-y-8 sm:mt-24 lg:grid-cols-12">
          <Reveal className="lg:col-span-5">
            <h2
              id="keep-heading"
              className="font-display text-[26px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[32px]"
            >
              <Words text="What you save stays saved" />
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
              Bookmarks and screenshots live in the Saved panel. A dead link never deletes your copy.
            </p>
          </Reveal>
          <KeepShowcase />
        </section>

        {/* 6. The honest comparison. */}
        <section aria-labelledby="compare-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="compare-heading">How it compares</SectionHeading>
          <Reveal as="p" className="mt-4 max-w-2xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
            A small independent digest, not a newsroom. The other columns describe what is common, not
            any one site.
          </Reveal>
          <Reveal className="glass-surface mt-6 overflow-x-auto rounded-2xl p-1 sm:p-2">
            <table className="compare-rows w-full min-w-[680px] border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-slate-900/[0.12] dark:border-white/20">
                  <th scope="col" className="w-[15%] px-3 pb-2.5 pt-3 font-medium text-slate-500 dark:text-slate-400 sm:px-4">
                    <span className="sr-only">Aspect</span>
                  </th>
                  <th
                    scope="col"
                    className="w-[34%] px-3 pb-2.5 pt-3 font-display text-[15px] font-bold text-slate-900 dark:text-white sm:px-4"
                  >
                    ChipSift
                  </th>
                  <th scope="col" className="px-3 pb-2.5 pt-3 font-medium text-slate-500 dark:text-slate-400 sm:px-4">
                    Typical tech news site
                  </th>
                  <th scope="col" className="px-3 pb-2.5 pt-3 font-medium text-slate-500 dark:text-slate-400 sm:px-4">
                    Social feed
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row, position) => (
                  <tr
                    key={row.label}
                    style={{ "--row": position }}
                    className="border-t border-slate-900/[0.07] dark:border-white/[0.07]"
                  >
                    <th scope="row" className="px-3 py-3 align-top font-semibold text-slate-700 dark:text-slate-200 sm:px-4">
                      {row.label}
                    </th>
                    <td className="px-3 py-3 align-top font-medium text-slate-900 dark:text-white sm:px-4">
                      {row.chipsift}
                    </td>
                    <td className="px-3 py-3 align-top text-slate-500 dark:text-slate-400 sm:px-4">
                      {row.typical}
                    </td>
                    <td className="px-3 py-3 align-top text-slate-500 dark:text-slate-400 sm:px-4">
                      {row.social}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Reveal>
        </section>

        {/* 7. About the person behind it (wording to be replaced by the author). */}
        <Reveal as="section" aria-labelledby="about-heading" className="mt-20 sm:mt-24">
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
        </Reveal>

        {/* 8. The full legal text, the same copy as /terms and /privacy. */}
        <Reveal as="section" aria-labelledby="legal-heading" className="mt-20 sm:mt-24">
          <SectionHeading id="legal-heading">Terms and privacy</SectionHeading>
          <p className="mt-4 max-w-2xl text-[14.5px] leading-relaxed text-slate-600 dark:text-slate-300">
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

          <div className="mt-6 border-b border-slate-900/[0.08] dark:border-white/[0.08]">
            <details className="group border-t border-slate-900/[0.08] dark:border-white/[0.08]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-display text-[17px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden dark:text-white">
                Terms of use
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="detail-body pb-6">
                <TermsContent />
              </div>
            </details>

            <details className="group border-t border-slate-900/[0.08] dark:border-white/[0.08]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-display text-[17px] font-bold text-slate-900 [&::-webkit-details-marker]:hidden dark:text-white">
                Privacy policy
                <Icon
                  name="chevron-down"
                  className="h-4 w-4 shrink-0 text-slate-400 transition group-open:rotate-180"
                />
              </summary>
              <div className="detail-body pb-6">
                <PrivacyContent />
              </div>
            </details>
          </div>
        </Reveal>

        {/* 9. Close: the same two ways in, standing on the page itself. */}
        <Reveal as="section" className="mt-20 border-t border-slate-900/[0.08] pt-10 dark:border-white/[0.08] sm:mt-24">
          <h2 className="font-display text-[30px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white sm:text-[38px]">
            <Words text="Everything above is free." />
          </h2>
          <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
            No tour, no checklist, no second welcome screen. The site is one page away.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4">
            <GetStarted onStart={start} />
            <SignInLink />
          </div>
        </Reveal>
      </main>
    </div>
  );
}
