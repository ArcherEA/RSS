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
| Mailpit *(custom — not in the stock bundle; see below)* | `supabase-mail` | `http://localhost:8025` | catches auth emails (signup, password reset) locally |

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

> ⚠️ In a Compose stack, values in `.env` are only used for **interpolation** —
> a container sees a variable only if its service references it. The
> `refresh-feeds` Edge Function reads `CRON_SECRET` / `RSSHUB_BASE_URL` from its
> **own container env**, so you must also add them under the `functions` service
> in the stack's `docker-compose.yml` and recreate that container:
>
> ```yaml
> # docker-compose.yml — under the `functions:` service
>     environment:
>       RSSHUB_BASE_URL: ${RSSHUB_BASE_URL:-http://host.docker.internal:1200}
>       CRON_SECRET: ${CRON_SECRET:-}
> ```
>
> ```bash
> docker compose up -d functions
> ```
>
> Skip this and pg_cron's calls to `refresh-feeds` return **401** — the function
> never sees `CRON_SECRET`.

## Mailpit for local auth emails (custom addition)

The official bundle ships an SMTP **placeholder** pointing at a mail container
that never runs, so a fresh clone has **no working auth emails and no port
8025**. This project adds [Mailpit](https://github.com/axllent/mailpit) to
capture signup / password-reset emails locally. To reproduce it on a new
machine, add a `mail` service to the stack's `docker-compose.yml`:

```yaml
# docker-compose.yml
  mail:
    image: axllent/mailpit
    container_name: supabase-mail
    ports:
      - "8025:8025"   # web UI
```

Then point the stack's `.env` SMTP at it — Mailpit needs no auth, and GoTrue
refuses to send credentials over a plaintext connection, so leave user/pass
blank:

```
SMTP_HOST=supabase-mail
SMTP_PORT=1025
SMTP_USER=
SMTP_PASS=
SITE_URL=http://localhost:5173
ADDITIONAL_REDIRECT_URLS="http://localhost:5173/*"
```

```bash
docker compose up -d mail auth
```

Read the inbox at `http://localhost:8025` (or `GET /api/v1/messages`). If you
don't need local auth emails, you can skip Mailpit entirely.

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
