import { useState, type FormEvent } from "react";
import { useAddFeed } from "../hooks";

export default function AddFeedDialog({ onClose }: { onClose: () => void }) {
  const addFeed = useAddFeed();
  const [url, setUrl] = useState("");
  const [folder, setFolder] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await addFeed.mutateAsync({ url, folder: folder.trim() || undefined });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="mb-1 text-base font-semibold text-zinc-900">Add feed</h2>
        <p className="mb-4 text-sm text-zinc-500">
          Paste a feed URL (<code>https://example.com/feed.xml</code>) or an
          RSSHub route (<code>/github/trending/daily</code>).
        </p>
        <form onSubmit={onSubmit} className="space-y-3">
          <input
            autoFocus
            required
            placeholder="Feed URL or /rsshub/route"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <input
            placeholder="Folder (optional)"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-3 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addFeed.isPending}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {addFeed.isPending ? "Adding…" : "Add feed"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
