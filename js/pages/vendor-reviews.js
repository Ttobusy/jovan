import { supabase } from '../supabase.js';
import { $, escapeHtml, formatDate, statusClass, toast, emptyState } from '../ui.js';
import { vendorContext } from './vendor-common.js';

const ctx = await vendorContext();

const stars = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);

async function init() {
  if (ctx.demo) {
    $('#main').innerHTML = '<div class="card" style="max-width:560px"><h2 class="mt-0">Reviews need real data</h2><p class="muted">Demo mode has no reviews. Exit demo to see your own.</p><a class="btn btn-secondary" href="vendor-dashboard.html?demo=1">Back to the demo dashboard</a></div>';
    return;
  }

  const { data, error } = await supabase.from('reviews')
    .select('id, rating, title, body, status, created_at, products(title)')
    .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false }).limit(200);
  if (error) return toast(error.message, 'error');

  if (data?.length) {
    const avg = data.reduce((n, r) => n + r.rating, 0) / data.length;
    $('#review-average').textContent = `${avg.toFixed(1)} ★ · ${data.length} review${data.length === 1 ? '' : 's'}`;
  }

  $('#reviews-list').innerHTML = !data?.length
    ? emptyState('No reviews yet.', 'Verified buyers can review after an order is paid.')
    : `<div class="stack">${data.map((r) => `
        <article class="card">
          <div class="between">
            <div><strong>${stars(r.rating)}</strong> <span class="small muted">${escapeHtml(r.products?.title || 'Product')}</span></div>
            <span class="badge ${r.status === 'published' ? 'badge-paid' : r.status === 'rejected' ? 'badge-failed' : 'badge-pending'}">${escapeHtml(r.status)}</span>
          </div>
          ${r.title ? `<h3 style="margin:8px 0 4px">${escapeHtml(r.title)}</h3>` : ''}
          <p class="small" style="margin:0">${escapeHtml(r.body || '')}</p>
          <p class="tiny muted" style="margin:8px 0 0">Verified buyer · ${formatDate(r.created_at)}</p>
        </article>`).join('')}</div>`;
}

// Last, so everything above exists before the page starts.
if (ctx?.vendor) init(); else if (ctx) location.replace('vendor-dashboard.html');
