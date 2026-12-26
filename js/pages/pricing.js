import { supabase } from '../supabase.js';
import { $, escapeHtml } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { commissionKobo } from '../commission.js';

const FALLBACK = {
  plans: {
    pro: { price_kobo: 1250000, includes: ['AI Studio', 'Advanced analytics', 'Priority support', '20 AI credits / month'] },
    featured: { price_kobo: 500000, includes: ['Featured badge', 'Home page placement', 'Marketplace boost'] }
  }
};

let categories = [];
let pricing = FALLBACK;

const [{ data: cats }, { data: setting }] = await Promise.all([
  supabase.from('categories').select('id, name, commission_bps').eq('active', true).order('position'),
  supabase.from('platform_settings').select('value').eq('key', 'pricing').maybeSingle()
]);
categories = cats || [];
if (setting?.value) pricing = setting.value;

renderPlans();
renderRates();
calc();

function renderPlans() {
  const pro = pricing.plans?.pro || FALLBACK.plans.pro;
  const featured = pricing.plans?.featured || FALLBACK.plans.featured;
  $('#plan-pro').innerHTML = `<span class="eyebrow">Optional</span><h2>Pro</h2><p class="muted small">For stores that want more from the studio.</p>
    <p class="money" style="font-size:1.6rem">${formatNaira(pro.price_kobo)}<span class="small muted"> / month</span></p>
    <ul class="small">${(pro.includes || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
    <a class="btn btn-secondary btn-block" href="bundle.html">Get the Pro bundle</a>`;
  $('#plan-featured').innerHTML = `<span class="eyebrow">Optional</span><h2>Featured</h2><p class="muted small">Get noticed across the marketplace.</p>
    <p class="money" style="font-size:1.6rem">${formatNaira(featured.price_kobo)}<span class="small muted"> / 30 days</span></p>
    <ul class="small">${(featured.includes || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>
    <a class="btn btn-secondary btn-block" href="bundle.html">Get the Featured bundle</a>`;
}

function renderRates() {
  $('#rate-rows').innerHTML = categories.length
    ? categories.map((c) => `<tr><td>${escapeHtml(c.name)}</td><td class="num">${(c.commission_bps / 100).toFixed(0)}%</td></tr>`).join('')
    : '<tr><td colspan="2" class="muted">Rates are loaded from the platform database.</td></tr>';
  $('#calc-cat').innerHTML = categories.map((c) => `<option value="${c.commission_bps}">${escapeHtml(c.name)}</option>`).join('');
}

function calc() {
  const amount = parseNairaInput($('#calc-amount').value) || 0;
  const bps = Number($('#calc-cat').value) || 1500;
  const fee = commissionKobo(amount, bps);
  const net = amount - fee;
  $('#calc-total').textContent = formatNaira(amount);
  $('#calc-fee').textContent = formatNaira(fee);
  $('#calc-net').textContent = formatNaira(amount - fee);
  const bar = $('#price-story-bar');
  if (bar) {
    const pct = amount > 0 ? Math.max(4, (fee / amount) * 100) : 15;
    bar.style.setProperty('--fee-pct', pct.toFixed(2) + '%');
    $('#story-amount').textContent = formatNaira(amount);
    $('#story-fee').textContent = formatNaira(fee);
    $('#story-net').textContent = formatNaira(net);
    $('#story-rate').textContent = (bps / 100).toFixed(0) + '%';
  }
}

$('#calc-amount').addEventListener('input', calc);
$('#calc-cat').addEventListener('change', calc);
