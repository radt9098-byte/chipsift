# ChipSift

**Your daily bit of what's next in tech.**

A daily-updating tech news and discovery site. A homepage with a short, ranked preview of
every section, plus a full page per section with search, filters and sorting. Hardware,
semiconductors, general tech news, open-source repositories, tech videos, developer news
and free AI courses, all collected from free public sources by a scheduled Node script.

**Everything runs free:** no paid APIs, no database, no server, no API keys. A GitHub
Actions job collects the data once a day, writes plain JSON into `public/data/`, builds a
static site and publishes it to Cloudflare. The browser only ever downloads static files.

**Live site:** <https://chipsift.pages.dev>

---

## How the site is laid out

**Homepage (`/`)** — one lead story and four runner-ups, then a short preview of each
section: the five most important items only, each block ending with a **See all** button.

**One page per section**, each with the full list, search, filters, sorting and load-more:

| Page | Section | What it shows | Where it comes from |
| --- | --- | --- | --- |
| `/devices` | Hardware & Devices | Phones, laptops, chips, gadgets, maker projects | Editorial RSS feeds |
| `/semiconductors` | Semiconductors | Fabs, process nodes, packaging, chip design | Industry RSS + arXiv |
| `/news` | Tech News | AI, software, science, industry, funding | Major tech RSS + Hacker News |
| `/github` | Open Source & GitHub | New and fast-growing repositories with stars | GitHub Search API |
| `/videos` | Tech Videos | New uploads from 15 hand-picked channels | YouTube channel RSS |
| `/dev` | Dev News | Frameworks, languages, releases, Linux | Dev RSS + dev.to + Hacker News |
| `/courses` | Free AI Courses | Curated free courses, filterable by topic/level | `data/courses.json` (hand-curated) |

Every card links straight to the original publisher. ChipSift stores only a title, a short
summary, the link and a timestamp.

Other things it does:

- Ranks every item, so the homepage shows the best rather than the newest
- Shows "last updated" and how long the build took
- Tells you when a source failed (it never crashes the site)
- Marks course links that failed the daily reachability check
- Remembers bookmarks in your browser via `localStorage`
- Keeps clipped screenshots in the Saved panel's folder library, with a viewer, crop/rotate/ink editing and a ZIP backup
- Dark mode by default with a light-mode toggle
- Search overlay (`/` or `Ctrl`/`Cmd`+`K`) across every section
- Per-page filters: source, language (repos), channel (videos), level and provider (courses)
- Real GitHub star growth, measured from a committed history file
- Videos play in a privacy-friendly `youtube-nocookie.com` player

---

## Quick start (local)

```bash
npm install
npm run fetch     # collect data into public/data/ (~3 minutes)
npm run dev       # open the printed http://localhost:5173 address
```

`npm run fetch` needs internet access. The first GitHub run without a token is slow
because the anonymous search limit is 10 requests per minute.

Useful scripts:

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run fetch` | Collect today's data into `public/data/` |
| `npm run fetch:links` | Check every course URL and write `public/data/course-links.json` |
| `npm run update` | `fetch` + `fetch:links` (this is what the daily job runs) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build locally |

---

## How importance is decided

The homepage only shows a handful of items per section, so the collector scores every item
and sorts each section by that score. The "See all" pages use the same order by default.

| Section | Score |
| --- | --- |
| News, Devices, Semiconductors, Dev | how many different outlets covered the same story (each extra outlet +0.55, capped) + recency + Hacker News points if it is also on HN (log scaled, capped) + a small bonus for having an image and a real summary − a penalty for research preprints |
| Open Source | stars gained in the last 7 days + total stars (both log scaled) + recent activity + a boost for brand-new repositories |
| Tech Videos | recency (decaying, half-life ~12 days) + view count (log scaled), multiplied by the channel weight |
| Free AI Courses | `featured` flag in `data/courses.json` + level + working link |

The homepage preview additionally limits any one publisher to two of the five slots, so a
busy aggregator like Hacker News cannot fill the whole block. The section page keeps the
plain rank order, so "Most important" means exactly that there.

---

## Tech Videos: how channels are chosen

`config/youtube-channels.json` is the whole allowlist. There is no search, no
recommendations and no scraping of YouTube's front page: the collector reads each channel's
public RSS feed (`https://www.youtube.com/feeds/videos.xml?channel_id=…`), which needs no
API key.

