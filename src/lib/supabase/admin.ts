import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/database.types";
import { env, requireServiceRoleKey } from "@/lib/env";

let adminClient: SupabaseClient<Database> | null = null;

/**
 * Service-role client. Never import this from a client component. It bypasses
 * RLS, so every caller must perform its own authorization checks first.
 */
export function createAdminClient(): SupabaseClient<Database> {
  if (!adminClient) {
    adminClient = createClient<Database>(env.supabaseUrl, requireServiceRoleKey(), {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return adminClient;
}
