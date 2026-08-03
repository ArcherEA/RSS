import type { Client } from "./client";
import type {
  ArticleWithState,
  Feed,
  SubscriptionWithFeed,
  UnreadCount,
} from "./types";

const ARTICLE_PAGE_SIZE = 50;

export async function listSubscriptions(
  sb: Client,
): Promise<SubscriptionWithFeed[]> {
  const { data, error } = await sb
    .from("subscriptions")
    .select("*, feed:feeds(*)")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data as SubscriptionWithFeed[];
}

export interface ListArticlesFilter {
  /** Restrict to one feed; omit for all subscribed feeds. */
  feedId?: string;
  /** Feed ids the user is subscribed to (used when feedId is absent). */
  subscribedFeedIds: string[];
  unreadOnly?: boolean;
  starredOnly?: boolean;
  page?: number;
}

export async function listArticles(
  sb: Client,
  filter: ListArticlesFilter,
): Promise<ArticleWithState[]> {
  const feedIds = filter.feedId ? [filter.feedId] : filter.subscribedFeedIds;
  if (feedIds.length === 0) return [];

  const page = filter.page ?? 0;
  const { data, error } = await sb
    .from("articles")
    .select("*, state:article_states(is_read, is_starred)")
    .in("feed_id", feedIds)
    .order("published_at", { ascending: false, nullsFirst: false })
    .range(page * ARTICLE_PAGE_SIZE, (page + 1) * ARTICLE_PAGE_SIZE - 1);
  if (error) throw error;

  // PostgREST returns the embedded to-many relation as an array; RLS limits it
  // to the current user's row, so it has 0 or 1 element.
  const rows = (data ?? []).map((row) => {
    const { state, ...article } = row as ArticleWithState & {
      state: { is_read: boolean; is_starred: boolean }[];
    };
    return { ...article, state: state[0] ?? null };
  });

  let result = rows;
  if (filter.unreadOnly) result = result.filter((a) => !a.state?.is_read);
  if (filter.starredOnly) result = result.filter((a) => a.state?.is_starred);
  return result;
}

export async function getUnreadCounts(sb: Client): Promise<UnreadCount[]> {
  const { data, error } = await sb.rpc("get_unread_counts");
  if (error) throw error;
  return data as UnreadCount[];
}

export async function setArticleState(
  sb: Client,
  userId: string,
  articleId: string,
  patch: { is_read?: boolean; is_starred?: boolean },
): Promise<void> {
  const { error } = await sb.from("article_states").upsert(
    {
      user_id: userId,
      article_id: articleId,
      updated_at: new Date().toISOString(),
      ...patch,
    },
    { onConflict: "user_id,article_id" },
  );
  if (error) throw error;
}

export async function markAllRead(
  sb: Client,
  userId: string,
  articleIds: string[],
): Promise<void> {
  if (articleIds.length === 0) return;
  const now = new Date().toISOString();
  const { error } = await sb.from("article_states").upsert(
    articleIds.map((article_id) => ({
      user_id: userId,
      article_id,
      is_read: true,
      updated_at: now,
    })),
    { onConflict: "user_id,article_id" },
  );
  if (error) throw error;
}

/**
 * Subscribe the current user to a feed URL. Accepts a full RSS/Atom URL or a
 * bare RSSHub route like "/github/trending/daily" (resolved against
 * RSSHUB_BASE_URL by the refresh-feeds function).
 */
export async function addFeed(
  sb: Client,
  userId: string,
  rawUrl: string,
  folder?: string,
): Promise<Feed> {
  const url = rawUrl.trim();
  if (!/^(https?:\/\/|\/)/.test(url)) {
    throw new Error(
      "Enter a full feed URL (https://...) or an RSSHub route starting with /",
    );
  }

  // Reuse the feed row if any user already added this URL.
  const { data: existing, error: selectError } = await sb
    .from("feeds")
    .select("*")
    .eq("url", url)
    .maybeSingle();
  if (selectError) throw selectError;

  let feed = existing as Feed | null;
  if (!feed) {
    const { data: inserted, error: insertError } = await sb
      .from("feeds")
      .insert({ url })
      .select()
      .single();
    if (insertError) throw insertError;
    feed = inserted as Feed;
  }

  const { error: subError } = await sb.from("subscriptions").upsert(
    { user_id: userId, feed_id: feed.id, folder: folder || null },
    { onConflict: "user_id,feed_id", ignoreDuplicates: true },
  );
  if (subError) throw subError;
  return feed;
}

export async function removeSubscription(
  sb: Client,
  feedId: string,
): Promise<void> {
  const { error } = await sb
    .from("subscriptions")
    .delete()
    .eq("feed_id", feedId);
  if (error) throw error;
}

export interface RefreshResult {
  refreshed: number;
  inserted: number;
  errors: number;
  details: { url: string; error: string }[];
}

/** Invoke the refresh-feeds Edge Function; optionally for a single feed. */
export async function refreshFeeds(
  sb: Client,
  feedId?: string,
): Promise<RefreshResult> {
  const { data, error } = await sb.functions.invoke("refresh-feeds", {
    body: feedId ? { feed_id: feedId } : {},
  });
  if (error) throw error;
  return data as RefreshResult;
}
