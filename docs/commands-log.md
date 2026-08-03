# Command log — how this project was set up

Every shell command run while building the RSS reader, in order, with notes on
what it does and what it showed. Secrets are masked: `<ANON_KEY>` and
`<CRON_SECRET>` refer to the values in `G:\SUPABASE\supabase-project\.env` and
the repo `.env`.

> Commands were run in Git Bash on Windows, so paths look like
> `/d/Tutorial/...` (= `D:\Tutorial\...`) and `G:/SUPABASE/...`.

---

## Phase 1 — Verify the existing services

### 1. Check RSSHub is alive

```bash
curl -s -m 10 -o /dev/null -w "%{http_code}" http://localhost:1200/
curl -s -m 15 "http://localhost:1200/github/trending/daily?limit=2" | head -c 500
```

- `curl -s` silent, `-m 10` = 10-second timeout, `-o /dev/null -w "%{http_code}"`
  throws away the body and prints only the HTTP status code.
- First command answered `200` → RSSHub's homepage is up on port 1200.
- Second fetches an actual RSSHub route and prints the first 500 bytes, to see
  whether it returns feed XML.

### 2. Test a feed route + inventory the tooling

```bash
curl -s -m 30 "http://localhost:1200/hackernews/best" | head -c 400
supabase --version
pnpm --version
docker ps --format "{{.Names}} {{.Image}} {{.Ports}}" | head -30
```

- The curl proved the route returns real **RSS 2.0 XML** (`<rss version="2.0">`).
- `supabase --version` → *command not found* — the Supabase CLI is **not**
  installed, which is why the repo uses its own `scripts/` instead of `supabase db push`.
- `pnpm --version` → 10.33.0, good for the monorepo.
- `docker ps --format ...` lists running containers as `name image ports`.
  This was the key discovery: containers named `supabase-kong`, `supabase-db`,
  `supabase-edge-functions`... = the **self-hosted Supabase docker-compose stack**
  (not the CLI dev stack), plus `rsshub-rsshub-1` on port 1200.

### 3. Find where those stacks live on disk

```bash
docker inspect supabase-edge-functions --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}'
docker inspect rsshub-rsshub-1 --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}'
```

- Docker Compose stamps every container with a label recording the folder its
  `docker-compose.yml` was launched from; `docker inspect --format` reads it.
- Results: `G:\SUPABASE\supabase-project` and `G:\RSSHUB`.

### 4. Explore the Supabase project folder

```bash
ls "G:/SUPABASE/supabase-project"
ls "G:/SUPABASE/supabase-project/volumes"
ls "G:/SUPABASE/supabase-project/volumes/functions"
```

- Confirms the standard self-hosted layout. `volumes/functions/` contained
  `main` (the router) and `hello` — any folder dropped in here becomes an Edge
  Function at `http://localhost:8000/functions/v1/<folder-name>`. That's what
  `pnpm functions:deploy` exploits.

### 5. Check which secrets/settings exist (values masked)

```bash
ls -a "G:/SUPABASE/supabase-project" | grep -i env
grep -E "^(ANON_KEY|SERVICE_ROLE_KEY|POSTGRES_PASSWORD|JWT_SECRET|...)" .env | sed 's/\(=.\{8\}\).*/\1.../'
```

- `ls -a` shows dotfiles (plain `ls` hides `.env`).
- The `grep | sed` prints each key with only the first 8 characters of its
  value, enough to confirm the keys exist without dumping secrets to the screen.
- Notable finding: `FUNCTIONS_VERIFY_JWT=false` — the gateway doesn't verify
  JWTs for functions, so `refresh-feeds` does its own auth check in code.

### 6–7. Read the `functions:` service definition in docker-compose.yml

```bash
grep -A 30 "edge-functions\|functions:" "G:/SUPABASE/supabase-project/docker-compose.yml" | head -60
grep -B 5 -A 40 "container_name: supabase-edge-functions" "G:/SUPABASE/supabase-project/docker-compose.yml"
```

- `-A 30` / `-B 5` print lines after/before each match — a quick way to read
  one service block out of a large YAML file.
- Learned: the container mounts `./volumes/functions` at `/home/deno/functions`,
  and its `environment:` block defines exactly which env vars functions can see —
  which is why `RSSHUB_BASE_URL` / `CRON_SECRET` had to be added there (step 13).

