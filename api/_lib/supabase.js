import { createClient } from '@supabase/supabase-js';

let admin;
let anon;

export function adminClient() {
  if (!admin) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw Object.assign(new Error('Supabase is not configured on the server'), { status: 503 });
    admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return admin;
}

export function anonClient() {
  if (!anon) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_ANON_KEY;
    if (!url || !key) throw Object.assign(new Error('Supabase is not configured on the server'), { status: 503 });
    anon = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  }
  return anon;
}
