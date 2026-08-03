import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../auth";
import { useProfile } from "../hooks";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";

// Must match the bucket limits declared in 0004_profiles_avatars.sql, so we
// reject bad files before uploading instead of getting a server error back.
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

export default function ChangeAvatar() {
  const { session } = useAuth();
  const userId = session?.user.id ?? "";
  const email = session?.user.email ?? "";

  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Current avatar URL — shared hook, same cache key the sidebar reads.
  const { data: avatarUrl } = useProfile();

  // Revoke the object URL we created for the preview when it changes/unmounts,
  // otherwise the browser leaks the blob it points at.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const upload = useMutation({
    mutationFn: async (file: File) => {
      // Fixed path => one file per user, and the <uid>/ folder is what the
      // storage RLS policy checks for ownership.
      const path = `${userId}/avatar.png`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      if (uploadError) throw uploadError;

      // Same path every time, so bust the cache with the upload timestamp:
      // the string is stable until the next upload, unique per upload.
      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const url = `${data.publicUrl}?v=${Date.now()}`;

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ avatar_url: url, updated_at: new Date().toISOString() })
        .eq("id", userId);
      if (updateError) throw updateError;

      return url;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile", userId] });
    },
  });

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // let the user re-pick the same file later
    if (!file) return;

    setValidationError(null);
    if (!ALLOWED.includes(file.type)) {
      setValidationError("Please choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setValidationError("Image must be 2 MB or smaller.");
      return;
    }

    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file)); // instant feedback while it uploads
    upload.mutate(file);
  }

  const openPicker = () => inputRef.current?.click();
  const shown = preview ?? avatarUrl ?? undefined;
  const initials = email.slice(0, 2).toUpperCase() || "?";
  const error = validationError ?? (upload.error as Error | null)?.message;
  const busy = upload.isPending || userId === "";

  return (
    <div className="mx-auto max-w-2xl px-8 py-10">
      <h1 className="text-xl font-semibold text-zinc-900">Avatar</h1>
      <p className="mt-1 text-sm text-zinc-500">
        This image appears next to your name across the app.
      </p>

      <div className="mt-8 flex items-center gap-6">
        <input
          ref={inputRef}
          type="file"
          accept={ALLOWED.join(",")}
          onChange={onPick}
          className="hidden"
        />

        {/* Clickable avatar with a hover overlay hint. */}
        <button
          type="button"
          onClick={openPicker}
          disabled={busy}
          title="Change photo"
          className="group relative rounded-full outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed"
        >
          <Avatar className="size-24">
            <AvatarImage src={shown} alt="Your avatar" />
            <AvatarFallback className="text-xl">{initials}</AvatarFallback>
          </Avatar>
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
            {upload.isPending ? (
              <Loader2 className="size-5 animate-spin text-white" />
            ) : (
              <Camera className="size-5 text-white" />
            )}
          </span>
        </button>

        <div className="flex flex-col items-start gap-2">
          <Button variant="outline" size="sm" onClick={openPicker} disabled={busy}>
            {upload.isPending ? "Uploading…" : "Upload new photo"}
          </Button>
          <p className="text-xs text-zinc-400">PNG, JPEG, or WebP. Up to 2&nbsp;MB.</p>
          {error && <p className="text-xs text-destructive">{error}</p>}
          {upload.isSuccess && !error && (
            <p className="text-xs text-emerald-600">Saved.</p>
          )}
        </div>
      </div>
    </div>
  );
}
