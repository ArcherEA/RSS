export interface Feed {
  id: string;
  url: string;
  title: string | null;
  site_url: string | null;
  description: string | null;
  last_fetched_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface Subscription {
  user_id: string;
  feed_id: string;
  custom_title: string | null;
  folder: string | null;
  created_at: string;
}

export interface SubscriptionWithFeed extends Subscription {
  feed: Feed;
}

export interface Article {
  id: string;
  feed_id: string;
  guid: string;
  title: string | null;
  url: string | null;
  author: string | null;
  content_html: string | null;
  summary: string | null;
  published_at: string | null;
  created_at: string;
  /** Media enclosure (podcast audio / video attachment), if the entry has one. */
  enclosure_url: string | null;
  enclosure_type: string | null;
}

export interface ArticleState {
  user_id: string;
  article_id: string;
  is_read: boolean;
  is_starred: boolean;
  updated_at: string;
}

/** `state` is the current user's row from article_states (RLS returns only their own). */
export interface ArticleWithState extends Article {
  state: Pick<ArticleState, "is_read" | "is_starred"> | null;
}

export interface UnreadCount {
  feed_id: string;
  unread_count: number;
}
