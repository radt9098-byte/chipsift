/** Section metadata shared by every view. */
export const SECTIONS = [
  {
    id: "devices",
    slug: "devices",
    label: "Hardware & Devices",
    short: "Devices",
    blurb: "Phones, laptops, chips and gadgets",
    accent: "cyan",
    kind: "story",
  },
  {
    id: "semiconductors",
    slug: "semiconductors",
    label: "Semiconductors",
    short: "Semis",
    blurb: "Fabs, process nodes and chip design",
    accent: "violet",
    kind: "story",
  },
  {
    id: "news",
    slug: "news",
    label: "Tech News",
    short: "News",
    blurb: "AI, software, science and industry",
    accent: "amber",
    kind: "story",
  },
  {
    id: "games",
    slug: "games",
    label: "Games",
    short: "Games",
    blurb: "Game news, releases, studios and the business of play",
    accent: "lime",
    kind: "story",
  },
  {
    id: "opensource",
    slug: "github",
    label: "Open Source & GitHub",
    short: "GitHub",
    blurb: "New and fast-growing repositories",
    accent: "emerald",
    kind: "repo",
  },
  {
    id: "videos",
    slug: "videos",
    label: "Tech Videos",
    short: "Videos",
    blurb: "New uploads from hand-picked tech channels",
    accent: "indigo",
    kind: "video",
  },
  {
    id: "dev",
    slug: "dev",
    label: "Dev News",
    short: "Dev",
    blurb: "Frameworks, languages and releases",
    accent: "sky",
    kind: "story",
  },
  {
    id: "courses",
    slug: "courses",
    label: "Free AI Courses",
    short: "Courses",
    blurb: "Curated free learning resources",
    accent: "rose",
    kind: "course",
  },
];

/** Homepage block order, exactly as specified. */
export const HOME_ORDER = [
  "news",
  "devices",
  "semiconductors",
  "games",
  "opensource",
  "videos",
  "dev",
  "courses",
];

export const SECTION_BY_ID = Object.fromEntries(SECTIONS.map((section) => [section.id, section]));
export const SECTION_BY_SLUG = Object.fromEntries(SECTIONS.map((section) => [section.slug, section]));

/** URL path for a section's own page. */
export function routeFor(sectionId) {
  const section = SECTION_BY_ID[sectionId];
  return `/${section ? section.slug : sectionId}`;
}

/**
 * Tailwind class sets per accent.
 *
 * The news site now speaks with one accent - the ChipSift ice cyan - so every
 * section shares the same set and the page reads as one publication instead of
 * eight colour-coded streams. The colour keys stay so existing call sites keep
 * working. Written out fully (never interpolated) so Tailwind's scanner keeps
 * them.
 */
const ICE = {
  text: "text-cyan-700 dark:text-cyan-300",
  bg: "bg-cyan-50 dark:bg-cyan-400/[0.07]",
  ring: "ring-cyan-600/20 dark:ring-cyan-300/20",
  dot: "bg-cyan-600 dark:bg-cyan-400",
  gradient: "from-slate-800 via-slate-900 to-slate-950",
  hover: "group-hover:text-cyan-700 dark:group-hover:text-cyan-300",
  chip: "bg-cyan-50 text-cyan-800 dark:bg-cyan-400/10 dark:text-cyan-200",
  border: "hover:border-cyan-600/40 dark:hover:border-cyan-300/30",
  solid: "bg-cyan-600 hover:bg-cyan-500 dark:bg-cyan-300 dark:hover:bg-cyan-200",
};

export const ACCENTS = Object.fromEntries(
  ["cyan", "violet", "lime", "amber", "emerald", "indigo", "sky", "rose"].map((key) => [key, ICE]),
);

export function accentFor(sectionId) {
  return ACCENTS[SECTION_BY_ID[sectionId]?.accent || "sky"];
}

export const COURSE_TOPIC_LABELS = {
  ai: "AI",
  ml: "Machine Learning",
  data: "Data",
  web: "Web",
  python: "Python",
  electronics: "Electronics",
  security: "Security",
  cloud: "Cloud",
  math: "Math",
  robotics: "Robotics",
  nlp: "NLP",
  computervision: "Computer Vision",
  cs: "Computer Science",
  agents: "Agents",
  llm: "LLMs",
  gpu: "GPU",
  embedded: "Embedded",
  devtools: "Dev Tools",
  frontend: "Frontend",
  javascript: "JavaScript",
  rust: "Rust",
  hardware: "Hardware",
  semiconductor: "Semiconductors",
  computing: "Computing",
  engineering: "Engineering",
  science: "Science",
};

export const LEVEL_ORDER = ["beginner", "intermediate", "advanced"];

/** Sort options offered on a section page, per content kind. */
export const SORT_OPTIONS = {
  story: [
    { value: "rank", label: "Most important" },
    { value: "newest", label: "Newest first" },
  ],
  repo: [
    { value: "rank", label: "Trending" },
    { value: "stars", label: "Most stars" },
    { value: "gained", label: "Most stars gained" },
    { value: "newest", label: "Recently active" },
  ],
  video: [
    { value: "rank", label: "Top picks" },
    { value: "newest", label: "Newest first" },
    { value: "views", label: "Most viewed" },
  ],
  course: [
    { value: "rank", label: "Featured first" },
    { value: "level", label: "By level" },
    { value: "title", label: "A to Z" },
  ],
};