Each entry looks like this:

```json
{
  "id": "mkbhd",
  "name": "Marques Brownlee",
  "channelId": "UCBJycsmduvYEL83R_U4JriQ",
  "handle": "@mkbhd",
  "weight": 1.1,
  "topics": ["devices"]
}
```

Filtered out automatically:

- YouTube Shorts (detected from the `/shorts/` link in the feed)
- Live streams and upcoming premieres
- Anything older than 30 days
- Giveaways, sponsor-only videos, reaction videos and off-topic titles

A channel whose feed fails is skipped for the day and listed as unavailable; it never breaks
the run. To add a channel you need its `channelId` (`UC…`), not its `@handle`. Open the
channel page, view source, and copy the `channel_id` from the `<link rel="canonical">` tag or
from the RSS URL after subscribing in any feed reader.

---

## Project layout

```text
chipsift/
├─ config/
│  └─ youtube-channels.json      ← EDIT THIS: the video channel allowlist
├─ data/
│  └─ courses.json               ← the only hand-maintained content list
├─ public/
│  └─ data/
│     ├─ home.json               ← generated daily: hero + top 5 per section
│     ├─ home-<section>.json     ← generated daily: top 5 for one section
│     ├─ <section>.json          ← generated daily: full list for one section page
│     ├─ feed.json               ← generated daily: everything (used by search)
│     ├─ github-history.json     ← generated daily, powers "+stars this week"
│     └─ course-links.json       ← generated daily, course link health
├─ scripts/
│  ├─ config.js                  ← EDIT THIS: feeds, subreddits, GitHub queries
│  ├─ fetch-data.js              ← main collector
│  ├─ check-course-links.js      ← course link checker
│  ├─ ext-tests/                 ← browser tests for the Clips extension
│  ├─ lib/
│  │  ├─ http.js                 ← fetch helpers, concurrency limiter
│  │  ├─ text.js                 ← HTML→text, URL cleanup, dates, hashing
│  │  ├─ classify.js             ← keyword categorisation and tagging
│  │  ├─ rank.js                 ← importance scoring for every section
│  │  └─ aggregate.js            ← dedupe, freshness, ranking, hero, home preview
│  └─ sources/
│     ├─ rss.js                  ← editorial feeds
│     ├─ hackernews.js           ← Hacker News Firebase API
│     ├─ github.js               ← GitHub search + star history
│     ├─ devto.js                ← dev.to public API
│     ├─ reddit.js               ← Reddit RSS, PullPush fallback
│     ├─ youtube.js              ← channel RSS, filtering and scoring
│     └─ courses.js              ← course loading and link checks
├─ extensions/
│  └─ chipsift-clip/             ← "ChipSift Clips": highlights, notes, drawing, screenshots
├─ src/                          ← React frontend
│  ├─ main.jsx                   ← BrowserRouter and the route table
│  ├─ App.jsx                    ← shared header, footer, panels, bookmark/theme state
│  ├─ pages/                     ← HomePage, SectionPage, LibraryPage, LoginPage, legal pages
│  ├─ components/                ← Header, Hero, SectionPreview, cards, panels
│  │  └─ library/                ← screenshot viewer/editor and the backup sheet
│  ├─ hooks/                     ← useData, useTheme, useBookmarks, useDriveSync
│  └─ lib/                       ← section metadata, filtering, formatting, extension bridge
│     ├─ siteLibrary.js          ← IndexedDB: screenshot folders, shots, import, restore
│     ├─ libraryBackup.js        ← one-file ZIP backup and merge-only restore
│     ├─ driveSync.js            ← browser-only Google Drive upload/download
│     └─ zip.js                  ← dependency-free ZIP writer/reader
└─ .github/workflows/
   └─ daily-update.yml           ← schedule + build + deploy
```

