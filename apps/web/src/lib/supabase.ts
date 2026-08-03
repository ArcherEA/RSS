import { createSupabaseClient } from "@rss/shared";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  throw new Error(
    "Missing Supabase config: copy apps/web/.env.example to apps/web/.env.local and fill it in",
  );
}

export const supabase = createSupabaseClient(url, anonKey);
