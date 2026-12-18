/**
 * ChipSift wordmark: code brackets around a stack of bars, then the name.
 *
 * The mark is a code bracket pair `< >` holding three cyan bars - "code" and
 * "news feed" in one shape. Two colours so it carries in both themes:
 *   - the brackets follow the text colour (near-white on dark, near-black on
 *     light), via currentColor, so they never need a theme switch;
 *   - the bars stay cyan, with a slightly deeper cyan on light backgrounds so
 *     they keep contrast against white.
 *
 * At favicon size the three bars crowd into a blob, so the favicon uses a
 * deliberately simplified version (two thicker bars). That is normal practice:
 * a 16px glyph needs fewer, heavier shapes than a 32px one.
 */

/** The mark on its own. `className` sets the size; it inherits text colour. */
export function LogoMark({ className = "" }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={className}
      role="img"
      aria-label="ChipSift"
      focusable="false"
      fill="none"
    >
      {/* Brackets: inherit the surrounding text colour, so they are automatically
          correct in both themes without a duplicate dark: class. */}
      <g
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M11.8 8.8 4.4 16l7.4 7.2" />
        <path d="M20.2 8.8 27.6 16l-7.4 7.2" />
      </g>

      {/* Bars. Light mode uses a deeper cyan (cyan-600) for contrast on white. */}
      <g className="fill-cyan-500 dark:fill-cyan-400">
        <rect x="10.2" y="10.6" width="11.6" height="2.4" rx="1.2" />
        <rect x="10.2" y="14.8" width="11.6" height="2.4" rx="1.2" />
        <rect x="10.2" y="19" width="11.6" height="2.4" rx="1.2" />
      </g>
    </svg>
  );
}

/** Mark + wordmark. `withIcon={false}` gives the text on its own. */
export function Logo({ size = "md", withIcon = true, className = "" }) {
  const sizes = {
    sm: { text: "text-[15px]", icon: "h-6 w-6", gap: "gap-1.5" },
    md: { text: "text-lg", icon: "h-8 w-8", gap: "gap-2" },
    lg: { text: "text-2xl", icon: "h-10 w-10", gap: "gap-2.5" },
  };
  const s = sizes[size] || sizes.md;

  return (
    <span className={`inline-flex items-center ${s.gap} ${className}`}>
      {withIcon ? (
        <LogoMark className={`${s.icon} shrink-0 text-slate-900 dark:text-white`} />
      ) : null}
      {/* One ink for the name: the mark already carries the accent. */}
      <span
        className={`font-display font-extrabold leading-none tracking-[-0.02em] text-slate-900 dark:text-white ${s.text}`}
      >
        ChipSift
      </span>
    </span>
  );
}
