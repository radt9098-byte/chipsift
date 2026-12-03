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
 * Tailwind class sets per accent. Written out fully (never interpolated) so
 * Tailwind's scanner keeps them.
 */
export const ACCENTS = {
  cyan: {
    text: "text-cyan-600 dark:text-cyan-300",
    bg: "bg-cyan-50 dark:bg-cyan-400/10",
    ring: "ring-cyan-500/20 dark:ring-cyan-300/20",
    dot: "bg-cyan-500",
    gradient: "from-cyan-500/20 via-cyan-500/5 to-transparent",
    hover: "group-hover:text-cyan-600 dark:group-hover:text-cyan-300",
    chip: "bg-cyan-100 text-cyan-800 dark:bg-cyan-400/15 dark:text-cyan-200",
    border: "hover:border-cyan-400/50 dark:hover:border-cyan-300/30",
    solid: "bg-cyan-600 hover:bg-cyan-500 dark:bg-cyan-400 dark:hover:bg-cyan-300",
  },
  violet: {
    text: "text-violet-600 dark:text-violet-300",
    bg: "bg-violet-50 dark:bg-violet-400/10",
    ring: "ring-violet-500/20 dark:ring-violet-300/20",
    dot: "bg-violet-500",
    gradient: "from-violet-500/20 via-violet-500/5 to-transparent",
    hover: "group-hover:text-violet-600 dark:group-hover:text-violet-300",
    chip: "bg-violet-100 text-violet-800 dark:bg-violet-400/15 dark:text-violet-200",
    border: "hover:border-violet-400/50 dark:hover:border-violet-300/30",
    solid: "bg-violet-600 hover:bg-violet-500 dark:bg-violet-400 dark:hover:bg-violet-300",
  },
  lime: {
    text: "text-lime-600 dark:text-lime-300",
    bg: "bg-lime-50 dark:bg-lime-400/10",
    ring: "ring-lime-500/20 dark:ring-lime-300/20",
    dot: "bg-lime-500",
    gradient: "from-lime-500/20 via-lime-500/5 to-transparent",
    hover: "group-hover:text-lime-600 dark:group-hover:text-lime-300",
    chip: "bg-lime-100 text-lime-800 dark:bg-lime-400/15 dark:text-lime-200",
    border: "hover:border-lime-400/50 dark:hover:border-lime-300/30",
    solid: "bg-lime-600 hover:bg-lime-500 dark:bg-lime-400 dark:hover:bg-lime-300",
  },
  amber: {
    text: "text-amber-600 dark:text-amber-300",
    bg: "bg-amber-50 dark:bg-amber-400/10",
    ring: "ring-amber-500/20 dark:ring-amber-300/20",
    dot: "bg-amber-500",
    gradient: "from-amber-500/20 via-amber-500/5 to-transparent",
    hover: "group-hover:text-amber-600 dark:group-hover:text-amber-300",
    chip: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200",
    border: "hover:border-amber-400/50 dark:hover:border-amber-300/30",
    solid: "bg-amber-600 hover:bg-amber-500 dark:bg-amber-400 dark:hover:bg-amber-300",
  },
  emerald: {
    text: "text-emerald-600 dark:text-emerald-300",
    bg: "bg-emerald-50 dark:bg-emerald-400/10",
    ring: "ring-emerald-500/20 dark:ring-emerald-300/20",
    dot: "bg-emerald-500",
    gradient: "from-emerald-500/20 via-emerald-500/5 to-transparent",
    hover: "group-hover:text-emerald-600 dark:group-hover:text-emerald-300",
    chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
    border: "hover:border-emerald-400/50 dark:hover:border-emerald-300/30",
    solid: "bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-400 dark:hover:bg-emerald-300",
  },
  indigo: {
    text: "text-indigo-600 dark:text-indigo-300",
    bg: "bg-indigo-50 dark:bg-indigo-400/10",
    ring: "ring-indigo-500/20 dark:ring-indigo-300/20",
    dot: "bg-indigo-500",
    gradient: "from-indigo-500/20 via-indigo-500/5 to-transparent",
    hover: "group-hover:text-indigo-600 dark:group-hover:text-indigo-300",
    chip: "bg-indigo-100 text-indigo-800 dark:bg-indigo-400/15 dark:text-indigo-200",
    border: "hover:border-indigo-400/50 dark:hover:border-indigo-300/30",
    solid: "bg-indigo-600 hover:bg-indigo-500 dark:bg-indigo-400 dark:hover:bg-indigo-300",
  },
  sky: {
    text: "text-sky-600 dark:text-sky-300",
    bg: "bg-sky-50 dark:bg-sky-400/10",
    ring: "ring-sky-500/20 dark:ring-sky-300/20",
    dot: "bg-sky-500",
    gradient: "from-sky-500/20 via-sky-500/5 to-transparent",
    hover: "group-hover:text-sky-600 dark:group-hover:text-sky-300",
    chip: "bg-sky-100 text-sky-800 dark:bg-sky-400/15 dark:text-sky-200",
    border: "hover:border-sky-400/50 dark:hover:border-sky-300/30",
    solid: "bg-sky-600 hover:bg-sky-500 dark:bg-sky-400 dark:hover:bg-sky-300",
  },
  rose: {
    text: "text-rose-600 dark:text-rose-300",
    bg: "bg-rose-50 dark:bg-rose-400/10",
    ring: "ring-rose-500/20 dark:ring-rose-300/20",
    dot: "bg-rose-500",
    gradient: "from-rose-500/20 via-rose-500/5 to-transparent",
    hover: "group-hover:text-rose-600 dark:group-hover:text-rose-300",
    chip: "bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200",
    border: "hover:border-rose-400/50 dark:hover:border-rose-300/30",
    solid: "bg-rose-600 hover:bg-rose-500 dark:bg-rose-400 dark:hover:bg-rose-300",
  },
};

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
