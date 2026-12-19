import { supabase, envReady } from '../supabase.js';
import { $, setBusy } from '../ui.js';

const resetForm = $('#reset-form');
const requestForm = $('#request-form');
const message = $('#reset-message');
const submit = $('#reset-submit');

function show(kind, text, box = message) {
  box.hidden = !text;
  box.className = `alert ${kind}`;
  box.textContent = text;
}

// A reset link signs the visitor in with a temporary recovery session.
// Without one, offer to send the link again instead of a dead form.
const session = envReady ? (await supabase.auth.getSession()).data?.session : null;
if (session) {
  resetForm.hidden = false;
} else {
  requestForm.hidden = false;
  show('alert-warn', 'This page needs the link from your reset email. Enter your email to get a new one.', $('#request-message'));
}

requestForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!envReady) return show('alert-danger', 'This site is not configured yet.', $('#request-message'));
  const btn = $('#request-submit');
  setBusy(btn, true, 'Sending…');
  const { error } = await supabase.auth.resetPasswordForEmail($('#request-email').value.trim(), {
    redirectTo: `${location.origin}/password-reset.html`
  });
  setBusy(btn, false);
  btn.textContent = 'Email me a reset link';
  show(error ? 'alert-danger' : 'alert-success',
    error ? error.message : 'If that account exists, a reset link is on its way. Check your inbox and spam.',
    $('#request-message'));
});

resetForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!envReady) return show('alert-danger', 'This site is not configured yet.');
  const password = $('#new-password').value;
  if (password.length < 10) return show('alert-warn', 'Use at least 10 characters.');
  if (password !== $('#confirm-password').value) return show('alert-warn', 'The passwords do not match.');

  setBusy(submit, true, 'Saving…');
  const { error } = await supabase.auth.updateUser({ password });
  setBusy(submit, false);
  submit.textContent = 'Save new password';
  if (error) return show('alert-danger', error.message);
  show('alert-success', 'Password updated. The old password no longer works. Taking you to sign in…');
  await supabase.auth.signOut();
  setTimeout(() => { location.href = 'auth.html'; }, 1200);
});
