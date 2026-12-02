import { Link } from "react-router-dom";

import { SECTIONS, routeFor } from "../lib/sections.js";
import { useSeo } from "../lib/seo.js";
import { EmptyState } from "../components/ui.jsx";
import { Icon } from "../components/Icon.jsx";

/** 404 for an unknown path. Keeps a way back into the site. */
export function NotFoundPage() {
  useSeo({
    title: "Page not found - ChipSift",
    description: "That page does not exist. Every ChipSift section is listed below.",
    path: "/",
    noindex: true,
  });

  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <EmptyState
        title="That page does not exist"
        hint="The link may be out of date. Every section is listed below."
        icon="search"
        heading
      />
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-[12.5px] font-semibold text-white dark:bg-white dark:text-slate-900"
        >
          <Icon name="arrow-left" className="h-3.5 w-3.5" />
          Back to home
        </Link>
        {SECTIONS.map((section) => (
          <Link
            key={section.id}
            to={routeFor(section.id)}
            className="rounded-full border border-slate-200 px-3 py-2 text-[12.5px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:text-slate-300 dark:hover:text-white"
          >
            {section.short}
          </Link>
        ))}
      </div>
    </div>
  );
}