---

## Phase 2 — Install & configure

### 8. Install all workspace dependencies

```bash
cd /d/Tutorial/rss-reader && pnpm install
```

- One install for the whole monorepo (`apps/web`, `packages/shared`), resolved
  through `pnpm-workspace.yaml`. ~170 packages in 33s.

### 9. Check auth/signup settings

```bash
grep -E "^(ENABLE_EMAIL_AUTOCONFIRM|ENABLE_EMAIL_SIGNUP|SMTP_HOST|DISABLE_SIGNUP|SUPABASE_PUBLIC_URL|API_EXTERNAL_URL|SITE_URL)" "G:/SUPABASE/supabase-project/.env"
```

- Found `ENABLE_EMAIL_AUTOCONFIRM=false` with `SMTP_HOST=supabase-mail` — a mail
  container that turned out not to be running. Sign-ups would wait forever for a
  confirmation email that can never be sent.

### 10. Locate the exact lines to change + confirm no mail container

```bash
grep -n "ENABLE_EMAIL_AUTOCONFIRM\|^CRON_SECRET\|^RSSHUB_BASE_URL" "G:/SUPABASE/supabase-project/.env"
grep -n "ANON_KEY=" "G:/SUPABASE/supabase-project/.env" | head -2
docker ps --format "{{.Names}}" | grep -i mail
```

- `grep -n` prints line numbers (used to target the edit precisely).
- The second grep read the full `ANON_KEY`, needed for `apps/web/.env.local`.
- The `docker ps | grep mail` came back empty → confirmed autoconfirm must be
  enabled for signup to work.

### 11. Generate a random secret

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

- `node -e` runs a one-line script; this prints 24 random bytes as 48 hex chars.
- This became `CRON_SECRET` — the shared password that lets the pg_cron job call
  the Edge Function without a user JWT.

### 12. Find the anchor line for the compose edit

```bash
grep -n "VERIFY_JWT: \"\${FUNCTIONS_VERIFY_JWT}\"" "G:/SUPABASE/supabase-project/docker-compose.yml"
```

- Just locating where to insert the two new env lines (the actual edit was made
  with a file editor, not shell): under `functions:` →
  `RSSHUB_BASE_URL: ${RSSHUB_BASE_URL:-http://host.docker.internal:1200}` and
  `CRON_SECRET: ${CRON_SECRET:-}`.

### 13. Flip autoconfirm on and append the new vars to the stack's .env

```bash
cd "G:/SUPABASE/supabase-project" \
  && sed -i 's/^ENABLE_EMAIL_AUTOCONFIRM=false$/ENABLE_EMAIL_AUTOCONFIRM=true/' .env \
  && printf '\n# rss-reader: refresh-feeds function config\nRSSHUB_BASE_URL=http://host.docker.internal:1200\nCRON_SECRET=<CRON_SECRET>\n' >> .env \
  && grep -n "ENABLE_EMAIL_AUTOCONFIRM\|RSSHUB_BASE_URL\|CRON_SECRET" .env
```

- `sed -i 's/old/new/'` edits the file in place — turns autoconfirm on so
  password sign-ups return a session immediately (no SMTP needed).
- `printf ... >> .env` appends the two new variables (`>>` = append, not overwrite).
- `host.docker.internal` is how a Docker container reaches a port published on
  the Windows host — the Edge Function container uses it to reach RSSHub on
  `localhost:1200`.
- The final `grep -n` re-reads the file to verify all three lines landed.

---

## Phase 3 — Database & Edge Function deployment

### 14. Apply the database migrations

```bash
node scripts/migrate.mjs        # exposed as: pnpm db:migrate
```