### Why the URLs are clean paths

Section pages use real addresses: `/videos`, `/github`, `/courses` and so on. That matters
for more than tidiness. A `#` inside a URL is only read by the browser, so a search engine
that crawls `/#/videos` sees the homepage and stops — every section would be invisible in
search results.

Real paths avoid that. The host serves `index.html` for any unknown path (a "single-page
fallback"), so typing `/semiconductors` directly, refreshing it, or sharing the link all
work without any server configuration. Each page also sets its own title, description and
canonical URL as it opens.

Old links in the `/#/videos` style still work: the app rewrites them to `/videos` on load.

---

## Adding or removing news sources

Open `scripts/config.js`. Every feed is one line:

```js
{ id: "verge", name: "The Verge", url: "https://www.theverge.com/rss/index.xml", category: "news", weight: 1.15 },
```

- `id` — unique short name, used in logs and the sources panel
- `url` — any RSS or Atom feed
- `category` — `devices`, `semiconductors`, `news`, `videos`, `opensource` or `dev` (a
  fallback; keyword scoring can still move a story to a better section)
- `weight` — 0 to 1.5. Higher weights win the hero slot and tie-breaks
- `tags` — optional extra tags, e.g. `tags: ["paper", "ai"]`
- `maxItems` — optional cap for very chatty feeds

Delete a line to remove a feed. A feed that is down is skipped for that day, so a typo
cannot break the site, but it will show up as "unavailable" in the footer sources panel.

Reddit communities are listed in `REDDIT_SUBS`, GitHub searches in `GITHUB_QUERIES`,
video channels in `config/youtube-channels.json`, and the Hacker News window in
`HACKER_NEWS`.

---

## Adding a course

Append an object to `data/courses.json`:

```json
{
  "id": "my-course-id",
  "title": "Course title",
  "provider": "Who made it",
  "url": "https://example.com/course",
  "summary": "One or two sentences about what you learn.",
  "topics": ["ai", "ml"],
  "level": "beginner",
  "durationHours": 10,
  "certificate": false,
  "free": true,
  "featured": false
}
```

`level` must be `beginner`, `intermediate` or `advanced`. Topics feed the filter chips;
unknown topic ids still work but show the raw name. Set `"featured": true` to push a course
towards the top of the section and onto the homepage; ten courses ship marked this way. The
daily link check will mark the course if the URL stops responding.

---

## How the daily job works

`.github/workflows/daily-update.yml` runs at 06:15 UTC and on every push to `main`:

1. `npm ci` installs dependencies
2. `npm run fetch` collects all sources (including every video channel) in parallel and
   writes the JSON files
3. `npm run fetch:links` checks course URLs (allowed to fail)
4. Commits `public/data/` if anything changed, using the built-in `GITHUB_TOKEN`. The token
   is only used to raise the GitHub search rate limit from 10 to 30 requests per minute; no
   secret has to be created by hand.
5. Builds the site and pushes `dist/` to Cloudflare Pages with `wrangler pages deploy`

The collector is defensive by design:

- Each source runs in its own try/catch, so one failure never stops the run
- If a run somehow collects zero items, the previous `feed.json` is kept untouched
- Items older than 14 days are dropped (videos get 30 days, courses are exempt)
- Duplicate stories from several feeds are merged, keeping the richest copy
- Hacker News points follow the story when its HN entry merges into a feed entry
- No section renders more than its cap, and research preprints are limited

### Why "+stars this week" starts empty

Star growth needs two measurements. On the first run ChipSift records today's star
count in `public/data/github-history.json` and shows "tracking since today". From the
second day onward it compares against the oldest point in the last 7 days and shows a
real number. Brand-new repositories instead show "new 3d ago".

---

## Deploying

The site is already live on Cloudflare, served from your own free subdomain. No card,
no purchased domain, no server.

```text
https://chipsift.pages.dev
```

`chipsift.pages.dev` was still unclaimed when the site was named, so the site sits on its
own exact name. It is a normal free Cloudflare Pages address: no card, no purchased domain,
and it can be renamed at any time from the dashboard.

The name was chosen deliberately. An earlier version was called CodePing, and searching for
that word returned a live commercial product (`codeping.com`), a popular GitHub tool, and
`codepen.io` on top of them. A brand-new site cannot outrank an established product that
already owns the word, so the site was renamed to something nothing else uses.

### Publishing an update

With your Cloudflare login present on this machine, one command republishes the site:

```bash
npm run deploy
```

That builds and uploads `dist/` to the `chipsift` Pages project. Nothing else needs
configuring: Cloudflare already knows to serve `dist/` at the domain root with a
single-page fallback, so `/videos` and the other paths keep working.

---

## The Clips extension

`extensions/chipsift-clip` is **ChipSift Clips**, an unpacked Manifest V3 extension that
marks up the web like a whiteboard: put a floating palette on any page and draw, write,
highlight and erase on it, then take a croppable screenshot. Everything survives the next
visit. Screenshots taken with it are copied into the site's own library inside the Saved panel, which is
how a clipped article still has its picture after the article - or the extension - is gone.

It is not in a store. To load it:

1. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge)
2. Turn on **Developer mode**
3. Choose **Load unpacked** and select `extensions/chipsift-clip`
4. Pin "ChipSift Clips" to the toolbar

