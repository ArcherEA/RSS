# Unlocking 🔑 RSSHub routes (GitHub, YouTube, Bilibili, Weibo)

Big platforms block anonymous scraping, so RSSHub can only serve their routes
if you give it credentials. Routes needing this are marked 🔑 in
<https://docs.rsshub.app>. Without credentials they return **503**
("...is disabled due to the lack of relevant config") or hang.

## How configuration works on this machine

Your RSSHub runs from `G:\RSSHUB\docker-compose.yml` and now loads credentials
from **`G:\RSSHUB\.env`** (already prepared with commented placeholders).

To add or change any credential:

1. Edit `G:\RSSHUB\.env` — uncomment a line and paste your value.
2. Apply it:
   ```powershell
   cd G:\RSSHUB
   docker compose up -d rsshub
   ```
   (recreates only the RSSHub container, ~10 seconds)
3. Verify with the curl command listed per platform below. If a route still
   fails, read the reason: `docker logs rsshub-rsshub-1 --tail 20`

> ⚠️ **Security**: cookies and tokens in `.env` grant access to your accounts.
> Never commit or share this file. Prefer tokens with minimal scope, and know
> that cookies (Bilibili/Weibo) expire and need re-pasting every few weeks/months.

---

## GitHub — `GITHUB_ACCESS_TOKEN`

**Unlocks:** `/github/trending/...`; also raises API rate limits for all other
GitHub routes (issues, pulls, contributions...).

1. Open <https://github.com/settings/tokens> → **Generate new token (classic)**.
2. Name it e.g. `rsshub`, expiration as you like, and **select no scopes at
   all** — public read access is enough for trending.
3. Copy the `ghp_...` value into `.env`:
   ```
   GITHUB_ACCESS_TOKEN=ghp_xxxxxxxxxxxxxxxxxxxx
   ```
4. Apply, then verify:
   ```powershell
   curl.exe -s -o NUL -w "%{http_code}" http://localhost:1200/github/trending/daily/any
   ```
   Expect `200`. Feed to add in the reader: `/github/trending/daily/any`
   (since = daily/weekly/monthly, language = `any` or e.g. `typescript`).

Tip: plain repo activity doesn't need RSSHub at all — GitHub has native feeds:
`https://github.com/<owner>/<repo>/releases.atom` and `.../commits/main.atom`.

---

## YouTube — `YOUTUBE_KEY`

**Unlocks:** `/youtube/user/@handle`, `/youtube/playlist/...`,
`/youtube/channel/...` etc.

1. Go to <https://console.cloud.google.com> → create a project (any name).
2. **APIs & Services → Library** → search **YouTube Data API v3** → Enable.
3. **APIs & Services → Credentials → Create credentials → API key.**
   (Optionally restrict the key to the YouTube Data API only.)
4. Paste into `.env`:
   ```
   YOUTUBE_KEY=AIzaSyxxxxxxxxxxxxxxxxxxxx
   ```
   Multiple keys are allowed, comma-separated, if you ever hit the free daily
   quota (10,000 units — plenty for personal use).
5. Apply, then verify:
   ```powershell
   curl.exe -s -o NUL -w "%{http_code}" "http://localhost:1200/youtube/user/@anthropic-ai"
   ```

Tip: for plain channel uploads you don't need this — YouTube has native RSS:
`https://www.youtube.com/feeds/videos.xml?channel_id=UC...`
(find the ID via page source → search `channelId`). The API-key routes are
mainly worth it for playlists and handle-based URLs.

---

## Bilibili — `BILIBILI_COOKIE_{your-uid}`

**Unlocks:** cookie-gated routes such as `/bilibili/user/coin/:uid`,
`/bilibili/user/dynamic/:uid`, followings, favorites...

1. Log in at <https://www.bilibili.com> in your browser.
2. Find **your own UID**: click your avatar → 个人中心; your space URL looks
   like `https://space.bilibili.com/12345678` — that number is your UID.
3. Get your cookie: press **F12** → **Console** tab → type
   `document.cookie` → Enter → copy the whole output string (it contains
   `SESSDATA=...; bili_jct=...` etc.).
4. Paste into `.env`, with **your UID in the variable name**:
   ```
   BILIBILI_COOKIE_12345678=buvid3=xxx; SESSDATA=xxx; bili_jct=xxx; ...
   ```
5. Apply, then verify (use any UID you want to follow in the path):
   ```powershell
   curl.exe -s -m 40 -o NUL -w "%{http_code}" http://localhost:1200/bilibili/user/video/2267573
   ```

Notes:
- The cookie is tied to your login session — it **expires** when you log out
  or after some weeks. If Bilibili feeds start failing again, re-do step 3–4.
- The routes we tried earlier (`/bilibili/user/coin/...`) hung precisely
  because of this missing cookie.

---

## Weibo — `WEIBO_COOKIES`

**Unlocks / stabilizes:** `/weibo/user/:uid`, `/weibo/search/hot`, keyword
searches. Some Weibo routes work anonymously but are throttled hard; a cookie
makes them reliable.

1. Log in at <https://weibo.com>.
2. **F12 → Network** tab → refresh the page → click the first `weibo.com`
   request → **Request Headers** → copy the entire value of the `cookie:`
   header (Console `document.cookie` misses the important HttpOnly `SUB`
   cookie, so use the Network tab here).
3. Paste into `.env`:
   ```
   WEIBO_COOKIES=SUB=xxx; SUBP=xxx; ...
   ```
4. Apply, then verify:
   ```powershell
   curl.exe -s -m 40 -o NUL -w "%{http_code}" http://localhost:1200/weibo/search/hot
   ```

Same expiry caveat as Bilibili.

---

## Quick reference

| Platform | `.env` variable | Where it comes from | Expires? |
|---|---|---|---|
| GitHub | `GITHUB_ACCESS_TOKEN` | github.com/settings/tokens (no scopes) | On the date you chose |
| YouTube | `YOUTUBE_KEY` | Google Cloud Console API key | No |
| Bilibili | `BILIBILI_COOKIE_<uid>` | Browser console `document.cookie` | Yes (weeks) |
| Weibo | `WEIBO_COOKIES` | Browser Network tab `cookie:` header | Yes (weeks) |

After any change: `cd G:\RSSHUB` → `docker compose up -d rsshub` → test the
route with curl → add the route in the reader.
