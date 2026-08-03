import { useState } from "react";
import type { ArticleWithState } from "@rss/shared";
import Sidebar from "../components/Sidebar";
import ArticleList from "../components/ArticleList";
import ArticlePane from "../components/ArticlePane";
import type { Selection } from "../hooks";

export default function ReaderPage() {
  const [selection, setSelection] = useState<Selection>({ kind: "all" });
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [articleId, setArticleId] = useState<string | null>(null);

  function selectView(next: Selection) {
    setSelection(next);
    setArticleId(null);
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white text-zinc-900">
      <Sidebar selection={selection} onSelect={selectView} />
      <ArticleList
        selection={selection}
        unreadOnly={unreadOnly}
        onToggleUnreadOnly={() => setUnreadOnly((v) => !v)}
        selectedArticleId={articleId}
        onSelectArticle={(article: ArticleWithState) =>
          setArticleId(article.id)
        }
      />
      <ArticlePane
        selection={selection}
        unreadOnly={unreadOnly}
        articleId={articleId}
      />
    </div>
  );
}
