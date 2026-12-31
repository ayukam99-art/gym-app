import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing Supabase configuration. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in customer/.env.'
  );
}

export const supabase = createClient(
  supabaseUrl,
  supabaseKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

export function formatSupabaseError(error: { message?: string; code?: string } | null): string {
  if (!error) return 'Unknown error';
  if (error.code === 'PGRST202' || error.message?.includes('Could not find the function')) {
    return `${error.message} — Please run the latest supabase/schema.sql in Supabase SQL Editor.`;
  }
  return error.message || 'Database request failed';
}
