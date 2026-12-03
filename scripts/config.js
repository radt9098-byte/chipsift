/**
 * ChipSift data sources - edit this file to add or remove feeds.
 *
 * Everything below is free and keyless, except the optional GITHUB_TOKEN
 * environment variable, which the daily GitHub Actions workflow provides
 * automatically to raise GitHub API rate limits.
 */

export const USER_AGENT =
  "ChipSift/1.0 (+https://chipsift.pages.dev) daily tech news aggregator";

export const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** Items older than this are dropped (days). Courses use COURSE_MAX_AGE_DAYS. */
export const MAX_AGE_DAYS = 14;
export const COURSE_MAX_AGE_DAYS = 30;

/** Keep at most this many items per source, after sorting by date. */
export const MAX_ITEMS_PER_SOURCE = 40;

/**
 * RSS / Atom feeds.
 *
 * category  - fallback section: devices | semiconductors | news | dev | opensource
 * weight    - 0..1.5 editorial weight used for the hero pick and tie-breaks
 * tags      - extra tags applied to every item from this feed
 */
export const RSS_FEEDS = [
  // General tech news
  { id: "verge", name: "The Verge", url: "https://www.theverge.com/rss/index.xml", category: "news", weight: 1.15 },
  { id: "ars", name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", category: "news", weight: 1.12 },
  { id: "techcrunch", name: "TechCrunch", url: "https://techcrunch.com/feed/", category: "news", weight: 1.05 },
  { id: "wired", name: "Wired", url: "https://www.wired.com/feed/rss", category: "news", weight: 1.0 },
  { id: "ieee", name: "IEEE Spectrum", url: "https://spectrum.ieee.org/feeds/feed.rss", category: "news", weight: 1.02, tags: ["engineering"] },
  { id: "theregister", name: "The Register", url: "https://www.theregister.com/headlines.atom", category: "news", weight: 0.98 },
  { id: "cnx-software", name: "CNX Software", url: "https://www.cnx-software.com/feed/", category: "devices", weight: 0.86, tags: ["embedded"] },
  { id: "eejournal", name: "EE Journal", url: "https://www.eejournal.com/feed/", category: "semiconductors", weight: 0.92 },
  { id: "semidigest", name: "Semiconductor Digest", url: "https://www.semiconductor-digest.com/feed/", category: "semiconductors", weight: 0.95, maxItems: 25 },

  // Hardware and devices
  { id: "toms", name: "Tom's Hardware", url: "https://www.tomshardware.com/feeds/all", category: "devices", weight: 1.05 },
  { id: "techpowerup", name: "TechPowerUp", url: "https://www.techpowerup.com/rss/news", category: "devices", weight: 0.95 },
  { id: "gsmarena", name: "GSMArena", url: "https://www.gsmarena.com/rss-news-reviews.php3", category: "devices", weight: 1.0 },
  { id: "androidauthority", name: "Android Authority", url: "https://www.androidauthority.com/feed/", category: "devices", weight: 0.92 },
  { id: "9to5mac", name: "9to5Mac", url: "https://9to5mac.com/feed/", category: "devices", weight: 0.9 },
  { id: "hackaday", name: "Hackaday", url: "https://hackaday.com/feed/", category: "devices", weight: 0.88, tags: ["maker"] },
  { id: "servethehome", name: "ServeTheHome", url: "https://www.servethehome.com/feed/", category: "news", weight: 0.9, tags: ["enterprise"] },

  // Semiconductors
  { id: "semieng", name: "Semiconductor Engineering", url: "https://semiengineering.com/feed/", category: "semiconductors", weight: 1.1 },
  { id: "eetimes", name: "EE Times", url: "https://www.eetimes.com/feed/", category: "semiconductors", weight: 1.05 },

  // Developer and open source
  { id: "phoronix", name: "Phoronix", url: "https://www.phoronix.com/rss.php", category: "dev", weight: 1.0 },
  { id: "lwn", name: "LWN.net", url: "https://lwn.net/headlines/rss", category: "opensource", weight: 1.0 },
  { id: "github-blog", name: "GitHub Blog", url: "https://github.blog/feed/", category: "opensource", weight: 0.95 },
  { id: "infoq", name: "InfoQ", url: "https://feed.infoq.com/", category: "dev", weight: 0.98 },
  { id: "sdtimes", name: "SD Times", url: "https://sdtimes.com/feed/", category: "dev", weight: 0.94 },
  { id: "changelog", name: "The Changelog", url: "https://changelog.com/feed", category: "opensource", weight: 0.96, maxItems: 20 },

  // Games (game news, releases, studios; the playable arcade is separate)
  { id: "eurogamer", name: "Eurogamer", url: "https://www.eurogamer.net/feed", category: "games", weight: 1.02 },
  { id: "pcgamer", name: "PC Gamer", url: "https://www.pcgamer.com/rss/", category: "games", weight: 1.0 },
  { id: "rps", name: "Rock Paper Shotgun", url: "https://www.rockpapershotgun.com/feed", category: "games", weight: 0.95, maxItems: 30 },
  { id: "gamesindustry", name: "GamesIndustry.biz", url: "https://www.gamesindustry.biz/feed", category: "games", weight: 1.05 },
  { id: "gamedeveloper", name: "Game Developer", url: "https://www.gamedeveloper.com/rss.xml", category: "games", weight: 0.98, maxItems: 30 },
  { id: "vg247", name: "VG247", url: "https://www.vg247.com/feed", category: "games", weight: 0.92 },
  { id: "polygon", name: "Polygon", url: "https://www.polygon.com/rss/index.xml", category: "games", weight: 0.98, maxItems: 25, mixedTopics: true },
  { id: "nintendolife", name: "Nintendo Life", url: "https://www.nintendolife.com/feeds/latest", category: "games", weight: 0.9, maxItems: 25 },
  { id: "pushsquare", name: "Push Square", url: "https://www.pushsquare.com/feeds/latest", category: "games", weight: 0.9, maxItems: 25 },

  // Research papers (optional section, shown inside Tech News)
  { id: "arxiv-ai", name: "arXiv cs.AI", url: "https://rss.arxiv.org/rss/cs.AI", category: "news", weight: 0.8, tags: ["paper", "ai"], maxItems: 30 },
  { id: "arxiv-ar", name: "arXiv cs.AR", url: "https://rss.arxiv.org/rss/cs.AR", category: "semiconductors", weight: 0.78, tags: ["paper", "hardware"], maxItems: 20 },
];

/** Reddit communities. Tried via public RSS, then via the PullPush mirror. */
export const REDDIT_SUBS = [
  { subreddit: "technology", category: "news", weight: 0.85 },
  { subreddit: "hardware", category: "devices", weight: 0.85 },
  { subreddit: "opensource", category: "opensource", weight: 0.9 },
  { subreddit: "programming", category: "dev", weight: 0.9 },
];

/** Hacker News: how many ids to inspect from each list. */
export const HACKER_NEWS = {
  topStories: 90,
  newStories: 60,
  minScore: 40,
  concurrency: 8,
};

/** GitHub: 7-day window for brand new repos, plus recently active popular repos. */
export const GITHUB = {
  /** Repos created in the last N days are treated as "new this week". */
  newRepoDays: 7,
  minStarsNew: 8,
  minStarsActive: 800,
  perQuery: 25,
  /** Request spacing when no token is available (unauthenticated search allows 10/min). */
  delayMsWithoutToken: 6500,
  delayMsWithToken: 900,
  /** Second network window used for the "recently pushed" queries. */
  activeDays: 7,
};

/**
 * GitHub search queries. Broad queries first so every project type appears:
 * web, mobile, AI/ML, embedded, electronics, games, security, tooling.
 */
export const GITHUB_QUERIES = [
  { id: "new-all", q: "created:>={date} stars:>={stars}", sort: "stars", label: "New this week" },
  { id: "new-python", q: "created:>={date} language:Python stars:>={stars}", sort: "stars" },
  { id: "new-typescript", q: "created:>={date} language:TypeScript stars:>={stars}", sort: "stars" },
  { id: "new-rust", q: "created:>={date} language:Rust stars:>={stars}", sort: "stars" },
  { id: "new-cpp", q: "created:>={date} language:C++ stars:>={stars}", sort: "stars" },
  { id: "new-go", q: "created:>={date} language:Go stars:>={stars}", sort: "stars" },
  { id: "new-c", q: "created:>={date} language:C stars:>={stars}", sort: "stars" },
  { id: "new-ai", q: "created:>={date} topic:ai stars:>={stars}", sort: "stars" },
  { id: "new-embedded", q: "created:>={date} topic:embedded stars:>={stars}", sort: "stars" },
  { id: "new-electronics", q: "created:>={date} topic:electronics stars:>={stars}", sort: "stars" },
  { id: "new-gamedev", q: "created:>={date} topic:game-development stars:>={stars}", sort: "stars" },
  { id: "new-security", q: "created:>={date} topic:security stars:>={stars}", sort: "stars" },
  { id: "new-web", q: "created:>={date} topic:web stars:>={stars}", sort: "stars" },
  { id: "new-mobile", q: "created:>={date} topic:android stars:>={stars}", sort: "stars" },
  {
    id: "active-popular",
    q: "pushed:>={date} stars:>={activeStars}",
    sort: "stars",
    label: "Trending now",
  },
  {
    id: "active-updated",
    q: "pushed:>={date} stars:>={activeStars}",
    sort: "updated",
  },
];

/** dev.to articles (public API, no key). */
export const DEVTO = {
  top: 45,
  latest: 30,
  minReactions: 5,
};

/** Section definitions used by the site. */
export const CATEGORIES = [
  { id: "devices", label: "Hardware & Devices", blurb: "Phones, laptops, chips and gadgets" },
  { id: "semiconductors", label: "Semiconductors", blurb: "Fabs, process nodes and chip design" },
  { id: "news", label: "Tech News", blurb: "AI, software, science and industry" },
  { id: "games", label: "Games", blurb: "Game news, releases, studios and the business of play" },
  { id: "opensource", label: "Open Source", blurb: "New and fast-growing repositories" },
  { id: "videos", label: "Tech Videos", blurb: "New uploads from hand-picked tech channels" },
  { id: "dev", label: "Dev News", blurb: "Frameworks, languages and releases" },
  { id: "courses", label: "Free AI Courses", blurb: "Curated free learning resources" },
];
