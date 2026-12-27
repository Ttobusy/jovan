import { $, escapeHtml } from '../ui.js';
import { supabase } from '../supabase.js';
import { currentUser } from '../auth.js';

const pick = $('#star-pick');
const value = $('#rating-value');
const status = $('#rv-status');
let rating = 0;

function paint(n) {
  pick?.querySelectorAll('[data-star]').forEach((b) => {
    const on = Number(b.dataset.star) <= n;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', String(Number(b.dataset.star) === n));
    b.setAttribute('role', 'radio');
  });
}

pick?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-star]');
  if (!b) return;
  rating = Number(b.dataset.star);
  value.value = String(rating);
  paint(rating);
});

function mailtoHref() {
  const type = $('#rv-type').value;
  const area = $('#rv-area').value;
  const text = $('#rv-text').value.trim();
  const email = ($('#rv-email')?.value || '').trim();
  const subject = encodeURIComponent(`JOVAN ${type} (${rating}/5) - ${area}`);
  const body = encodeURIComponent(`Rating: ${rating}/5\nType: ${type}\nArea: ${area}\nEmail: ${email || '(not given)'}\n\n${text || '(No extra note)'}\n\nSent from the JOVAN reviews page.`);
  return `mailto:orjijenickstar@gmail.com?subject=${subject}&body=${body}`;
}

$('#review-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!rating) {
    status.hidden = false; status.className = 'alert alert-warn'; status.textContent = 'Pick a star rating first.';
    return;
  }
  const btn = e.submitter || $('#review-form button[type="submit"]');
  if (btn) btn.disabled = true;
  status.hidden = false; status.className = 'alert'; status.textContent = 'Sending your rating...';
  const type = $('#rv-type').value;
  const area = $('#rv-area').value;
  const text = $('#rv-text').value.trim().slice(0, 2000);
  const contactEmail = ($('#rv-email')?.value || '').trim().slice(0, 254);
  const user = await currentUser().catch(() => null);
  const payload = {
    rating,
    kind: type.toLowerCase(),
    area,
    body: text,
    contact_email: contactEmail,
    page: location.pathname,
    user_id: user?.user?.id || null,
    status: 'new'
  };
  const { error } = await supabase.from('platform_feedback').insert(payload);
  if (error) {
    // Fallback: open email app so the feedback is not lost.
    status.className = 'alert alert-warn';
    status.innerHTML = 'Could not save to the admin panel right now. <a id="rv-mailto" href="#">Send it by email instead</a>.';
    $('#rv-mailto')?.addEventListener('click', (ev) => { ev.preventDefault(); window.location.href = mailtoHref(); });
    window.location.href = mailtoHref();
    if (btn) btn.disabled = false;
    return;
  }
  status.className = 'alert alert-success';
  status.textContent = 'Thank you. Your rating was sent to JOVAN.';
  $('#review-form').reset();
  rating = 0; value.value = ''; paint(0);
  if (btn) btn.disabled = false;
});
