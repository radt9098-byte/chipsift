import { Icon } from "./Icon.jsx";

/**
 * Curated links to games that already exist elsewhere.
 *
 * Why links and not embeds: the portals that host most of these titles block
 * framing (CrazyGames sends `x-frame-options: SAMEORIGIN`, Poki's CSP restricts
 * `frame-ancestors` to its own domains) and their developer terms forbid
 * redistributing the games. Linking keeps the traffic with the people who made
 * them, needs no third-party script on our pages, and stays truthful to the
 * site's "no tracking, no ads" promise.
 *
 * Every URL here was checked to return 200 and is a stable, official address -
 * not a deep link into a rotating front page. Original arcade games will live
 * at /arcade once they exist; this list stays for titles worth visiting.
 */
export const PLAY_PICKS = [
  {
    name: "Smash Karts",
    url: "https://smashkarts.io/",
    tag: "Multiplayer",
    blurb: "Kart arena battles with friends, in a browser tab.",
    icon: "spark",
  },
  {
    name: "Wordle",
    url: "https://www.nytimes.com/games/wordle/index.html",
    tag: "Word",
    blurb: "The five-letter daily puzzle. One word, six guesses.",
    icon: "book",
  },
  {
    name: "2048",
    url: "https://play2048.co/",
    tag: "Puzzle",
    blurb: "Slide and merge the tiles. Deceptively hard to put down.",
    icon: "filter",
  },
  {
    name: "Lichess",
    url: "https://lichess.org/",
    tag: "Board",
    blurb: "Free, open-source chess against people or the computer.",
    icon: "clock",
  },
  {
    name: "Skribbl.io",
    url: "https://skribbl.io/",
    tag: "Party",
    blurb: "Draw and guess with a room full of friends.",
    icon: "eye",
  },
  {
    name: "Gartic Phone",
    url: "https://garticphone.com/",
    tag: "Party",
    blurb: "Telephone, but everyone is drawing. Chaos guaranteed.",
    icon: "user",
  },
  {
    name: "Slither.io",
    url: "https://slither.io/",
    tag: "Arcade",
    blurb: "Grow the longest snake in a shared arena.",
    icon: "trending",
  },
  {
    name: "Krunker",
    url: "https://krunker.io/",
    tag: "Shooter",
    blurb: "Fast, low-spec browser FPS with a huge map pool.",
    icon: "play",
  },
  {
    name: "Agar.io",
    url: "https://agar.io/",
    tag: "Arcade",
    blurb: "Eat smaller blobs, avoid bigger ones.",
    icon: "star",
  },
  {
    name: "Chess.com vs Computer",
    url: "https://www.chess.com/play/computer",
    tag: "Board",
    blurb: "Play the engine at any level, no account needed.",
    icon: "code",
  },
];

/**
 * "Play something" strip above the Games list.
 *
 * Small and unassuming on purpose: the news is still the main content, so this
 * sits between the header and the filters rather than taking over the page.
 */
export function PlayStrip({ accent = "lime" }) {
  const chips = {
    lime: "bg-lime-50 text-lime-700 dark:bg-lime-400/10 dark:text-lime-300",
    cyan: "bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300",
  };

  return (
    <section
      aria-labelledby="play-heading"
      className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-white/[0.03]"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="play-heading"
          className="flex items-center gap-2 font-display text-[15px] font-bold text-slate-900 dark:text-white"
        >
          <Icon name="play" className="h-4 w-4 text-lime-600 dark:text-lime-400" />
          Play something
        </h2>
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Opens the game&rsquo;s own site in a new tab. Nothing is loaded here.
        </p>
      </div>

      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {PLAY_PICKS.map((pick) => (
          <li key={pick.name}>
            <a
              href={pick.url}
              target="_blank"
              rel="noopener noreferrer"
              title={pick.blurb}
              className="group flex h-full flex-col justify-between gap-1.5 rounded-xl border border-slate-200 p-2.5 transition hover:-translate-y-0.5 hover:border-lime-400/60 hover:shadow-sm dark:border-white/10 dark:hover:border-lime-300/30"
            >
              <span className="flex items-start gap-1.5">
                <Icon
                  name={pick.icon}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-lime-600 dark:group-hover:text-lime-400"
                />
                <span className="text-[12.5px] font-semibold leading-snug text-slate-800 dark:text-slate-100">
                  {pick.name}
                </span>
              </span>
              <span className="flex items-center justify-between gap-1">
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    chips[accent] || chips.lime
                  }`}
                >
                  {pick.tag}
                </span>
                <Icon
                  name="external"
                  className="h-3 w-3 text-slate-300 transition group-hover:text-lime-600 dark:text-slate-600 dark:group-hover:text-lime-400"
                />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
