import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  addFeed,
  getUnreadCounts,
  listArticles,
  listSubscriptions,
  markAllRead,
  refreshFeeds,
  removeSubscription,
  setArticleState,
} from "@rss/shared";
import { supabase } from "./lib/supabase";
import { useAuth } from "./auth";

export type Selection =
  | { kind: "all" }
  | { kind: "starred" }
  | { kind: "feed"; feedId: string };

export function useSubscriptions() {
  return useQuery({
    queryKey: ["subscriptions"],
    queryFn: () => listSubscriptions(supabase),
  });
}

export function useUnreadCounts() {
  return useQuery({
    queryKey: ["unreadCounts"],
    queryFn: () => getUnreadCounts(supabase),
    refetchInterval: 60_000,
  });
}

export function useArticles(selection: Selection, unreadOnly: boolean) {
  const { data: subscriptions } = useSubscriptions();
  const feedIds = (subscriptions ?? []).map((s) => s.feed_id);
  return useQuery({
    queryKey: ["articles", selection, unreadOnly, feedIds],
    enabled: subscriptions !== undefined,
    queryFn: () =>
      listArticles(supabase, {
        feedId: selection.kind === "feed" ? selection.feedId : undefined,
        subscribedFeedIds: feedIds,
        // Unread filter is applied client-side after selection so a just-read
        // article doesn't vanish from the list; starred is a hard filter.
        starredOnly: selection.kind === "starred",
        unreadOnly: selection.kind !== "starred" && unreadOnly,
      }),
  });
}

export function useUserId(): string {
  const { session } = useAuth();
  return session?.user.id ?? "";
}

// Current user's profile. Shared by the reader sidebar (shows the avatar) and
// the settings avatar page (edits it) — one query key means one cache entry,
// so an upload that invalidates ["profile", userId] refreshes both at once.
export function useProfile() {
  const userId = useUserId();
  return useQuery({
    queryKey: ["profile", userId],
    enabled: userId !== "",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", userId)
        .single();
      if (error) throw error;
      return data.avatar_url as string | null;
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return (keys: string[]) =>
    Promise.all(keys.map((key) => qc.invalidateQueries({ queryKey: [key] })));
}

export function useSetArticleState() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({
      articleId,
      patch,
    }: {
      articleId: string;
      patch: { is_read?: boolean; is_starred?: boolean };
    }) => setArticleState(supabase, userId, articleId, patch),
    onSuccess: () => invalidate(["articles", "unreadCounts"]),
  });
}

export function useMarkAllRead() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (articleIds: string[]) =>
      markAllRead(supabase, userId, articleIds),
    onSuccess: () => invalidate(["articles", "unreadCounts"]),
  });
}

export function useAddFeed() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ url, folder }: { url: string; folder?: string }) => {
      const feed = await addFeed(supabase, userId, url, folder);
      // Fetch the new feed immediately so articles show up right away — and
      // if that first fetch fails, undo the subscription and surface the
      // error instead of leaving a silently-broken feed in the sidebar.
      const result = await refreshFeeds(supabase, feed.id);
      const failure = result.details[0];
      if (failure) {
        await removeSubscription(supabase, feed.id);
        throw new Error(`Could not fetch this feed: ${failure.error}`);
      }
      return feed;
    },
    onSuccess: () => invalidate(["subscriptions", "articles", "unreadCounts"]),
  });
}

export function useRemoveSubscription() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (feedId: string) => removeSubscription(supabase, feedId),
    onSuccess: () => invalidate(["subscriptions", "articles", "unreadCounts"]),
  });
}

export function useRefreshFeeds() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: () => refreshFeeds(supabase),
    onSuccess: () =>
      invalidate(["articles", "unreadCounts", "subscriptions"]),
  });
}

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return date.toLocaleDateString(undefined, {
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
  });
}
