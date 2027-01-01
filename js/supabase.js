// Supabase browser client. Only the publishable anon key belongs here.
import { createClient } from './vendor/supabase.js';
import { demoOn, demoClient } from './demo.js';

// Inside BizLedger the sign-in lasts as long as the tab, apart from any other JOVAN sign-in.
let storage;
try { if (window.self !== window.top) storage = window.sessionStorage; } catch { /* storage blocked */ }

const env = window.JOVAN_ENV || {};
export const envReady = demoOn || Boolean(
  env.SUPABASE_URL && env.SUPABASE_ANON_KEY &&
  !env.SUPABASE_URL.includes('YOUR-') && !env.SUPABASE_ANON_KEY.startsWith('YOUR-')
);

export const supabase = demoOn ? demoClient : envReady
  ? createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, ...(storage && { storage }) }
    })
  : null;

export function requireEnv() {
  if (!envReady) throw new Error('JOVAN is not configured yet: set js/env.js values (see README).');
}
