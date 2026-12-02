/**
 * Keyword auto-categorisation.
 *
 * Each rule has a category and weighted patterns. A title match counts more
 * than a summary match, so "TSMC starts 2nm production" lands in
 * Semiconductors even when the feed is a general tech feed.
 *
 * Order matters only as a tie-breaker: earlier categories win ties.
 */
export const CATEGORY_RULES = [
  {
    category: "semiconductors",
    patterns: [
      [/\btsmc\b/i, 6], [/\bsamsung\s+foundry\b/i, 6], [/\bintel\s+foundry\b/i, 5],
      [/\bfoundr(y|ies)\b/i, 4], [/\bfab(s|rication|ricator)?\b/i, 4],
      [/\b\d+(\.\d+)?\s?nm\b/i, 5], [/\bprocess\s+node\b/i, 5], [/\bwafer\b/i, 4],
      [/\blithography\b/i, 5], [/\beuv\b/i, 5], [/\bhigh-?na\b/i, 4],
      [/\bsemiconductor(s)?\b/i, 5], [/\bchiplet(s)?\b/i, 4], [/\bpackaging\b/i, 2],
      [/\btransistor(s)?\b/i, 3], [/\bgaa(fet)?\b/i, 4], [/\bbackside\s+power\b/i, 3],
      [/\btsv\b/i, 3], [/\bhbm\d?[a-z]?\b/i, 4], [/\bdram\b/i, 3], [/\bnand\b/i, 3],
      [/\bsram\b/i, 2], [/\bchip(s|set)?\b/i, 2], [/\bsoc\b/i, 2], [/\bic\s+design\b/i, 4],
      [/\brtl\b/i, 2], [/\bverilog\b/i, 3], [/\bvlsi\b/i, 4], [/\beuv\s+tool\b/i, 4],
      [/\bmicron\b/i, 2], [/\bsk\s+hynix\b/i, 3], [/\bglobalfoundries\b/i, 4],
      [/\barms?\s+architecture\b/i, 2], [/\brisc-v\b/i, 2], [/\binterposer\b/i, 3],
      [/\bcowos\b/i, 3], [/\bphotonic(s)?\s+chip\b/i, 3], [/\bprobe(r)?\s+card\b/i, 2],
    ],
  },
  {
    category: "devices",
    patterns: [
      [/\bsmartphone(s)?\b/i, 5], [/\bphone(s)?\b/i, 3], [/\biphone\b/i, 5],
      [/\bpixel\s?\d*\b/i, 3], [/\bgalaxy\s+[sz]\d+/i, 4], [/\bredmi\b/i, 3],
      [/\blaptop(s)?\b/i, 5], [/\bnotebook(s)?\b/i, 4], [/\bmacbook\b/i, 5],
      [/\bthinkpad\b/i, 4], [/\btablet(s)?\b/i, 3], [/\bipad\b/i, 4],
      [/\bheadphone(s)?\b/i, 3], [/\bearbud(s)?\b/i, 3], [/\bsmartwatch\b/i, 4],
      [/\bwearable(s)?\b/i, 3], [/\bmonitor(s)?\b/i, 2], [/\btelevision(s)?\b/i, 2],
      [/\bgraphics\s+card(s)?\b/i, 4], [/\bgpu(s)?\b/i, 2], [/\brtx\s?\d{4}\b/i, 3],
      [/\brx\s?\d{4}\b/i, 3], [/\bgeforce\b/i, 4], [/\bradeon\b/i, 4],
      [/\bcpu(s)?\b/i, 2], [/\bryzen\b/i, 3], [/\bcore\s+ultra\b/i, 3],
      [/\bsnapdragon\b/i, 4], [/\bdimensity\b/i, 3], [/\bexynos\b/i, 3],
      [/\blaunch(es|ed|ing)?\b/i, 2], [/\bunveil(s|ed)?\b/i, 2], [/\bhands[-\s]on\b/i, 3],
      [/\breview(ed|s)?\b/i, 1], [/\bkeyboard(s)?\b/i, 2], [/\bmouse\b/i, 1],
      [/\brouter(s)?\b/i, 2], [/\bdocking\s+station\b/i, 3], [/\bbattery\s+life\b/i, 3],
      [/\bgadget(s)?\b/i, 3], [/\bdrone(s)?\b/i, 2], [/\bmeta\s+quest\b/i, 3],
      [/\bvr\s+headset\b/i, 3], [/\bconsole(s)?\b/i, 2], [/\bsteam\s+deck\b/i, 3],
      [/\bswitch\s+2\b/i, 3], [/\bps5\b/i, 2], [/\bxbox\b/i, 2],
    ],
  },
  {
    category: "opensource",
    patterns: [
      [/\bopen[-\s]?source(d)?\b/i, 5], [/\bgithub\b/i, 4], [/\bgitlab\b/i, 3],
      [/\brepository\b/i, 2], [/\brepo(sitory)?\b/i, 1], [/\blicen[cs]e(s)?\b/i, 3],
      [/\bapache\s+2\.0\b/i, 3], [/\bmit\s+licen[cs]e\b/i, 3], [/\bgpl\b/i, 3],
      [/\bfork(ed|s)?\b/i, 1], [/\bmaintainer(s)?\b/i, 2], [/\bcontributors?\b/i, 2],
      [/\bfoundation\b/i, 1], [/\blinux\s+foundation\b/i, 3], [/\bopen\s+governance\b/i, 3],
      [/\bself[-\s]hosted\b/i, 3], [/\bopen[-\s]weight(s)?\b/i, 3],
    ],
  },
  {
    category: "dev",
    patterns: [
      [/\bframework(s)?\b/i, 4], [/\brelease(s|d)?\b/i, 2], [/\bversion\s+\d+/i, 2],
      [/\bsdk\b/i, 3], [/\bapi(s)?\b/i, 2], [/\blibrar(y|ies)\b/i, 3],
      [/\bcompiler\b/i, 3], [/\btypescript\b/i, 3], [/\bjavascript\b/i, 3],
      [/\brust\b/i, 3], [/\bgolang\b/i, 3], [/\bpython\b/i, 2], [/\bkotlin\b/i, 2],
      [/\bswift\b/i, 2], [/\bwasm\b/i, 3], [/\bwebassembly\b/i, 3], [/\bdocker\b/i, 2],
      [/\bkubernetes\b/i, 2], [/\bci\/cd\b/i, 3], [/\bdebug(ger|ging)?\b/i, 2],
      [/\brefactor(ing)?\b/i, 2], [/\bdeveloper(s)?\b/i, 2], [/\bdevtools\b/i, 3],
      [/\bide\b/i, 1], [/\bcode\s+editor\b/i, 3], [/\bnpm\b/i, 2], [/\bcargo\b/i, 2],
      [/\bkernel\s+7\.\d+/i, 2], [/\blinux\s+\d\.\d+/i, 2], [/\bdatabase(s)?\b/i, 2],
      [/\bsql\b/i, 2], [/\bpostgres\b/i, 2], [/\breact\b/i, 2], [/\bvue\b/i, 2],
      [/\bsvelte\b/i, 2], [/\bnext\.?js\b/i, 2], [/\bvite\b/i, 2], [/\btailwind\b/i, 2],
      [/\bnode(\.js)?\b/i, 2], [/\bbun\b/i, 1], [/\bdeno\b/i, 2],
    ],
  },
  {
    category: "news",
    patterns: [
      [/\bai\b/i, 2], [/\bartificial\s+intelligence\b/i, 3], [/\bllm(s)?\b/i, 3],
      [/\bchatgpt\b/i, 3], [/\bopenai\b/i, 3], [/\banthropic\b/i, 2], [/\bgemini\b/i, 2],
      [/\bmodel(s)?\b/i, 1], [/\bstartup(s)?\b/i, 2], [/\bfunding\b/i, 2],
      [/\bacquire(s|d)?\b/i, 2], [/\bacquisition\b/i, 3], [/\bipo\b/i, 3],
      [/\blawsuit\b/i, 2], [/\bregulat(or|ion|ors)\b/i, 3], [/\bantitrust\b/i, 3],
      [/\bprivacy\b/i, 2], [/\bhack(ed|er|ers)?\b/i, 2], [/\bbreach\b/i, 3],
      [/\bsecurity\b/i, 2], [/\bpolicy\b/i, 1], [/\bscience\b/i, 1], [/\bnasa\b/i, 2],
      [/\bspacex\b/i, 2], [/\brobot(s|ics)?\b/i, 2], [/\bquantum\b/i, 2],
    ],
  },
];