The popup offers two things: **Screenshot** and **Mark up this page**. The first freezes the
tab, dims it and lets you drag a box - the crop behaves like Snipping Tool, with `Enter` to
save and `Esc` to cancel. The second puts a floating toolbar on the page: pen, pencil,
crayon, marker, highlighter, arrow, box, text and eraser. `Alt+H` opens that same toolbar
with the highlighter already picked.

How the toolbar behaves:

- Drag it anywhere, or set its edge in the popup's **Toolbar** panel. Parked on the left or
  right it stands upright, so the article keeps its width; top and bottom keep it flat.
- Tap a tool to pick it and pop it out of the row; tap the round colour chip for
  size, colour and opacity. Tapping the picked tool again opens the same panel,
  the way the iPad Markup bar does it, so the bar stays uncluttered either way.
- The selection marker slides from the old tool to the new one, and the options
  panel grows out of the edge the bar sits on. Selection is animated, not redrawn;
  `prefers-reduced-motion` removes the movement and keeps the states.
- Text boxes start with no background, so the page shows through. A background
  colour is an option, not the default.

How it holds together:

- Highlights are painted with the CSS Custom Highlight API, so no elements are added to
  the page and there is nothing to undo.
- A highlight is remembered by its text plus the ~32 characters either side, not by a
  character offset, so it lands in the right place after a reload, a late advert or a
  paragraph moving. If the text is gone the popup says so and **keeps the record**.
- Drawings live in one overlay element that is click-through unless a tool is picked, so
  old marks never block reading. Each is tied to the paragraph under it by path, rectangle
  and the start of its text, so it moves with that paragraph when the article shifts. A
  paragraph that disappears leaves its marks drawn and dimmed, reported as lost, not
  deleted.
- The screenshot is taken by the page, not the popup, *after* the toolbar has been hidden
  and a frame has painted. Otherwise the extension's own bar ends up frozen into every clip.
- Screenshots, highlights and drawings live in the browser profile (`chrome.storage.local`),
  never on a server. They are per-device, not per-account.
- The site reads the screenshot list through `externally_connectable`, which names only
  `chipsift.pages.dev`. The door is read-only, and other sites are refused.