- The script pipes each `supabase/migrations/*.sql` file (sorted by name) into
  `docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1`.
  - `docker exec -i` runs psql *inside* the database container (the DB port
    isn't exposed directly, only through the pooler).
  - `ON_ERROR_STOP=1` makes psql abort on the first SQL error instead of
    ploughing on.
- It also substitutes `__CRON_SECRET__` in `0002_cron.sql` with the value from
  the repo `.env` before applying, so the secret never lives in the SQL file.
- Result: 4 tables + RLS policies + indexes + `get_unread_counts()` created, and
  a pg_cron job scheduled (`*/30 * * * *`).

### 15. Deploy the Edge Function and recreate containers

```bash
node scripts/deploy-functions.mjs     # exposed as: pnpm functions:deploy
cd "G:/SUPABASE/supabase-project" && docker compose up -d functions auth
```

- The script copies `supabase/functions/refresh-feeds/` into the stack's
  `volumes/functions/` and runs `docker restart supabase-edge-functions`.
- `docker compose up -d functions auth` recreates those two services so they
  pick up the changed `environment:`/`.env` (a plain `restart` does **not**
  re-read compose config; `up -d` does).

### 16. Verify the env vars actually landed inside the containers

```bash
docker exec supabase-edge-functions env | grep -E "RSSHUB|CRON"
docker exec supabase-auth env | grep -E "MAILER_AUTOCONFIRM|GOTRUE_MAILER_AUTOCONFIRM"
```

- `docker exec <container> env` prints the container's environment. Confirmed
  `RSSHUB_BASE_URL`, `CRON_SECRET`, and `GOTRUE_MAILER_AUTOCONFIRM=true`.
  Always verify this after step 15 — a container that wasn't recreated will
  silently keep its old env.

---

## Phase 4 — Testing the pipeline

### 17. Invoke the function with no feeds (smoke test)

```bash
curl -s -m 60 -X POST "http://localhost:8000/functions/v1/refresh-feeds" \
  -H "Content-Type: application/json" \
  -H "x-cron-secret: <CRON_SECRET>" -d '{}'
```

- Simulates exactly what pg_cron does every 30 minutes.
- Response `{"refreshed":0,"inserted":0,"errors":0}` proved: the function
  deploys, its Deno imports resolve, and the cron-secret auth path works.

### 18. Seed two test feeds and refresh

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "insert into public.feeds (url) values ('/hackernews/best'), ('https://hnrss.org/frontpage') on conflict (url) do nothing;"
curl ... refresh-feeds ... -d '{}'     # same as step 17
```

- Inserts one **RSSHub route** and one **plain external feed** directly via SQL
  (psql as `postgres` bypasses RLS — the app itself inserts through the API).
- `on conflict (url) do nothing` makes the insert idempotent.
- Refresh returned `{"refreshed":2,"inserted":50}` → both feed types parse.

### 19. Inspect results + prove idempotency

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select f.url, f.title, count(a.id) as articles, max(a.published_at) as newest
      from public.feeds f left join public.articles a on a.feed_id=f.id
      group by f.id order by f.url;"
curl ... refresh-feeds ... -d '{}'
```

- The SQL shows per-feed article counts and titles parsed from the XML.
- Running refresh again returned `"inserted":0` — the `(feed_id, guid)` upsert
  never duplicates articles.

### 20. Typecheck the whole workspace

```bash
cd /d/Tutorial/rss-reader && pnpm -r typecheck
```

- `-r` runs the `typecheck` script in every workspace package
  (`tsc --noEmit` in `packages/shared` and `apps/web`). Both passed.

### 21. Redeploy after the entity-decoding bug fix and re-ingest

```bash
node scripts/deploy-functions.mjs
docker exec -i supabase-db psql -U postgres -d postgres -c "truncate public.articles cascade;"
sleep 5
curl ... refresh-feeds ... -d '{}'
```

- UI testing revealed some feeds ship entity-escaped HTML (`&lt;a href=...&gt;`)
  that rendered as literal markup; the function gained a decode step.
- `truncate ... cascade` wipes all articles (and, via cascade, `article_states`)
  so everything is re-fetched with the fixed parser. **Destructive** — fine
  during setup, don't run it once you have real read/star history.
- `sleep 5` gives the restarted edge-runtime container a moment to come up.

### 22. Retry after a transient network error

```bash
curl ... refresh-feeds ... -d '{}'
```

- The run in step 21 had 1 error (`Connection refused` fetching hnrss.org right
  after the container restart). The retry returned
  `{"refreshed":2,"inserted":20,"errors":0}` and cleared `feeds.last_error` —
  which usefully proved the error-recording/recovery path works.

---

## Phase 5 — Security (RLS) verification

### 23. Prove users can't see each other's data

```bash
ANON="<ANON_KEY>"

# Create a second user through the public auth API; print its access token
TOKEN=$(curl -s -X POST "http://localhost:8000/auth/v1/signup" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"email":"second@example.com","password":"password456"}' \
  | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).access_token||'NO_TOKEN'))")

# Query private tables as that user
curl -s "http://localhost:8000/rest/v1/subscriptions?select=*"  -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"
curl -s "http://localhost:8000/rest/v1/article_states?select=*" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"

# Shared catalog should be visible
curl -s "http://localhost:8000/rest/v1/feeds?select=url" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN"

# No JWT at all
curl -s "http://localhost:8000/rest/v1/subscriptions?select=*" -H "apikey: $ANON"
```

- Every Supabase REST call needs the `apikey` header; the `Authorization:
  Bearer <jwt>` header is what RLS policies see as `auth.uid()`.
- The inline `node -e` snippet is just a JSON parser to pull `access_token` out
  of the signup response (signup returns a session immediately because of the
  autoconfirm change in step 13).
- Results: second user sees `[]` for subscriptions and article_states (user #1
  had 1 subscription and read/star rows), sees both rows of the shared `feeds`
  table, and anonymous requests get `[]` because all policies are
  `to authenticated`.

### 24. Confirm the cron job is registered

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select jobid, jobname, schedule, active from cron.job;"
```

- `cron.job` is pg_cron's own table of scheduled jobs. Output:
  `refresh-feeds | */30 * * * * | active=t` — articles will auto-refresh every
  30 minutes as long as the Supabase stack is running.

---

## The recurring commands you'll actually reuse

| Command | When |
|---|---|
| `pnpm dev` | Start the web app (http://localhost:5173) |
| `pnpm db:migrate` | After adding a file to `supabase/migrations/` |
| `pnpm functions:deploy` | After editing `supabase/functions/refresh-feeds/` |
| `pnpm -r typecheck` | Before committing |
| step 17's `curl` | Manually trigger a refresh / debug the function |
| step 24's `psql` | Check the cron job; `select * from cron.job_run_details order by start_time desc limit 5;` shows recent runs |

---

# Part 2 — Troubleshooting sessions

Commands from later debugging work, grouped by problem. These are the
*diagnostic patterns* worth reusing: check the client symptom → check the
server logs → check the database state → fix → verify.

## Session A — "Add feed does not work" (feeds silently failing)

### A1. Probe the failing route directly, bypassing the app

```bash
curl -s -m 40 -o /dev/null -w "HTTP %{http_code} in %{time_total}s\n" "http://localhost:1200/github/trending/daily"
```

- `-w` prints status code + timing after the request. Result: **404 in 0.006s**
  — instant failure, so the route itself doesn't exist (it needed a language
  segment: `/github/trending/daily/any`).
- Rule of thumb: always test the feed URL with curl *before* blaming the app.

### A2. Read RSSHub's own explanation

```bash
docker logs rsshub-rsshub-1 --tail 40 | grep -iv "healthcheck" | tail -25
```

- `docker logs <container>` shows a container's stdout; `grep -iv` filters out
  healthcheck noise. Revealed the real reasons: `NotFoundError` (bad route) and
  `ConfigNotFoundError: GitHub trending RSS is disabled due to the lack of
  relevant config` (needs `GITHUB_ACCESS_TOKEN`).

### A3. Check what the database recorded

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select url, left(last_error, 90) as error from public.feeds where last_error is not null;"
```

- Our Edge Function stores every fetch failure in `feeds.last_error` — this
  query is the fastest overview of which feeds are broken and why.
  (`left(col, 90)` truncates long messages for readable output.)

### A4. Clean up orphaned feed rows

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "delete from public.feeds where id not in (select feed_id from public.subscriptions);"
```

- Deletes feeds nobody subscribes to (failed add attempts). Articles cascade.
  Run occasionally; harmless because subscribed feeds are excluded by definition.

## Session B — Articles missing content (YouTube / FeedBurner)

### B1. Quantify the problem in SQL before touching code

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select f.url, count(a.id) n, count(a.content_html) with_content, max(length(a.content_html)) max_len
      from public.feeds f left join public.articles a on a.feed_id=f.id group by f.id;"
```

- `count(column)` skips NULLs, so `n` vs `with_content` shows how many articles
  lack content per feed; `max_len` exposed the truncation (154 chars = only the
  first CDATA block survived parsing).

### B2. Look at the raw feed XML

```bash
curl -s -m 20 "https://www.youtube.com/feeds/videos.xml?channel_id=UC..." | head -c 1600
curl -s -m 20 -o /dev/null -w "redirects to: %{redirect_url}\n" "https://www.ruanyifeng.com/blog/atom.xml"
curl -sL -m 30 "https://www.ruanyifeng.com/blog/atom.xml" | head -c 1500
```

- First 1–2 KB of XML is usually enough to see the structure. Found: YouTube
  keeps content in `<media:group>` (not `<content>`), and ruanyifeng 302-redirects
  to FeedBurner (`-L` follows redirects; without it you see the redirect page).

### B3. Temporary debug function to inspect parser output

A throwaway `debug-parse` Edge Function that fetched `?url=...` and returned
`JSON.stringify(parsed.entries[0])` — deployed with `node scripts/deploy-functions.mjs`,
queried with curl, then **deleted from both the repo and the volumes folder**.
Pattern to remember: when a library's output shape is unknown, print it, don't guess.

### B4. Force re-ingest after a parser fix

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "delete from public.articles where feed_id in (select id from public.feeds where url like '%youtube%');"
curl -s -X POST "http://localhost:8000/functions/v1/refresh-feeds" \
  -H "Content-Type: application/json" -H "x-cron-secret: <CRON_SECRET>" -d '{}'
```

- Needed because our upsert uses `ignoreDuplicates` (never overwrites existing
  articles, protecting read state) — so fixed parsing only applies to rows that
  are deleted and re-fetched.

## Session C — Verifying feed URLs in bulk

```bash
for url in "https://hnrss.org/frontpage" "https://xkcd.com/atom.xml" ...; do
  printf "%-50s " "$url"
  curl -sL -m 20 -A "rss-reader/0.1" -o /dev/null -w "HTTP %{http_code}\n" "$url"
done
```

- A shell loop turning a list of candidate feeds into a status table in seconds.
  `-A` sets a User-Agent (some sites reject requests without one). Used for the
  "popular feeds" and podcast lists — only 200s got recommended.

## Session D — "Data not refreshed after restarting containers"

### D1. Did the scheduler actually run?

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select jobid, status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;"
```

- pg_cron's execution history. Showed the last run was 5 days old → the PC was
  off; cron doesn't backfill missed runs, and after boot it waits for the next
  :00/:30 boundary.

### D2. When was each feed last fetched?

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select url, last_fetched_at, last_error from public.feeds order by last_fetched_at desc nulls last;"
```

### D3. Did pg_net actually make HTTP calls?

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select id, status_code, error_msg, created from net._http_response order by created desc limit 5;"
```

- `net._http_response` logs the async HTTP calls pg_cron makes. Empty = cron
  hasn't fired since restart (its rows also age out after a few hours).

### D4. Is new data actually arriving?

```bash
docker exec -i supabase-db psql -U postgres -d postgres \
  -c "select count(*) from public.articles where created_at > now() - interval '10 minutes';"
```

- Distinguishes "backend isn't fetching" from "frontend showing stale cache" —
  104 rows meant ingestion was fine.

## Session E — `WorkerRequestCancelled` on refresh

### E1. Ask the runtime why it killed the worker

```bash
docker logs supabase-edge-functions --tail 30 | grep -iv healthz
```

- Found the two smoking guns: `CPU time soft limit reached` and
  `memory limit reached for the worker`. The error the client sees
  ("cancelled by supervisor") never says *which* limit — the logs do.

### E2. Fix + verify with timing

Raised limits in `G:\SUPABASE\...\volumes\functions\main\index.ts`
(`memoryLimitMb: 1024`, `workerTimeoutMs: 5min`, `cpuTimeSoftLimitMs/HardLimitMs: 30s/60s`),
batched fetches in the function (6 at a time), then:

```bash
docker restart supabase-edge-functions
time curl -s -m 290 -X POST "http://localhost:8000/functions/v1/refresh-feeds" \
  -H "Content-Type: application/json" -H "x-cron-secret: <CRON_SECRET>" -d '{}'
```

- `time` proves the fix quantitatively: full refresh of 24 feeds in ~10s, no
  cancellation. **If the `main/index.ts` file is ever replaced by an update,
  those limits must be re-applied.**

## Session F — Mailpit for local auth emails (password reset)

### F1. Discover the SMTP config was pointing at nothing

```bash
grep -n "SMTP" "G:/SUPABASE/supabase-project/.env"
grep -B2 -A15 -i "mail" "G:/SUPABASE/supabase-project/dev/docker-compose.dev.yml"
```

- `.env` had placeholder values (`SMTP_HOST=supabase-mail`, fake user/pass) for
  a mail container that only exists in the repo's dev overlay — never running
  in this setup. (Note: self-hosted Studio has **no** SMTP settings UI; `.env` only.)

### F2. Add Mailpit + fix the config

Added a `mail` service (image `axllent/mailpit`, container name `supabase-mail`,
web UI on **http://localhost:8025**) to `docker-compose.yml`, then:

```bash
cd "G:/SUPABASE/supabase-project"
sed -i 's/^SMTP_PORT=2500$/SMTP_PORT=1025/; s|^SITE_URL=http://localhost:3000$|SITE_URL=http://localhost:5173|' .env
docker compose up -d mail auth
```

- `SITE_URL` matters: recovery links fall back to it when no redirect is given.

### F3. The "unencrypted connection" error

```bash
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X POST "http://localhost:8000/auth/v1/recover" \
  -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" -d '{"email":"test@example.com"}'
docker logs supabase-auth --tail 12 | grep -i error
```

- Recover returned 500; auth logs said `"error":"unencrypted connection"` —
  GoTrue refuses to send SMTP *credentials* over plaintext. Fix: blank them
  (Mailpit needs no auth):

```bash
sed -i 's/^SMTP_USER=fake_mail_user$/SMTP_USER=/; s/^SMTP_PASS=fake_mail_password$/SMTP_PASS=/' .env
docker compose up -d auth
```

### F4. Verify an email actually lands

```bash
curl -s "http://localhost:8025/api/v1/messages"       # Mailpit inbox as JSON
```

- After the fix: recover → HTTP 200, one message "Reset Your Password" in the
  inbox. Mailpit catches ALL auth emails locally; nothing reaches real inboxes.

## Session G — Password-reset redirect configuration

### G1. Allow-list the app's redirect target

```bash
cd "G:/SUPABASE/supabase-project"
sed -i 's|^ADDITIONAL_REDIRECT_URLS=$|ADDITIONAL_REDIRECT_URLS="http://localhost:5173/*"|' .env
docker compose up -d auth
```

- GoTrue silently ignores any `redirectTo` not on this list and falls back to
  `SITE_URL` — the classic "reset link goes to the main page" symptom.

### G2. Mint a recovery link with full control (what Studio can't do)

```bash
SRK=$(grep '^SERVICE_ROLE_KEY=' "G:/SUPABASE/supabase-project/.env" | cut -d= -f2)
curl -s -X POST "http://localhost:8000/auth/v1/admin/generate_link" \
  -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H "Content-Type: application/json" \
  -d '{"type":"recovery","email":"test@example.com","redirect_to":"http://localhost:5173/reset-password"}'
```

- Admin API (service-role key): returns the `action_link` directly — no email
  sent — with any `redirect_to` you want. Ideal for testing the flow; links are
  one-time use, and generating a new one invalidates the previous.

## Updated quick reference (diagnostics)

| Command | When |
|---|---|
| `docker logs <container> --tail 30` | First stop for ANY container misbehaving (rsshub, auth, edge-functions) |
| `psql ... "select url, last_error from feeds where last_error is not null"` | Which feeds are broken and why |
| `psql ... "select * from cron.job_run_details order by start_time desc limit 5"` | Did the scheduler run? |
| `psql ... "select count(*) from articles where created_at > now() - interval '10 minutes'"` | Is new data arriving? |
| `curl -s -o /dev/null -w "HTTP %{http_code}\n" <feed-url>` | Is a feed URL alive? |
| http://localhost:8025 | Read auth emails (Mailpit web UI) |
| `docker compose up -d <service>` | Apply `.env`/compose changes (a plain `restart` does NOT re-read config) |
