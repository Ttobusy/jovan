// Auth + role helpers. Roles come from the database, never from metadata.
import { supabase, requireEnv } from './supabase.js';
import { embedded, tellParent } from './embed.js';

export async function getSession() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session || null;
}

export async function getProfile(userId) {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase.from('profiles')
    .select('id, role, full_name, phone, avatar_url').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function currentUser() {
  const session = await getSession();
  if (!session) return null;
  const profile = await getProfile(session.user.id);
  return { session, user: session.user, profile };
}

/** Redirect to sign-in unless a session exists. Returns { session, user, profile }. */
export async function requireUser(nextUrl) {
  const me = await currentUser();
  if (!me && embedded) { tellParent({ signIn: true }); return null; }
  if (!me) {
    const next = nextUrl || location.pathname + location.search;
    location.replace(`auth.html?next=${encodeURIComponent(next)}`);
    return null;
  }
  return me;
}

/** Require one of the roles. Redirects to the right workspace otherwise. */
export async function requireRole(roles, nextUrl) {
  const me = await requireUser(nextUrl);
  if (!me) return null;
  if (!roles.includes(me.profile?.role)) {
    const home = me.profile?.role === 'vendor' ? 'vendor-dashboard.html'
      : me.profile?.role === 'admin' ? 'admin.html' : 'account.html';
    location.replace(`${home}?denied=1`);
    return null;
  }
  return me;
}

export async function signIn(email, password) {
  requireEnv();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUp({ email, password, fullName, role = 'customer' }) {
  requireEnv();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName, role: role === 'vendor' ? 'vendor' : 'customer' },
      emailRedirectTo: `${location.origin}/auth.html`
    }
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  if (supabase) await supabase.auth.signOut();
}

export function onAuthChange(fn) {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((_event, session) => fn(session));
}