const TAG_PATTERNS = [
  ["ai", /\b(ai|artificial intelligence|llm|gpt|transformer|diffusion|neural)\b/i],
  ["ml", /\b(machine learning|deep learning|pytorch|tensorflow|training data)\b/i],
  ["chips", /\b(chip|soc|silicon|semiconductor|wafer|foundry)\b/i],
  ["mobile", /\b(phone|smartphone|android|ios|iphone|pixel|tablet)\b/i],
  ["laptops", /\b(laptop|notebook|macbook|ultrabook|thinkpad)\b/i],
  ["gpu", /\b(gpu|graphics card|geforce|radeon|nvidia|arc)\b/i],
  ["cpu", /\b(cpu|processor|ryzen|core ultra|epyc|xeon)\b/i],
  ["security", /\b(security|vulnerability|cve|exploit|ransomware|breach)\b/i],
  ["linux", /\b(linux|kernel|ubuntu|fedora|wayland)\b/i],
  ["web", /\b(web|browser|javascript|typescript|css|html|react|vue)\b/i],
  ["rust", /\brust\b/i],
  ["python", /\bpython\b/i],
  ["go", /\b(golang|go 1\.\d+)\b/i],
  ["release", /\b(release|released|version \d|announced|launch)\b/i],
  ["startup", /\b(startup|funding|series [abc]|valued|valuation)\b/i],
  ["research", /\b(paper|preprint|study|researchers|arxiv)\b/i],
  ["regulation", /\b(law|regulation|antitrust|court|eu|ftc)\b/i],
  ["gaming", /\b(game|gaming|console|playstation|xbox|nintendo)\b/i],
  ["datacenter", /\b(data ?center|datacentre|hyperscaler|cloud)\b/i],
  ["robotics", /\b(robot|robotics|humanoid)\b/i],
];

