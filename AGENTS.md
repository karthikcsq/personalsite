# AGENTS.md

Guidance for agents working in this repository.

## Overview

Karthik Thyagarajan's personal site: https://www.karthikthyagarajan.com, hosted on Vercel.

- `personalsite/`: the website (Next.js 16 App Router, React 19, TypeScript, CSS modules). Run npm commands here.
- `python-rag/`: the source documents the site reads (`rag-docs/`), plus the older Pinecone tooling.

The site is one long home page (the "Monolith" design) plus essay pages, note pages and a brief. There is no chatbot, gallery page or separate Work/Projects/About page any more; those URLs redirect into home-page sections (see `personalsite/next.config.ts`).

Next.js 16 differs from what you may remember. Read the matching guide in `personalsite/node_modules/next/dist/docs/` before touching framework APIs (see `personalsite/AGENTS.md`).

## Commands (from `personalsite/`)

- `npm run dev`: dev server. Over the tailnet: `DEV_ALLOWED_ORIGINS=<host> npx next dev -H 0.0.0.0 -p 3123`.
- `npm run build` / `npm start`: production build and serve.
- `npm run lint`: ESLint (flat config, `eslint-config-next`). Should be clean.
- `npm test`: Node tests in `tests/*.test.mjs`.
- `npx tsc --noEmit`: type check. Errors under `.next/types` are stale generated files; ignore them.

## Routes

