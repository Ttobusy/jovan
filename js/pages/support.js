import { api } from '../api.js';
import { currentUser } from '../auth.js';
import { $, setBusy } from '../ui.js';

const me = await currentUser().catch(() => null);
if (me) {
  $('#sp-name').value = me.profile?.full_name || '';
  $('#sp-email').value = me.user.email || '';
}

// Arriving from an order: carry the order number and proof code over.
const from = new URLSearchParams(location.search);
if (from.get('subject')) {
  $('#sp-subject').value = from.get('subject').slice(0, 140);
  $('#sp-message').value = (from.get('message') || '').slice(0, 1000);
  $('#support-form').scrollIntoView({ block: 'start' });
  $('#sp-message').focus({ preventScroll: true });
}

$('#support-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#sp-status');
  const btn = $('#sp-submit');
  status.hidden = true;

  const payload = {
    user_id: me?.user.id || null,
    name: $('#sp-name').value.trim(),
    email: $('#sp-email').value.trim(),
    subject: $('#sp-subject').value.trim(),
    message: $('#sp-message').value.trim()
  };
  if (!payload.email.includes('@') || payload.message.length < 10) {
    status.hidden = false; status.className = 'alert alert-warn';
    status.textContent = 'Add a valid email and a little more detail.';
    return;
  }

  setBusy(btn, true, 'Sending…');
  try {
    await api('/api/support', { method: 'POST', body: payload });
    setBusy(btn, false);
    btn.textContent = 'Send message';
    status.hidden = false;
    status.className = 'alert alert-success';
    status.textContent = 'Message sent. We reply by email, usually within one business day.';
    e.target.reset();
  } catch (err) {
    setBusy(btn, false);
    btn.textContent = 'Send message';
    status.hidden = false;
    status.className = 'alert alert-danger';
    status.textContent = err.message;
  }
});
