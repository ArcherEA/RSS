// Fetches subscribed feeds (RSS 2.0 / RSS 1.0 / Atom) and upserts articles.
// Feed URLs starting with "/" are treated as RSSHub routes and resolved
// against RSSHUB_BASE_URL, so both RSSHub and plain external feeds work.
//
// Callers: pg_cron (x-cron-secret header), the web app (user JWT), or curl
// with the service role key.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { parseFeed } from "https://deno.land/x/rss@1.1.2/mod.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const RSSHUB_BASE_URL = (
  Deno.env.get("RSSHUB_BASE_URL") ?? "http://host.docker.internal:1200"
).replace(/\/+$/, "");

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function isAuthorized(req: Request): Promise<boolean> {
  if (CRON_SECRET && req.headers.get("x-cron-secret") === CRON_SECRET) {
    return true;
  }
  const token = (req.headers.get("authorization") ?? "").replace(
    /^Bearer\s+/i,
    "",
  );
  if (!token) return false;
  if (token === SERVICE_ROLE_KEY) return true;
  // Any signed-in user may trigger a refresh.
  const client = createClient(SUPABASE_URL, ANON_KEY);
  const { data, error } = await client.auth.getUser(token);
  return !error && !!data?.user;
}

function resolveFeedUrl(url: string): string {
  return url.startsWith("/") ? `${RSSHUB_BASE_URL}${url}` : url;
}

function toIso(value: unknown): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value.toISOString();
  }
  return null;
}