The extension's id is pinned by the `key` in its `manifest.json`, so it is identical on
every machine; `src/lib/extensionBridge.js` hardcodes that id. Changing the key would break
the site's screenshot import.

## The screenshot library (in the Saved panel)

Open **Saved** and choose the **Screenshots** tab - the account menu's **Screenshot library**
opens the same panel. There is no separate page: folders, viewer, editor and settings all
live where the saved stories already are.

- **Folders.** A default **Screenshots** folder always exists and cannot be renamed or
  deleted. **New folder** asks for a name. Deleting a folder moves its screenshots into the
  default folder; it never deletes an image.
- **Viewer.** Click a screenshot for a full view with previous/next, the original page link,
  a download using the extension's filename, moving it between folders, and delete.
- **Edit.** Crop by dragging a rectangle, rotate in quarter turns, and draw on the picture
  with pen, highlighter, box and arrow - six colours, three widths, undo per mark. Save
  bakes the ink and the crop into one PNG and replaces the stored copy in place.
- **Toast.** Every save, move or delete gives a small three-second receipt with **Undo**
  where undo makes sense.
- **Backup.** The gear opens **Library settings**, which builds a `.zip` containing
  `library.json`, the raw PNGs and a `README.txt`, plus your saved stories. Restore accepts
  that archive - including one re-zipped by Windows or macOS - and **merges**: an item
  already in the library is kept, so an edited image is never overwritten by an older copy.

Storage is `IndexedDB` (database `chipsift-library`), not `localStorage`, because a library
of images runs into tens of megabytes and would blow the 5MB limit. Shots are copied from
the extension whenever the panel opens, keyed by the extension's ids, so a reclip is not
duplicated and the extension's own copy is never modified. Folders come across too, so a
shot clipped into "Work" lands in "Work" here.

Screenshots are **not** synced to the site database. Saved *stories* are - that is a small
JSON payload - but a D1 database has no object storage and a row limit far below a
screenshot, so image bytes stay on the device and travel in the `.zip`.

### Google Drive sync (optional)

With Drive connected, that same archive is uploaded from the browser straight to the
visitor's own Drive - in a folder called **ChipSift backups**, as a single file named
`chipsift-library.zip` that is overwritten in place, so Drive never fills with copies. A new
device offers the waiting backup instead of starting empty.

It is built on Google's browser token flow, so the site never holds a refresh token and cannot
read anything else in the Drive. The scope is `drive.file`, which is Google's non-sensitive
per-file scope: the app sees only files it created.

Three things must be true in the Google Cloud project before the Connect button appears:

1. **Google Drive API** is enabled.
2. The OAuth consent screen lists `https://www.googleapis.com/auth/drive.file`.
3. The OAuth client (the one `GOOGLE_CLIENT_ID` points at) has
   `https://chipsift.pages.dev` under **Authorised JavaScript origins** - and
   `http://localhost:5178` too, if you want it locally.

While the project is in **Testing**, only the accounts listed as test users can connect; that
is enough for one person, and publishing to everyone needs only basic (non-sensitive) app
verification. `GET /api/auth/google/config` reports whether the first of those is set up, and
the settings sheet explains the rest rather than showing a button that cannot work.

Tests run against a real headless browser with the extension loaded:

```bash
npm run test:ext              # every suite, ~6 minutes
npm run test:ext -- bridge    # only the suites whose name matches
```

They need Chrome or Edge installed, and the `bridge` and `saved-panel` suites need the
deployed site because they use the real origin. `marks` drives the drawing layer with real
mouse input, so it covers strokes, text boxes, the eraser, undo, reload, drift and a
hostile stylesheet; `snip` checks the frozen image pixel by pixel, including that the
toolbar is *not* in it. What no headless run can settle is whether drawing *feels* right,
which needs a look in a normal window. One feature is deliberately absent: full-page
capture, because it would need the `debugger` permission.

---

## Getting found by Google

