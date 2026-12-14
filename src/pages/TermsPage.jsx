import { Link } from "react-router-dom";

import { useSeo } from "../lib/seo.js";
import { Icon } from "../components/Icon.jsx";

/**
 * Terms of use.
 *
 * Kept short and factual because the service is small and free: what the site
 * is, what it does not promise, and who owns what. Google asks for a terms
 * link, and a wall of invented legalese would be less honest than this.
 */
export function TermsPage() {
  useSeo({
    title: "Terms of use - ChipSift",
    description:
      "The terms for using ChipSift: what the site is, what it does not promise, and how accounts may be used.",
    path: "/terms",
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <Icon name="arrow-left" className="h-3.5 w-3.5" />
        Back to ChipSift
      </Link>

      <h1 className="mt-4 font-display text-[26px] font-bold tracking-tight text-slate-900 dark:text-white">
        Terms of use
      </h1>
      <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">
        Last updated 3 December 2026
      </p>

      <TermsContent />

      <p className="mt-10 border-t border-slate-200 pt-5 text-[12.5px] text-slate-500 dark:border-white/10 dark:text-slate-400">
        See also the{" "}
        <Link to="/privacy" className="font-medium underline underline-offset-2">
          privacy policy
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * The terms themselves, without the page around them - shown in full on the Get
 * started page so there is only ever one copy of the wording.
 */
export function TermsContent() {
  return (
    <div className="mt-6 space-y-6 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            What ChipSift is
          </h2>
          <p className="mt-2">
            A free daily digest of technology news. Headlines and short summaries come from public
            sources and link to the original publisher. ChipSift does not host or republish those
            articles, and all credit for them belongs to their publishers.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            No warranty
          </h2>
          <p className="mt-2">
            The site is provided as it is. It is a personal project, not a newsroom: stories may be
            miscategorised, links may break, and the site may be unavailable while it is updated. It
            is not a substitute for the original reporting it links to, and nothing here is advice.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            Accounts
          </h2>
          <p className="mt-2">
            An account exists only to keep your saved stories on more than one device. Please use one
            account per person and keep your password to yourself. Accounts are not shared, sold or
            transferred, and ChipSift may remove an account that is used to attack or overload the
            service.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            Acceptable use
          </h2>
          <p className="mt-2">
            Do not attempt to break into other accounts, scrape the service at a volume that degrades
            it, or use it to distribute malware or spam. Automated access to the public JSON data is
            fine; automated account creation is not.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            Ownership
          </h2>
          <p className="mt-2">
            The ChipSift name, logo and design belong to the site. Article text, images and trademarks
            belong to their respective publishers. Linking to ChipSift is welcome.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            Changes
          </h2>
          <p className="mt-2">
            These terms may change as the site does. The date above always reflects the current
            version. Continuing to use the site after a change means the new version applies.
          </p>
        </div>

        <div>
          <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">
            Contact
          </h2>
          <p className="mt-2">
            Questions about these terms, or a request to delete your account:{" "}
            <a
              href="mailto:radt9098@gmail.com"
              className="font-medium text-cyan-700 underline underline-offset-2 dark:text-cyan-300"
            >
              radt9098@gmail.com
            </a>
          </p>
        </div>
      </div>
  );
}
