import { useMemo } from "react";
import DOMPurify from "dompurify";
import type { ArticleWithState } from "@rss/shared";
import { formatDate, useArticles, useSetArticleState, type Selection } from "../hooks";

interface Props {
  selection: Selection;
  unreadOnly: boolean;
  articleId: string | null;
}

function getYouTubeId(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/,
  );
  return match ? match[1] : null;
}

export default function ArticlePane({ selection, unreadOnly, articleId }: Props) {
  // Read the article from the current list query cache so star/read toggles
  // reflect immediately after invalidation.
  const { data: articles } = useArticles(selection, unreadOnly);
  const setState = useSetArticleState();

  const article: ArticleWithState | undefined = articles?.find(
    (a) => a.id === articleId,
  );

  const videoId = getYouTubeId(article?.url ?? null);

  const cleanHtml = useMemo(() => {
    if (!article?.content_html) return "";
    let html = DOMPurify.sanitize(article.content_html, {
      FORBID_TAGS: ["style", "form", "input"],
    });
    // When the player is embedded, drop the leading thumbnail paragraph the
    // ingest step generated for video feeds — it would duplicate the player.
    if (videoId) {
      html = html.replace(/^\s*<p><img[^>]*><\/p>\n?/, "");
    }
    return html;
  }, [article?.content_html, videoId]);

  if (!article) {
    return (
      <section className="flex h-full flex-1 items-center justify-center text-sm text-zinc-400">
        Select an article to read
      </section>
    );
  }

  const isRead = article.state?.is_read ?? false;
  const isStarred = article.state?.is_starred ?? false;

  return (
    <section className="flex h-full flex-1 flex-col overflow-hidden">
      <header className="flex items-center justify-end gap-2 border-b border-zinc-200 px-6 py-2">
        <button
          onClick={() =>
            setState.mutate({
              articleId: article.id,
              patch: { is_starred: !isStarred },
            })
          }
          className={`rounded-md px-2.5 py-1 text-sm ${
            isStarred
              ? "bg-amber-50 text-amber-600"
              : "text-zinc-500 hover:bg-zinc-100"
          }`}
        >
          {isStarred ? "★ Starred" : "☆ Star"}
        </button>
        <button
          onClick={() =>
            setState.mutate({
              articleId: article.id,
              patch: { is_read: !isRead },
            })
          }
          className="rounded-md px-2.5 py-1 text-sm text-zinc-500 hover:bg-zinc-100"
        >
          {isRead ? "Mark unread" : "Mark read"}
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-8 py-6">
        <article className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-bold leading-snug text-zinc-900">
            {article.url ? (
              <a
                href={article.url}
                target="_blank"
                rel="noreferrer noopener"
                className="hover:underline"
              >
                {article.title || "(untitled)"}
              </a>
            ) : (
              article.title || "(untitled)"
            )}
          </h1>
          <p className="mt-2 text-sm text-zinc-500">
            {article.author && <span>{article.author} · </span>}
            {formatDate(article.published_at)}
            {article.url && (
              <>
                {" · "}
                <a
                  href={article.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-blue-600 hover:underline"
                >
                  Open original ↗
                </a>
              </>
            )}
          </p>
          <hr className="my-5 border-zinc-200" />
          {videoId && (
            <div className="mb-5 aspect-video w-full overflow-hidden rounded-lg bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${videoId}`}
                title={article.title ?? "Video"}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          )}
          {article.enclosure_url &&
            article.enclosure_type?.startsWith("audio/") && (
              <audio
                controls
                preload="none"
                src={article.enclosure_url}
                className="mb-5 w-full"
              >
                <a href={article.enclosure_url}>Download audio</a>
              </audio>
            )}
          {article.enclosure_url &&
            article.enclosure_type?.startsWith("video/") &&
            !videoId && (
              <video
                controls
                preload="none"
                src={article.enclosure_url}
                className="mb-5 w-full rounded-lg bg-black"
              />
            )}
          {cleanHtml ? (
            <div
              className="article-content"
              dangerouslySetInnerHTML={{ __html: cleanHtml }}
            />
          ) : (
            <p className="text-sm text-zinc-400">
              No content in this feed entry — use “Open original”.
            </p>
          )}
        </article>
      </div>
    </section>
  );
}
