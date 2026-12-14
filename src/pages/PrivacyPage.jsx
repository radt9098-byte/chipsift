import { Link } from "react-router-dom";

import { useSeo } from "../lib/seo.js";
import { Icon } from "../components/Icon.jsx";

/**
 * Privacy policy.
 *
 * This is written to be true of the code rather than aspirational: it lists
 * exactly what is stored, where, and for how long. Google requires a public
 * privacy policy link for any OAuth app, and a policy that overstates or
 * understates what the site does would be worse than none.
 */

const UPDATED = "3 December 2026";

function Section({ title, children }) {
  return (
    <section className="mt-8">
      <h2 className="font-display text-[16px] font-bold text-slate-900 dark:text-white">{title}</h2>
      <div className="mt-2 space-y-2.5 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
        {children}
      </div>
    </section>
  );
}

export function PrivacyPage() {
  useSeo({
    title: "Privacy policy - ChipSift",
    description:
      "What ChipSift stores, who can see it, how long it is kept, and how to delete it. No analytics, no tracking, no advertising.",
    path: "/privacy",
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
        Privacy policy
      </h1>
      <p className="mt-1 text-[12.5px] text-slate-500 dark:text-slate-400">Last updated {UPDATED}</p>

      <PrivacyContent />

      <p className="mt-10 border-t border-slate-200 pt-5 text-[12.5px] text-slate-500 dark:border-white/10 dark:text-slate-400">
        See also the{" "}
        <Link to="/terms" className="font-medium underline underline-offset-2">
          terms of use
        </Link>
        .
      </p>
    </div>
  );
}

/**
 * The policy itself, without the page around it.
 *
 * The Get started page has to show the same text, and a second copy would drift
 * from this one the first time anything changed.
 */
export function PrivacyContent() {
  return (
    <>
      <p className="mt-5 text-[13.5px] leading-relaxed text-slate-600 dark:text-slate-300">
        ChipSift is a free tech news digest. It has no advertising, no analytics, no tracking pixels
        and no third-party scripts. There is no need to create an account to read it.
      </p>

      <Section title="If you never sign in">
        <p>
          Nothing about you is sent to ChipSift. Your saved stories are kept in your own browser's
          local storage and never leave your device. Clearing your browser data deletes them.
        </p>
        <p>
          Like any website, the host (Cloudflare) records standard technical request logs such as IP
          address and browser type for security and reliability. ChipSift does not read or store
          those logs itself.
        </p>
      </Section>

      <Section title="If you create an account">
        <p>These are the only things stored, and all of them are shown here:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">Your email address</strong>{" "}
            and, if you choose to give one, your display name.
          </li>
          <li>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">A password hash</strong>{" "}
            — never the password itself. It is derived with PBKDF2-SHA256 using a random per-account
            salt, and it cannot be turned back into your password.
          </li>
          <li>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">The stories you saved</strong>{" "}
            — the title, link, source and date of each one.
          </li>
          <li>
            <strong className="font-semibold text-slate-800 dark:text-slate-100">A session record</strong>{" "}
            so you stay signed in: the random token's hash, when it was created and when it expires,
            plus your browser's user-agent string.
          </li>
        </ul>
        <p>
          Your email is never shown to other visitors, never sold, and never used for marketing.
          There is no newsletter.
        </p>
      </Section>

      <Section title="If you sign in with Google">
        <p>
          Google confirms who you are and shares your name, email address and profile picture. ChipSift
          stores your email, your name and the picture URL, plus Google's account identifier so the
          same account is recognised next time. ChipSift never receives your Google password and does
          not access your Gmail, Drive, contacts or any other Google data.
        </p>
        <p>
          If you sign in with Google using an address you already registered with a password, the two
          are linked into one account rather than creating a second one.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          One cookie is set, and only after you sign in: a session cookie holding a random token. It
          is <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-white/10">HttpOnly</code>{" "}
          (unreadable from JavaScript),{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-white/10">Secure</code>{" "}
          and{" "}
          <code className="rounded bg-slate-100 px-1 py-0.5 text-[12px] dark:bg-white/10">SameSite=Lax</code>
          , and it expires after 30 days. There are no analytics or advertising cookies.
        </p>
        <p>
          One preference, light or dark theme, is stored in your browser. It never leaves your device.
        </p>
      </Section>

      <Section title="How long it is kept">
        <p>
          Accounts and saved stories are kept until you delete them. Sessions expire 30 days after you
          sign in. Requesting deletion removes your account, your saved stories and your sessions
          immediately, with no backup copy retained.
        </p>
      </Section>

      <Section title="Deleting your data">
        <p>
          You can remove individual saved stories at any time from the Saved panel, or clear them all
          with one button. To delete your whole account, email the address below from the address you
          signed up with and it will be removed.
        </p>
      </Section>

      <Section title="Children">
        <p>
          ChipSift is a general-audience news site and is not directed at children under 13. Accounts
          are not knowingly created for them.
        </p>
      </Section>

      <Section title="Changes">
        <p>
          If what is stored ever changes, this page is updated and the date above changes with it.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions, or a deletion request:{" "}
          <a
            href="mailto:radt9098@gmail.com"
            className="font-medium text-cyan-700 underline underline-offset-2 dark:text-cyan-300"
          >
            radt9098@gmail.com
          </a>
        </p>
      </Section>
    </>
  );
}
