import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim();

if (!supabaseUrl || !supabaseKey) {
  throw new Error(
    'Missing Supabase configuration. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in customer/.env.'
  );
}

if (/[\u0000-\u001f\u007f]/.test(supabaseUrl) || /[\u0000-\u001f\u007f]/.test(supabaseKey)) {
  throw new Error(
    'Invalid Supabase configuration: the URL and API key must not contain control characters. Re-enter these values in the customer Cloudflare Pages environment settings.'
  );
}

try {
  const parsedUrl = new URL(supabaseUrl);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error();
} catch {
  throw new Error(
    'Invalid Supabase URL. Set VITE_SUPABASE_URL to your project URL, for example https://your-project.supabase.co.'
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