- `/`: the home page. `src/app/page.tsx` reads the data and passes it to `src/app/_home/monolith/Monolith.tsx`. Its sections are, in order, an opening (a slim bar with the name and links, then the tagline with a small Sevilla player under it, then one of Karthik's photographs, a different one on each visit), Writing, interests, Work, Also and photographs. The opening is `monolith/Opening.tsx`.
- `/blog/[slug]`: essays from `personalsite/blog/posts/`.
- `/notes/[kind]/[slug]`: one page per corpus file, plus `/raw` for the Markdown. Project notes show the project's video at the top and its links (from `projects.json` / `involvement.yaml`).
- `/brief`: the founder brief.
- `/meet`: booking (Karthik's own scheduling, in place of Cal.com). `/meet/<slug>` books a link, `/meet/manage/<token>` lets the attendee reschedule or cancel, `/meet/admin` is the dashboard. These pages are `noindex` and deliberately left out of the sitemap and `llms.txt`.
- `/outside-intended-scope`: a game, one self-contained HTML file at `public/outside-intended-scope/index.html`. It is built in Karthik's workspace repository (`ideas/show-your-work`); replace the file, don't edit it. Its entry under Also is `src/data/game.ts`. Notes players write are kept in the `game_notes` table and shown to others: `src/lib/game/`, `src/app/api/game/notes/`. Hide one with `update game_notes set hidden = true where text = '...'`.
- `/feed.xml`, `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/llms-full.txt`.
- Redirects: `/work`, `/projects` and `/involvement` go to `/#work`; `/writing` and `/blog` to `/#writing`; `/notes` to `/#work`; `/gallery` to `/#photographs`; `/about` to `/`. Old `?item=kind:slug` links go to that item's note page. When you remove a route, add a redirect for it.
- `src/proxy.ts` serves the brief as Markdown to requests that explicitly prefer `text/markdown`.

## How the home page works

- **Code:** everything for the home page lives in `src/app/_home/`.
  - `monolith/`: layout and sections.
  - `exhibit/plates/`: the animated line drawing for each work item.
  - `sound/`: the waveform, the piano keys and the recording data.
  - `player/`: the site-wide player.
- **Work items:** each item's one-line description is in the `PLAN` table in `src/app/page.tsx`. Each item is a row: its title, line, "More →" (its note) and any extra link (`also`, e.g. the QKD paper) on one side, its animated drawing large on the other, alternating sides. A drawing only runs while it is near the screen.
- **Music player:** `player/Player.tsx` is mounted once in the root layout (via `components/ConditionalChrome.tsx`), so music keeps playing across pages. There is a single `<audio>` element; the home page's player under the tagline (`monolith/Overture.tsx`) and the docked waveform rail (`monolith/Rail.tsx`) both read from it. The rail appears on the left as soon as something plays. Pieces play in a fixed order (`ORDER` in `sound/recitalPeaks.ts`), each starting when the one before ends; there is no selector. Internal links must use `next/link` (the `Go` component does this), or the page reloads and the music stops.
- **Recordings:**
  - Data: listed with their waveform peaks in `sound/recitalPeaks.ts`.
  - Audio: the files live in S3 at `kt-personalsite.s3.us-east-2.amazonaws.com/media/recordings/`. The bucket allows public reads and CORS.
  - Override: `NEXT_PUBLIC_RECORDINGS_BASE` changes where they are loaded from.
  - Adding a recording: upload the `.m4a` file and add its entry, peaks and duration.
- **Page transitions:** React `ViewTransition` (`_home/PageTransition.tsx`; global CSS at the end of `globals.css`).
  - A work or essay title morphs into the page heading (`SharedTitle`).
  - The rail stays fixed.
  - CSS modules hash `view-transition-name`, so set it inline.
  - The morph only pairs with a prefetched page, so check it with a production build; `next dev` doesn't prefetch.
- **Back links:**
  - `components/BackLink.tsx` returns the visitor to the home-page section they came from, read from sessionStorage `mo-back`.
  - The `mo-return` key scrolls back to the work item they left.
- **Photos:** resized copies in `public/media/photos/`, listed in `monolith/trips.ts`. Each photo also has `-h360` and `-h720` copies served through `srcset`; AVIF copies of those and of the full size are served first. After adding photos, run `node scripts/photo-variants.mjs` from `personalsite/`. Photos are cached for a year (`headers()` in `next.config.ts`), so never replace a photo under the same file name; give it a new one. The opening's photographs are listed in `PHOTOS` in `monolith/openingPhotos.ts`; each visit shows one at random, never the last one again (localStorage `mo-photo`), at one height so verticals stand narrow. An inline script in `page.tsx` picks it and preloads it before the JavaScript loads; once it has loaded, the next visit's photo is chosen (localStorage `mo-photo-next`) and downloaded in the background. Other images are in `public/media/shared/`.

## Content and data

- **Essays:** `personalsite/blog/posts/*.md`. Frontmatter is `title` and `date`, plus an optional `kind` shown as a subtitle under the title (e.g. "A short story"). Essay pages show only that and the date (no reading time or summary); the contents list appears when an essay has four or more headings. Raw HTML is allowed.
- **Corpus notes:** `python-rag/rag-docs/corpus/<kind>_<slug>.md`. `src/utils/notesUtils.ts` is the registry.
  - Kinds: project, work, involvement, topic.
  - `public: false` hides a note from the site.
  - Authoring rules are in `corpus/README.md`.
- **Work history:** `python-rag/rag-docs/karthik_thyagarajan_truth.yaml`.
- **Projects:** `src/data/projects.json` (links, videos, images).
- **Involvement and topics:** YAML under `python-rag/rag-docs/`.
- **Item ids** (`kind:slug`) are used by URLs, redirects and the home page. Keep them stable.

## Writing and design rules (from Karthik)

- Prose visitors read must be Karthik's own words, verbatim. Don't write taglines, bios or summaries for him. New copy only with his approval, or when he asks you to draft options.
- Upright type by default. Italics only where Karthik asks for them in a post, marked with `<i>` (as in "Things That Still Bleed"); Markdown emphasis stays upright. Fonts: Literata (display) and IBM Plex Mono, from `_home/fonts.ts`.
- Minimal and premium, showing rather than telling.
- Section headings use the large, light "chapter" style. No small numbered labels such as "01".
- No scroll-jacking, pinned banners, snap scrolling, or fades over photo rows.
- Recordings show only the composer and the piece.
- When offering design options, show at most three and recommend one.

## Booking (`/meet`)

- **Code:** `src/lib/booking/`.
  - `engine.ts`: the pure logic (time zones, slots, caps, buffers, .ics). Tested in `tests/booking-engine.test.mjs`.
  - `service.ts`: booking, rescheduling, approval and the dashboard's validation.
  - `store.ts`: Postgres when `DATABASE_URL` is set; otherwise `personalsite/.data/meet.json`, which works only locally.
  - `google.ts`: Karthik's Google Calendar (busy times, events with Meet links).
  - `cache.ts`: busy-time cache and rate limits (Upstash when configured, else memory).
  - `mail.ts`: Gmail SMTP (or any SMTP), else Resend.
- **UI:** `src/app/meet/`; API under `src/app/api/meet/`.
- **Configuration lives in the database, not the repo.** Links, working hours, time away and settings are edited in `/meet/admin`. The first run seeds one link (`/meet/30min`) and one schedule.
- **Working hours by place:** a schedule with `dates` (e.g. "California") is in effect on those days; the undated one (e.g. "Purdue") on every other day. A link set to "Active hours" (`ACTIVE_HOURS`) follows whichever is in effect; a link set to one schedule is open only while it is. See `scheduleSegments` in `engine.ts`.
- **Google Calendar is the source of busy time and sends the emails.** Changing a booking invalidates the busy cache.
  - A confirmed booking is a Google event with the attendee and guests invited; its description carries the reschedule/cancel link.
  - A pending booking is a hold on Karthik's calendar with no attendees. Approving it adds them, which sends the invite.
  - "Ask for a new time" retitles the event, adds his message and the link, and marks it free; Google emails the update.
  - Site email (`mail.ts`) is optional. It fills gaps: before Google is connected, for pending requests and declines, and for notices to Karthik.
- **Overlay:** visitors can lay their own Google Calendar over the times. Their browser reads their free/busy directly; nothing reaches the server.

## Environment

- `next.config.ts` loads the repo-root `.env`. Variables set in Vercel take precedence. Never print or commit credentials.
- The rest of the site needs no secrets. Its optional variables are `NEXT_PUBLIC_RECORDINGS_BASE` and `DEV_ALLOWED_ORIGINS`.
- Booking (`/meet`) reads these. All are optional locally; set them in Vercel before using it in production.
  - `MEET_ADMIN_PASSWORD`: unlocks `/meet/admin`. `MEET_SECRET` optionally signs sessions instead.
  - `DATABASE_URL` (or `POSTGRES_URL`): any Postgres. Tables are created on first use (`SCHEMA_SQL` in `store.ts`).
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: an OAuth web client.
    - Redirect URI: `<site>/api/meet/admin/google/callback`. The site origin must be an authorised JavaScript origin, for the visitor overlay.
    - After setting them, click "Connect Google Calendar" in the dashboard; the refresh token is saved in the database. `GOOGLE_REFRESH_TOKEN` works instead.
  - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: a shared cache and rate limits across serverless instances.
  - Email, for manage links, approvals and "new time needed":
    - `SMTP_USER`, `SMTP_PASS`: Gmail by default, with a Google app password (needs 2-step verification). `SMTP_HOST` and `SMTP_PORT` point it at another server.
    - Or `RESEND_API_KEY` with `MEET_FROM_EMAIL`.
    - `MEET_FROM_EMAIL` sets the sender. With Gmail it must be the account itself or a verified "Send mail as" alias.
  - `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`: bot check on the booking form.
  - `MEET_BASE_URL`: the origin used in email links. Defaults to the request's.
- `python-rag/create-pinecone.py` is run by hand only (no CI). It uses `PINECONE_API_KEY`, `PINECONE_INDEX_NAME` and `OPENAI_API_KEY` (`uv sync`, then `uv run python create-pinecone.py`; `--reset` wipes the index after a confirmation prompt). The site no longer queries Pinecone.

## SEO

- `metadataBase` in `src/app/layout.tsx` is the production URL; relative canonicals resolve against it.
- Share cards: `opengraph-image.tsx` files, rendered through `src/lib/og/card.tsx`.
- JSON-LD:
  - Person and WebSite on the home page
  - BlogPosting on essays
  - Article on notes
- Keep these in step with the routes: `sitemap.ts`, `llms.txt`, `llms-full.txt`, and the inline index on the home page.
