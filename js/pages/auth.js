import { supabase, envReady } from '../supabase.js';
import { signIn, signUp, getSession } from '../auth.js';
import { $, setBusy, toast } from '../ui.js';

const params = new URLSearchParams(location.search);
const next = params.get('next') || '';
let mode = params.get('mode') === 'signup' ? 'signup' : 'login';

// Already signed in (or just confirmed an email)? Go straight to the workspace.
const existing = await getSession().catch(() => null);
if (existing && envReady) {
  const { data: existingProfile } = await supabase.from('profiles').select('role').eq('id', existing.user.id).maybeSingle();
  const home = existingProfile?.role === 'vendor' ? 'vendor-dashboard.html'
    : existingProfile?.role === 'admin' ? 'admin.html' : 'account.html';
  location.replace(next || home);
}

const form = $('#auth-form');
const message = $('#auth-message');
const submit = $('#auth-submit');
const tabs = [document.getElementById('tab-login'), document.getElementById('tab-signup')];

function show(kind, text) {
  message.hidden = !text;
  message.className = `alert ${kind}`;
  message.textContent = text;
}

function renderStory() {
  const story = document.getElementById('auth-story');
  if (!story) return;
  story.dataset.mode = mode;
  story.dataset.role = $('#role')?.value || 'customer';
  const label = mode === 'signup'
    ? (story.dataset.role === 'vendor' ? 'Open your stall.' : 'Step inside.')
    : 'Welcome back.';
  const note = document.getElementById('auth-story-note');
  if (note) note.textContent = label;
}

function renderMode() {
  tabs.forEach((t) => t.setAttribute('aria-selected', String(t.dataset.mode === mode)));
  $('#name-field').hidden = mode !== 'signup';
  $('#role-field').hidden = mode !== 'signup';
  submit.textContent = mode === 'login' ? 'Sign in' : 'Create account';
  $('#password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  show('', '');
  renderStory();
}

tabs.forEach((tab) => tab.addEventListener('click', () => { mode = tab.dataset.mode; renderMode(); }));
renderMode();

// Honour ?role=vendor from every entry link.
if (params.get('role') === 'vendor') $('#role').value = 'vendor';
$('#role')?.addEventListener('change', renderStory);
renderStory();

// Show / hide password
$('#toggle-password').addEventListener('click', () => {
  const input = $('#password');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  const btn = $('#toggle-password');
  btn.textContent = show ? 'Hide' : 'Show';
  btn.setAttribute('aria-pressed', String(show));
  btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

// Strength hint
$('#password').addEventListener('input', () => {
  const value = $('#password').value;
  const score = [value.length >= 10, value.length >= 14, /[a-z]/.test(value) && /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
  const label = !value ? 'At least 10 characters.' : score <= 2 ? 'Weak - add length, numbers or symbols.' : score === 3 ? 'Fair - a bit longer would be stronger.' : 'Strong.';
  const hint = $('#password-hint');
  hint.textContent = label;
  hint.style.color = !value || score >= 4 ? '' : score <= 2 ? 'var(--rust)' : 'var(--ochre)';
  $('#password').setAttribute('aria-invalid', String(Boolean(value) && value.length < 10));
});

// Inline validation
$('#email').addEventListener('blur', () => {
  const bad = Boolean($('#email').value) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test($('#email').value);
  $('#email').setAttribute('aria-invalid', String(bad));
  $('#email-error').hidden = !bad;
});
$('#email').addEventListener('input', () => { $('#email').setAttribute('aria-invalid', 'false'); $('#email-error').hidden = true; });

$('#forgot-link')?.addEventListener('click', async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim();
  if (!email) { show('alert-warn', 'Enter your email first, then choose "Forgot your password".'); return; }
  if (!envReady) { show('alert-danger', 'This site is not configured yet. See README.'); return; }
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/password-reset.html` });
  show(error ? 'alert-danger' : 'alert-success', error ? error.message : 'Check your email for the reset link.');
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!envReady) { show('alert-danger', 'This site is not connected to Supabase yet. See README step 1.'); return; }
  const email = $('#email').value.trim();
  const password = $('#password').value;
  if (!email || !password) { show('alert-warn', 'Enter your email and password.'); return; }
  if (password.length < 10) { show('alert-warn', 'Passwords need at least 10 characters.'); return; }

  setBusy(submit, true, mode === 'login' ? 'Signing in…' : 'Creating account…');
  try {
    if (mode === 'login') {
      await signIn(email, password);
      const session = await getSession();
      if (!session) throw new Error('Could not start a session. Confirm your email first.');
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      const home = profile?.role === 'vendor' ? 'vendor-dashboard.html'
        : profile?.role === 'admin' ? 'admin.html' : 'account.html';
      location.href = next || home;
    } else {
      const data = await signUp({
        email, password,
        fullName: $('#full-name').value.trim(),
        role: $('#role').value
      });
      if (data.session) {
        location.href = next || ($('#role').value === 'vendor' ? 'vendor-dashboard.html' : 'account.html');
      } else {
        show('alert-success', 'Account created. Confirm your email address, then sign in. If the email does not arrive, resend it below or contact support.');
        mode = 'login';
        renderMode();
        const resend = document.createElement('button');
        resend.type = 'button';
        resend.className = 'btn btn-secondary btn-block';
        resend.textContent = 'Resend confirmation email';
        resend.addEventListener('click', async () => {
          const { error: resendError } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: `${location.origin}/auth.html` } });
          toast(resendError ? resendError.message : 'Confirmation email resent.', resendError ? 'error' : 'success');
        });
        message.after(resend);
      }
    }
  } catch (err) {
    const msg = err.message || 'Something went wrong. Try again.';
    if (/confirmation email|sending.*email|smtp/i.test(msg)) {
      show('alert-danger', 'Your account was not created because the confirmation email could not be sent. JOVAN email delivery is temporarily down - contact support or try again later.');
    } else if (/email not confirmed/i.test(msg)) {
      show('alert-warn', 'Confirm your email address first. If the email never arrived, contact support - an admin can confirm your account.');
    } else {
      show('alert-danger', msg);
    }
  } finally {
    setBusy(submit, false);
    submit.textContent = mode === 'login' ? 'Sign in' : 'Create account';
  }
});