The site ships with `robots.txt` and `sitemap.xml`, so search engines are allowed in and
have a map to follow. Being allowed is not the same as being listed: a brand-new address
has no reputation, and Google decides for itself when to crawl and index it. That takes
days to a few weeks, and nothing can force it.

To speed it up:

1. Open <https://search.google.com/search-console>
2. Add a property, choose **URL prefix**, and enter `https://chipsift.pages.dev`
3. Verify it — the HTML tag method works without changing any Cloudflare settings
4. Under **Sitemaps**, submit `sitemap.xml`

Until it is indexed, searching Google for ChipSift will not find the site. The address
always works when typed or shared directly. A custom domain also helps here, because
search engines treat a long `*.pages.dev` address as lower quality than a real name.

### Making the daily job publish by itself

The workflow includes a publish step, but it only runs when two repository secrets
exist. Add them once:

1. In Cloudflare, open **My Profile → API Tokens → Create Token**
2. Use the **Edit Cloudflare Workers** template, then **Create Token** and copy it
3. In the GitHub repository, open **Settings → Secrets and variables → Actions**
4. Add `CLOUDFLARE_API_TOKEN` with that token
5. Add `CLOUDFLARE_ACCOUNT_ID` with your account ID (it is shown on the Cloudflare
   dashboard's overview page, and in the output of `npx wrangler whoami`)

After that the 06:15 UTC run collects the data, commits it, builds and publishes —
fully unattended. Without the secrets the workflow still refreshes the data and commits
it, and simply skips the publish step.

### Using GitHub Pages instead

The same repository works on Pages if you prefer, but the two cannot share one build:
Cloudflare serves from the domain root, GitHub Pages from `/<repo>/`. To switch back,
restore `BASE_PATH` from the repository name in the workflow's build step and re-add
the `pages` permissions plus the deploy job.

---

## Customising the look

- `tailwind.config.js` — accent colour ramp, fonts, animations
- `src/components/Logo.jsx` — the ChipSift wordmark and the die mark
- `src/lib/sections.js` — section names, routes, blurbs and per-section accent colours
- `src/pages/` — the homepage and the section page
- `src/components/` — header, hero, cards, panels
- `index.html` — page title, description, fonts

A production build is about 340 kB of JavaScript (102 kB gzipped) and 57 kB of CSS.

---

## Troubleshooting

**The site loads but every section is empty.**
`public/data/home.json` is missing or empty. Run `npm run fetch` locally, or check the
workflow log for the "Collect today's stories" step.

**A section page says "This section did not load".**
That section's own file is missing, e.g. `public/data/videos.json`. It is written by the
same run that writes `home.json`, so re-run the fetch.

**The page is blank or shows an old version after deploying.**
Run `npm run deploy` again — the build has to finish before wrangler uploads `dist/`. If
the live site looks stale, remember `index.html` is always revalidated but `/data/*.json`
is cached for five minutes.

**A deploy says the project does not exist.**
The Pages project is named `chipsift`. Deploy with `npm run deploy`, which supplies
the right name, rather than a bare `wrangler` command.

**Some sources say "unavailable".**
Expected occasionally. Reddit in particular blocks anonymous requests from data-centre
IPs, so the collector falls back to the PullPush mirror. A single video channel can also
fail on its own. A source being down for a day does not break anything.

**GitHub returns 403.**
The anonymous search limit is 10 requests per minute. In Actions a token is supplied
automatically. Running locally, either wait or set `GITHUB_TOKEN` in your environment.

**A video is missing from `/videos`.**
Check the filters first: Shorts, live streams, anything older than 30 days and
giveaway/reaction titles are removed on purpose. Then confirm the channel is in
`config/youtube-channels.json` and its feed still loads.

**A course link is marked "link may be down".**
The daily checker could not reach it. Some sites block automated requests, so confirm in
a browser before removing the course.

---

## Licence and credits

The code is yours to use and modify. Headlines, summaries, images and videos belong to the
publishers and creators and are shown only as links back to their original pages. Course
links point to the official providers.

