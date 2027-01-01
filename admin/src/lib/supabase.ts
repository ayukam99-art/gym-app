import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing Supabase configuration. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in admin/.env.'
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

export function formatSupabaseError(error: { message?: string; code?: string; details?: string } | null): string {
  if (!error) return 'Unknown database error';
  if (error.code === 'PGRST202' || error.message?.includes('Could not find the function')) {
    return `${error.message} — Please run the latest supabase/schema.sql in Supabase SQL Editor.`;
  }
  if (error.message === 'Admin access required') {
    return `${error.message} — Grant your Supabase user the admin role, then sign out and sign back in.`;
  }
  if (error.code === 'PGRST204' || error.message?.includes('column') && error.message?.includes('does not exist')) {
    return `${error.message} — Please run the latest supabase/schema.sql in your Supabase SQL Editor.`;
  }
  if (error.code === '42501' || error.message?.toLowerCase().includes('row-level security')) {
    return `${error.message} — Your user does not have admin role yet. Run the admin grant SQL in Supabase, then sign out and sign back in.`;
  }
  return error.message || 'Database request failed';
}