const NAMED_ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  amp: "&",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code) => {
    if (code.startsWith("#x") || code.startsWith("#X")) {
      return String.fromCodePoint(parseInt(code.slice(2), 16));
    }
    if (code.startsWith("#")) {
      return String.fromCodePoint(parseInt(code.slice(1), 10));
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

// Some feeds ship entity-escaped HTML that the parser leaves undecoded
// ("&lt;a href=...&gt;"). If a value has entities but no real tags, decode it
// so it renders as HTML instead of literal markup.
function normalizeHtml(html: string | null | undefined): string | null {
  if (!html) return null;
  if (!html.includes("<") && /&(lt|gt|amp|quot|apos|#\w+);/i.test(html)) {
    return decodeEntities(html);
  }
  return html;
}

function stripHtml(html: string | null | undefined): string | null {
  const normalized = normalizeHtml(html);
  if (!normalized) return null;
  const text = decodeEntities(
    normalized.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  ).trim();
  return text ? text.slice(0, 500) : null;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Feeds like YouTube's carry no <content>/<summary>; the description and
// thumbnail live in the MediaRSS extension (<media:group>). Build simple
// HTML from those fields as a fallback.
function mediaContentHtml(entry: unknown): string | null {
  const e = entry as Record<string, any>;
  const group = e["media:group"] ?? e;
  const desc: string | undefined = group?.["media:description"]?.value;
  const thumbField = group?.["media:thumbnail"];
  const thumb: string | undefined = Array.isArray(thumbField)
    ? thumbField[0]?.url
    : thumbField?.url;
  if (!desc && !thumb) return null;
  const parts: string[] = [];
  if (thumb) parts.push(`<p><img src="${escapeHtml(thumb)}" alt=""></p>`);
  if (desc) parts.push(`<p>${escapeHtml(desc).replace(/\n/g, "<br>")}</p>`);
  return parts.join("\n");
}

interface FeedRow {
  id: string;
  url: string;
  title: string | null;
}

async function refreshFeed(
  admin: SupabaseClient,
  feed: FeedRow,
): Promise<{ inserted: number }> {
  const res = await fetch(resolveFeedUrl(feed.url), {
    headers: { "User-Agent": "rss-reader/0.1" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${feed.url}`);
  let xml = await res.text();
  // Some feeds (e.g. FeedBurner) split one description into many adjacent
  // CDATA sections; the parser keeps only the first, so merge them upfront.
  xml = xml.replace(/\]\]>\s*<!\[CDATA\[/g, "");
  const parsed = await parseFeed(xml);

  // Dedupe by guid within the batch so upsert can't hit the same key twice.
  const rows = new Map<string, Record<string, unknown>>();
  for (const entry of parsed.entries ?? []) {
    const link = entry.links?.find((l) => l?.href)?.href ?? null;
    const guid = entry.id ?? link ?? entry.title?.value;
    if (!guid) continue;
    const contentHtml =
      normalizeHtml(entry.content?.value ?? entry.description?.value) ??
      mediaContentHtml(entry);
    // RSS enclosures (podcast audio / video files) arrive as attachments;
    // prefer a playable media one.
    const attachments = (entry.attachments ?? []) as {
      url?: string;
      mimeType?: string;
    }[];
    const enclosure =
      attachments.find(
        (a) => a?.url && /^(audio|video)\//.test(a.mimeType ?? ""),
      ) ?? null;
    rows.set(guid, {
      feed_id: feed.id,
      guid,
      title: entry.title?.value ?? null,
      url: link,
      author: entry.author?.name ?? null,
      content_html: contentHtml,
      summary: stripHtml(entry.description?.value ?? contentHtml),
      published_at: toIso(entry.published) ?? toIso(entry.updated),
      enclosure_url: enclosure?.url ?? null,
      enclosure_type: enclosure?.mimeType ?? null,
    });
  }

  let inserted = 0;
  if (rows.size > 0) {
    // ignoreDuplicates keeps existing articles (and users' read state) stable.
    const { data, error } = await admin
      .from("articles")
      .upsert([...rows.values()], {
        onConflict: "feed_id,guid",
        ignoreDuplicates: true,
        count: "exact",
      })
      .select("id");
    if (error) throw error;
    inserted = data?.length ?? 0;
  }

  const { error: metaError } = await admin
    .from("feeds")
    .update({
      title: parsed.title?.value ?? feed.title,
      site_url: parsed.links?.[0] ?? null,
      description: parsed.description ?? null,
      last_fetched_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("id", feed.id);
  if (metaError) throw metaError;

  return { inserted };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (!(await isAuthorized(req))) {
    return json(401, { error: "unauthorized" });
  }

  let feedId: string | null = null;
  try {
    const body = await req.json();
    feedId = body?.feed_id ?? null;
  } catch {
    // empty body is fine
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  // Cron refreshes only feeds someone is subscribed to, so abandoned or
  // broken feed rows don't get re-fetched forever.
  const query = feedId
    ? admin.from("feeds").select("id, url, title").eq("id", feedId)
    : admin.from("feeds").select("id, url, title, subscriptions!inner(user_id)");
  const { data: feeds, error } = await query;
  if (error) return json(500, { error: error.message });

  // Fetch in small batches: keeps peak memory low (feed XMLs can be several
  // MB) so the worker stays under the edge runtime's limits.
  const CONCURRENCY = 6;
  const allFeeds = feeds ?? [];
  const results: PromiseSettledResult<{ inserted: number }>[] = [];
  for (let i = 0; i < allFeeds.length; i += CONCURRENCY) {
    const batch = allFeeds.slice(i, i + CONCURRENCY);
    results.push(
      ...(await Promise.allSettled(
        batch.map((feed) => refreshFeed(admin, feed as FeedRow)),
      )),
    );
  }

  let refreshed = 0;
  let inserted = 0;
  const errors: { url: string; error: string }[] = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const feed = (feeds ?? [])[i] as FeedRow;
    if (result.status === "fulfilled") {
      refreshed++;
      inserted += result.value.inserted;
    } else {
      const message = String(result.reason?.message ?? result.reason);
      errors.push({ url: feed.url, error: message });
      await admin
        .from("feeds")
        .update({ last_error: message })
        .eq("id", feed.id);
    }
  }

  return json(200, { refreshed, inserted, errors: errors.length, details: errors });
});
