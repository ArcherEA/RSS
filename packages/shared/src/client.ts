import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Client = SupabaseClient;

export function createSupabaseClient(url: string, anonKey: string): Client {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}