/**
 * Score text against a list of weighted patterns.
 * Returns { category, confidence, scores }.
 */
export function classify(title, summary = "", fallbackCategory = "news") {
  const weights = [1, 0.35, 0.15]; // title, first 200 chars of summary, rest
  const parts = [title || "", String(summary || "").slice(0, 200), String(summary || "").slice(200)];
  const scores = {};

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    for (const [pattern, weight] of rule.patterns) {
      for (let i = 0; i < parts.length; i += 1) {
        if (!parts[i]) continue;
        const matches = parts[i].match(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`));
        if (matches) score += weight * weights[i] * Math.min(matches.length, 2);
      }
    }
    scores[rule.category] = Math.round(score * 100) / 100;
  }

  // Feed-provided categories break ties when no signal is strong enough.
  const ordered = CATEGORY_RULES.map((rule) => rule.category);
  if (fallbackCategory && scores[fallbackCategory] !== undefined) {
    scores[fallbackCategory] = (scores[fallbackCategory] || 0) + 0.75;
  }

  let best = fallbackCategory || "news";
  let bestScore = -1;
  for (const category of ordered) {
    if (scores[category] > bestScore) {
      best = category;
      bestScore = scores[category];
    }
  }

  const total = Object.values(scores).reduce((sum, value) => sum + value, 0);
  const confidence = total > 0 ? Math.min(1, bestScore / total) : 0.2;
  const signal = Math.round(Math.max(0, bestScore - (fallbackCategory ? 0.75 : 0)) * 100) / 100;
  return { category: best, confidence: Math.round(confidence * 100) / 100, scores, signal };
}

/**
 * Decide the final section for a story, using stricter rules for aggregator
 * sources (Hacker News, Reddit, dev.to) whose topics are not curated.
 *
 * Returns { category, signal, keep }.
 *   - Editorial feeds keep their assigned category unless a strong keyword
 *     signal overrides it.
 *   - Aggregators must clear `minSignal`, otherwise they are either dropped
 *     as off-topic or placed in the general Tech News section.
 */
export function routeItem({ title, summary, fallbackCategory, sourceKind, minSignal = 1.2 }) {
  const result = classify(title, summary, fallbackCategory);
  const aggregator = sourceKind === "hackernews" || sourceKind === "reddit" || sourceKind === "devto";

  if (!aggregator) {
    // Editorial feeds are trusted, but a clear semiconductor/device signal
    // still wins over a generic "news" assignment.
    if (fallbackCategory === "news" && result.signal >= 1.6 && result.category !== "news") {
      return { ...result, keep: true };
    }
    return { ...result, keep: true };
  }

  if (result.signal >= minSignal) {
    return { ...result, keep: true };
  }
  // Weak signal: anything with a hint of technology stays in general news,
  // everything else is noise for a tech homepage.
  if (result.signal >= 0.45) {
    return { category: "news", confidence: 0.3, scores: result.scores, signal: result.signal, keep: true };
  }
  return { ...result, keep: false };
}

export { COURSE_TOPIC_RULES };

/** Extract topical tags from text. */
export function extractTags(title, summary = "", extra = []) {
  const text = `${title || ""} ${summary || ""}`;
  const tags = new Set(extra.filter(Boolean).map((tag) => String(tag).toLowerCase()));
  for (const [tag, pattern] of TAG_PATTERNS) {
    if (pattern.test(text)) tags.add(tag);
  }
  return [...tags].slice(0, 6);
}

/* ------------------------------- courses -------------------------------- */

const COURSE_TOPIC_RULES = [
  ["ai", /\b(ai|artificial intelligence|llm|generative|agent|prompt)\b/i],
  ["ml", /\b(machine learning|deep learning|neural|pytorch|tensorflow|scikit)\b/i],
  ["data", /\b(data science|analytics|pandas|sql|statistics|data engineering)\b/i],
  ["web", /\b(web|javascript|typescript|react|css|html|frontend|front-end|node)\b/i],
  ["python", /\bpython\b/i],
  ["electronics", /\b(electronics|circuit|pcb|arduino|raspberry|embedded|fpga|vlsi)\b/i],
  ["security", /\b(security|cyber|cryptography|penetration)\b/i],
  ["cloud", /\b(cloud|aws|azure|gcp|kubernetes|devops)\b/i],
  ["math", /\b(math|linear algebra|calculus|probability|optimization)\b/i],
  ["robotics", /\b(robot|robotics|autonomous)\b/i],
  ["nlp", /\b(nlp|natural language|language model|transformer)\b/i],
  ["computervision", /\b(computer vision|image recognition|opencv|vision)\b/i],
];

export function courseTopics(course) {
  const text = [course.title, course.summary, ...(course.topics || []), ...(course.tags || [])].join(" ");
  const topics = new Set((course.topics || []).map((t) => String(t).toLowerCase()));
  for (const [topic, pattern] of COURSE_TOPIC_RULES) {
    if (pattern.test(text)) topics.add(topic);
  }
  return [...topics].slice(0, 6);
}
