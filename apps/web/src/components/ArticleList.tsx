import type { ArticleWithState } from "@rss/shared";
import {
  formatDate,
  useArticles,
  useMarkAllRead,
  useSetArticleState,
  useSubscriptions,
  type Selection,
} from "../hooks";

interface Props {
  selection: Selection;
  unreadOnly: boolean;
  onToggleUnreadOnly: () => void;
  selectedArticleId: string | null;
  onSelectArticle: (article: ArticleWithState) => void;
}

export default function ArticleList({
  selection,
  unreadOnly,
  onToggleUnreadOnly,
  selectedArticleId,
  onSelectArticle,
}: Props) {
  const { data: articles, isLoading } = useArticles(selection, unreadOnly);
  const { data: subscriptions } = useSubscriptions();
  const markAll = useMarkAllRead();
  const setState = useSetArticleState();

  const title =
    selection.kind === "all"
      ? "All Articles"
      : selection.kind === "starred"
        ? "Starred"
        : ((s) => s?.custom_title || s?.feed.title || s?.feed.url || "Feed")(
            subscriptions?.find((s) => s.feed_id === selection.feedId),
          );

  function open(article: ArticleWithState) {
    onSelectArticle(article);
    if (!article.state?.is_read) {
      setState.mutate({ articleId: article.id, patch: { is_read: true } });
    }
  }

  return (
    <section className="flex h-full w-96 shrink-0 flex-col border-r border-zinc-200">
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3">
        <h2 className="truncate text-sm font-semibold text-zinc-900">{title}</h2>
        <div className="flex shrink-0 gap-1">
          {selection.kind !== "starred" && (
            <button
              onClick={onToggleUnreadOnly}
              className={`rounded-md px-2 py-1 text-xs ${
                unreadOnly
                  ? "bg-blue-50 text-blue-700"
                  : "text-zinc-500 hover:bg-zinc-100"
              }`}
            >
              Unread
            </button>
          )}
          <button
            title="Mark all as read"
            onClick={() =>
              markAll.mutate(
                (articles ?? [])
                  .filter((a) => !a.state?.is_read)
                  .map((a) => a.id),
              )
            }
            className="rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100"
          >
            ✓ All
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto">
        {isLoading && (
          <p className="p-4 text-sm text-zinc-400">Loading articles…</p>
        )}
        {!isLoading && (articles ?? []).length === 0 && (
          <p className="p-4 text-sm text-zinc-400">No articles here.</p>
        )}
        {(articles ?? []).map((article) => {
          const isRead = article.state?.is_read ?? false;
          const active = article.id === selectedArticleId;
          return (
            <button
              key={article.id}
              onClick={() => open(article)}
              className={`block w-full border-b border-zinc-100 px-4 py-3 text-left ${
                active ? "bg-blue-50" : "hover:bg-zinc-50"
              }`}
            >
              <div className="flex items-start gap-2">
                {!isRead && (
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-500" />
                )}
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm ${
                      isRead
                        ? "font-normal text-zinc-500"
                        : "font-semibold text-zinc-900"
                    }`}
                  >
                    {article.state?.is_starred && (
                      <span className="mr-1 text-amber-500">★</span>
                    )}
                    {article.title || "(untitled)"}
                  </p>
                  {article.summary && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">
                      {article.summary}
                    </p>
                  )}
                  <p className="mt-1 text-xs text-zinc-400">
                    {formatDate(article.published_at)}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
