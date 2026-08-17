# RSS Reader

Personal RSS reader: **RSSHub** (optional feed producer) + **Supabase** (storage,
auth, scheduled fetching) + **React** web app, in a pnpm monorepo ready for a
future Electron app.

```
┌─────────────┐     every 30 min (pg_cron)      ┌──────────────────┐
│   RSSHub    │◄────────────────────────────────│  refresh-feeds   │
│ (Docker,    │      or any external RSS/       │  Edge Function   │
│  port 1200) │      Atom feed on the web       │  (Deno)          │
└─────────────┘                                 └────────┬─────────┘
                                                         │ upsert articles
                                                ┌────────▼─────────┐
┌─────────────┐   supabase-js (auth + RLS)      │     Postgres      │
│  React web  │◄────────────────────────────────│  feeds/articles/  │
│  app (Vite) │                                 │  subscriptions/   │
└─────────────┘                                 │  article_states   │
                                                └───────────────────┘
```

Feeds are stored as **full URLs**, so any RSS 2.0 / RSS 1.0 / Atom feed works.
A URL starting with `/` (e.g. `/github/trending/daily`) is treated as an RSSHub
route and resolved against `RSSHUB_BASE_URL`. RSSHub is a convenience, not a
dependency.

## Layout

- `apps/web` — React + Vite + Tailwind + TanStack Query three-pane reader
- `apps/desktop` — placeholder for a future Electron app
- `packages/shared` — DB types, Supabase client factory, query helpers (no build
  step; consumed as TypeScript source)
- `supabase/migrations` — schema, RLS policies, pg_cron schedule
- `supabase/functions/refresh-feeds` — Deno Edge Function that fetches + parses feeds
- `scripts/` — apply migrations / deploy functions into a **self-hosted** Supabase
  Docker stack (no Supabase CLI needed)

## Prerequisites

- A running self-hosted Supabase Docker stack (this repo assumes container names
  `supabase-db` / `supabase-edge-functions`) — see
  [docs/supabase-setup.md](docs/supabase-setup.md) for starting it and wiring
  the connection env vars
- A running RSSHub (default `http://localhost:1200`) — optional
- Node 20+, pnpm

## Setup

1. `pnpm install`
2. Copy `.env.example` → `.env`; set `SUPABASE_PROJECT_DIR` to your Supabase
   docker project folder and generate a long random `CRON_SECRET`.
3. In the **Supabase stack's** `.env`, add the same values and recreate the
   functions container (already done on this machine):
   ```
   RSSHUB_BASE_URL=http://host.docker.internal:1200
   CRON_SECRET=<same value as repo .env>
   ```
   and in `docker-compose.yml` under the `functions:` service environment:
   ```yaml
   RSSHUB_BASE_URL: ${RSSHUB_BASE_URL:-http://host.docker.internal:1200}
   CRON_SECRET: ${CRON_SECRET:-}
   ```
   For password sign-up without an SMTP server also set
   `ENABLE_EMAIL_AUTOCONFIRM=true`, then `docker compose up -d functions auth`.
4. Copy `apps/web/.env.example` → `apps/web/.env.local`; fill in
   `VITE_SUPABASE_URL` (Kong URL, e.g. `http://localhost:8000`) and the stack's
   `ANON_KEY`.
5. `pnpm db:migrate` — creates tables/RLS and schedules the 30-minute cron job.
6. `pnpm functions:deploy` — copies `refresh-feeds` into the stack's
   `volumes/functions/` and restarts the edge runtime.
7. `pnpm dev` — open http://localhost:5173, sign up, click ＋ and add a feed
   (`/hackernews/best` or any `https://.../feed.xml`).

## How refresh works

- pg_cron POSTs to `http://kong:8000/functions/v1/refresh-feeds` every 30 min
  with the `x-cron-secret` header.
- The web app's ⟳ button invokes the same function with the user's JWT
  (any signed-in user may trigger a refresh).
- Articles upsert on `(feed_id, guid)` with `ignoreDuplicates`, so re-runs never
  duplicate or clobber read state. Fetch errors land in `feeds.last_error`
  (shown as a red `!` in the sidebar) and clear on the next success.

## Data model & security

- `feeds` and `articles` are global and shared between users (readable by any
  signed-in user; written only by the service-role Edge Function).
- `subscriptions` and `article_states` (read/star) are per-user with owner-only
  RLS policies. `get_unread_counts()` returns per-feed unread counts for the
  calling user.

## Unlocking gated RSSHub routes

Routes for big platforms (GitHub trending, YouTube, Bilibili, Weibo) need API
keys or cookies configured in RSSHub — see
[docs/rsshub-credentials.md](docs/rsshub-credentials.md) for step-by-step setup.

## Production notes (later)

The cron job runs inside your Docker stack, so it only fetches while this PC is
on — fine for local use. To go always-on:

- Move the Supabase project to a host/VPS, and either deploy RSSHub next to it
  or expose your local RSSHub through a Cloudflare Tunnel; point
  `RSSHUB_BASE_URL` at it.
- Plain external feeds (`https://...`) need no RSSHub at all.

## Electron (future)

`apps/desktop` is reserved. The plan: electron-vite, with the renderer reusing
`@rss/shared` and the components from `apps/web`.
