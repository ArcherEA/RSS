# Supabase (self-hosted) — setup & connection

This repo does **not** vendor Supabase. Self-hosted Supabase is not a single
container — it's the official self-hosting distribution: a ~600-line Compose
file with **14 services** (db, auth, rest, realtime, storage, imgproxy, kong,
studio, meta, functions, mail, supavisor…), its own `volumes/` config, and a
`.env` full of generated secrets. Keeping that here would duplicate upstream
and risk committing secrets, so the stack lives outside the repo and this repo
only holds what runs *against* it: `supabase/migrations/*` and
`supabase/functions/*`.

> The stack was obtained from the official
> [`supabase/supabase/docker`](https://github.com/supabase/supabase/tree/master/docker)
> bundle. To recreate it on a new machine, clone that, not this repo.

## Where it lives

```
G:\SUPABASE\supabase-project\
  docker-compose.yml      # the 14-service stack
  .env                    # generated secrets — NEVER commit
  volumes/                # per-service config (kong.yml, functions/, db init…)
```

## Start / stop the stack

```bash
cd /g/SUPABASE/supabase-project
docker compose up -d      # start (first run pulls images, ~1–2 min)
docker compose ps         # check health
docker compose down       # stop (keeps data in the db volume)
```

## Services this project uses

| Service | Container | Reachable at | Purpose |
|---|---|---|---|
| API gateway (Kong) | `supabase-kong` | `http://localhost:8000` | the one URL the web app talks to (auth, REST, storage, functions) |
| Studio dashboard | `supabase-studio` | `http://localhost:8000` | DB/table/storage UI (login: `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` from the stack `.env`) |
| Postgres | `supabase-db` | `localhost:5432` | database; `pnpm db:migrate` runs `psql` inside this container |
| Pooler (Supavisor) | `supabase-pooler` | `localhost:6543` | pooled Postgres connections |
| Edge Functions | `supabase-edge-functions` | via Kong `/functions/v1/*` | runs `refresh-feeds` |
| Mailpit | `supabase-mail` | `http://localhost:8025` | catches auth emails (signup, password reset) locally |

## How this repo connects to it

Two `.env` files, both filled in **from the stack's `.env`** (copy values, never
commit real ones):

**`apps/web/.env.local`** (see `apps/web/.env.example`):
```
VITE_SUPABASE_URL=http://localhost:8000        # Kong
VITE_SUPABASE_ANON_KEY=<ANON_KEY from stack .env>
```

**`.env`** at repo root (see `.env.example`):
```
SUPABASE_DB_CONTAINER=supabase-db
SUPABASE_FUNCTIONS_CONTAINER=supabase-edge-functions
CRON_SECRET=<must match CRON_SECRET in the stack .env>
```

The stack's own `.env` must also define, for the RSS reader:
- `RSSHUB_BASE_URL` (defaults to `http://host.docker.internal:1200`) — how the
  Edge Function reaches your local RSSHub.
- `CRON_SECRET` — shared secret the `refresh-feeds` function checks; keep it
  identical to the repo-root `.env` value above.
- `SITE_URL` / `ADDITIONAL_REDIRECT_URLS` — set to the web app origin
  (`http://localhost:5173`, `http://localhost:5173/*`) so auth email links
  return to the app.

## Apply this repo's schema & functions

With the stack running:

```bash
pnpm db:migrate         # applies supabase/migrations/*.sql via docker exec psql
pnpm functions:deploy   # copies supabase/functions/* into the functions container
```

## Verify

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:8000/auth/v1/health   # 200
docker exec supabase-db psql -U postgres -d postgres -c "\dt public.*"           # tables incl. profiles
```
