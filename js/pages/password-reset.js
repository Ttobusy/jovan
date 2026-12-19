import { supabase, envReady } from '../supabase.js';
import { $, setBusy } from '../ui.js';

const resetForm = $('#reset-form');
const message = $('#reset-message');
const submit = $('#reset-submit');

function show(kind, text) {
  message.hidden = !text;
  message.className = `alert ${kind}`;
  message.textContent = text;
}

// This page changes the password of the signed-in session. Email recovery is
// temporarily disabled, so without a session we point people to support.
const session = envReady ? (await supabase.auth.getSession()).data?.session : null;
if (session) {
  resetForm.hidden = false;
} else {
  $('#no-session-note').hidden = false;
}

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
