import { $ } from '../ui.js';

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

$('#review-form')?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!rating) {
    status.hidden = false; status.className = 'alert alert-warn'; status.textContent = 'Pick a star rating first.';
    return;
  }
  const type = $('#rv-type').value;
  const area = $('#rv-area').value;
  const text = $('#rv-text').value.trim();
  const subject = encodeURIComponent(`JOVAN ${type} (${rating}/5) - ${area}`);
  const body = encodeURIComponent(`Rating: ${rating}/5\nType: ${type}\nArea: ${area}\n\n${text || '(No extra note)'}\n\nSent from the JOVAN reviews page.`);
  window.location.href = `mailto:orjijenickstar@gmail.com?subject=${subject}&body=${body}`;
  status.hidden = false; status.className = 'alert alert-success'; status.textContent = 'Your email app should open with your rating. If it does not, email orjijenickstar@gmail.com.';
});
