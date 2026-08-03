import { useMemo, useState } from "react";
import type { SubscriptionWithFeed } from "@rss/shared";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth";
import {
  useProfile,
  useRefreshFeeds,
  useRemoveSubscription,
  useSubscriptions,
  useUnreadCounts,
  type Selection,
} from "../hooks";
import AddFeedDialog from "./AddFeedDialog";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { useNavigate } from "react-router-dom";

interface Props {
  selection: Selection;
  onSelect: (s: Selection) => void;
}

function feedLabel(sub: SubscriptionWithFeed): string {
  return sub.custom_title || sub.feed.title || sub.feed.url;
}

export default function Sidebar({ selection, onSelect }: Props) {
  const { session } = useAuth();
  const navigate = useNavigate();
  
  const { data: avatarUrl } = useProfile();
  const { data: subscriptions } = useSubscriptions();
  const { data: unreadCounts } = useUnreadCounts();
  const initials = session?.user.email?.slice(0, 2).toUpperCase() ?? "?";
  const refresh = useRefreshFeeds();
  const removeSub = useRemoveSubscription();
  const [showAdd, setShowAdd] = useState(false);

  const unreadByFeed = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of unreadCounts ?? []) {
      map.set(row.feed_id, Number(row.unread_count));
    }
    return map;
  }, [unreadCounts]);

  const totalUnread = [...unreadByFeed.values()].reduce((a, b) => a + b, 0);

  const groups = useMemo(() => {
    const map = new Map<string, SubscriptionWithFeed[]>();
    for (const sub of subscriptions ?? []) {
      const key = sub.folder || "";
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(sub);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [subscriptions]);

  const itemClass = (active: boolean) =>
    `flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm ${
      active
        ? "bg-blue-50 font-medium text-blue-700"
        : "text-zinc-700 hover:bg-zinc-100"
    }`;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50">
      <div className="flex items-center justify-between px-4 py-3">
        <h1 className="text-sm font-semibold text-zinc-900">RSS Reader</h1>
        <div className="flex gap-1">
          <button
            title="Refresh all feeds"
            onClick={() => refresh.mutate()}
            disabled={refresh.isPending}
            className="rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-200 disabled:animate-spin"
          >
            ⟳
          </button>
          <button
            title="Add feed"
            onClick={() => setShowAdd(true)}
            className="rounded-md px-2 py-1 text-sm text-zinc-500 hover:bg-zinc-200"
          >
            ＋
          </button>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-2 pb-4">
        <button
          className={itemClass(selection.kind === "all")}
          onClick={() => onSelect({ kind: "all" })}
        >
          <span>All Articles</span>
          {totalUnread > 0 && (
            <span className="rounded-full bg-zinc-200 px-1.5 text-xs text-zinc-600">
              {totalUnread}
            </span>
          )}
        </button>
        <button
          className={itemClass(selection.kind === "starred")}
          onClick={() => onSelect({ kind: "starred" })}
        >
          <span>★ Starred</span>
        </button>

        {groups.map(([folder, subs]) => (
          <div key={folder || "_root"} className="mt-3">
            <div className="px-2.5 pb-1 text-xs font-medium uppercase tracking-wide text-zinc-400">
              {folder || "Feeds"}
            </div>
            {subs.map((sub) => {
              const unread = unreadByFeed.get(sub.feed_id) ?? 0;
              const active =
                selection.kind === "feed" && selection.feedId === sub.feed_id;
              return (
                <div key={sub.feed_id} className="group relative">
                  <button
                    className={itemClass(active)}
                    onClick={() => onSelect({ kind: "feed", feedId: sub.feed_id })}
                    title={sub.feed.last_error ?? sub.feed.url}
                  >
                    <span className="truncate pr-1">
                      {sub.feed.last_error && (
                        <span title={sub.feed.last_error} className="mr-1 text-red-500">
                          !
                        </span>
                      )}
                      {feedLabel(sub)}
                    </span>
                    {unread > 0 && (
                      <span className="rounded-full bg-zinc-200 px-1.5 text-xs text-zinc-600">
                        {unread}
                      </span>
                    )}
                  </button>
                  <button
                    title="Unsubscribe"
                    onClick={() => {
                      if (confirm(`Unsubscribe from "${feedLabel(sub)}"?`)) {
                        if (active) onSelect({ kind: "all" });
                        removeSub.mutate(sub.feed_id);
                      }
                    }}
                    className="absolute right-1 top-1/2 hidden -translate-y-1/2 rounded px-1 text-xs text-zinc-400 hover:text-red-600 group-hover:block"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        ))}

        {subscriptions?.length === 0 && (
          <p className="mt-6 px-2.5 text-sm text-zinc-400">
            No feeds yet. Click ＋ to add one.
          </p>
        )}
      </nav>

      <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="rounded-full"><Avatar>
          <AvatarImage src={avatarUrl ?? undefined} alt="Your avatar" />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar></Button>}>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Settings</DropdownMenuLabel>
              <DropdownMenuItem onClick={() =>{navigate("/settings")}}>Avatar</DropdownMenuItem>
            </DropdownMenuGroup>
            {/* <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem>Team</DropdownMenuItem>
              <DropdownMenuItem>Subscription</DropdownMenuItem>
            </DropdownMenuGroup> */}
          </DropdownMenuContent>
        </DropdownMenu>
        
        <span className="truncate text-xs text-zinc-500" title={session?.user.email ?? ""}>
          {session?.user.email}
        </span>
        <button
          onClick={() => supabase.auth.signOut()}
          className="text-xs text-zinc-500 hover:text-zinc-900"
        >
          Sign out
        </button>
      </div>

      {showAdd && <AddFeedDialog onClose={() => setShowAdd(false)} />}
    </aside>
  );
}
