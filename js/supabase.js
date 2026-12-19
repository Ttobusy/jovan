// Supabase browser client. Only the publishable anon key belongs here.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const env = window.JOVAN_ENV || {};
export const envReady = Boolean(
  env.SUPABASE_URL && env.SUPABASE_ANON_KEY &&
  !env.SUPABASE_URL.includes('YOUR-') && !env.SUPABASE_ANON_KEY.startsWith('YOUR-')
);

export const supabase = envReady
  ? createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

export function requireEnv() {
  if (!envReady) throw new Error('JOVAN is not configured yet: set js/env.js values (see README).');
}
