// Shared vendor workspace helpers.
import { supabase } from '../supabase.js';
import { requireUser } from '../auth.js';
import { $, toast, escapeHtml } from '../ui.js';
import { isDemo, DEMO_ACCOUNT_VENDOR } from '../demo-data.js';

export async function vendorContext() {
  if (isDemo()) {
    return {
      demo: true,
      me: {
        user: { id: 'demo-user', email: 'vendor.demo@example.com' },
        profile: { role: 'vendor', full_name: 'Ada Okafor' }
      },
      vendor: DEMO_ACCOUNT_VENDOR
    };
  }
  const me = await requireUser();
  if (!me) return null;
  const { data: vendor, error } = await supabase.from('vendors')
    .select('*').eq('owner_id', me.user.id).maybeSingle();
  if (error) throw error;
  return { me, vendor };
}

export function slugify(name) {
  return String(name || '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

export async function getCategories() {
  const { data } = await supabase.from('categories')
    .select('id, slug, name, parent_id, commission_bps').eq('active', true).order('position');
  // Goods first, then services, so a new product never starts out as a service.
  return (data || []).sort((a, b) => Boolean(a.parent_id) - Boolean(b.parent_id));
}

/** Renders the "open your store" onboarding form when the user has no store. */
export async function mountStoreSetup(container, me) {
  container.hidden = false;
  const categories = await getCategories();
  container.innerHTML = `
    <div class="card stack" style="max-width:640px">
      <span class="eyebrow">First step</span>
      <h2>Open your store</h2>
      <p class="muted">Your store is free to open. You only pay commission when a sale succeeds.</p>
      <form id="store-form">
        <div class="field">
          <label for="store-name">Store name</label>
          <input id="store-name" required maxlength="60" placeholder="Ada Ceramics">
        </div>
        <div class="field">
          <label for="store-slug">Store link</label>
          <input id="store-slug" required pattern="[a-z0-9](?:[a-z0-9\\-]{1,38}[a-z0-9])" placeholder="ada-ceramics">
          <span class="hint">3-40 lowercase letters, numbers or dashes - no dash at the start or end. Your storefront lives at <code>${location.host}/s/<span id="slug-preview">your-store</span></code></span>
        </div>
        <div class="field">
          <label for="store-cat">Main category</label>
          <select id="store-cat">${categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('')}</select>
        </div>
        <div class="field">
          <label for="store-tagline">Tagline <span class="muted">(optional)</span></label>
          <input id="store-tagline" maxlength="100" placeholder="Hand-thrown ceramics from Abuja">
        </div>
        <button class="btn" type="submit">Create my store</button>
      </form>
    </div>`;

  const nameInput = $('#store-name');
  const slugInput = $('#store-slug');
  let slugTouched = false;
  slugInput.addEventListener('input', () => { slugTouched = true; $('#slug-preview').textContent = slugInput.value || 'your-store'; });
  slugInput.addEventListener('blur', () => {
    slugInput.value = slugify(slugInput.value);
    $('#slug-preview').textContent = slugInput.value || 'your-store';
  });
  nameInput.addEventListener('input', () => {
    if (!slugTouched) {
      slugInput.value = slugify(nameInput.value);
      $('#slug-preview').textContent = slugInput.value || 'your-store';
    }
  });

  $('#store-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;

    // Normalise to the database rule: 3-40 chars, lowercase, no edge dashes.
    let slug = slugify(slugInput.value) || slugify(nameInput.value);
    if (slug.length < 3) slug = (slug + '-store').replace(/^-+|-+$/g, '');
    if (slug.length < 3) slug = 'store-' + Date.now().toString(36);
    slug = slug.slice(0, 40).replace(/-+$/g, '');
    slugInput.value = slug;

    const { error } = await supabase.from('vendors').insert({
      owner_id: me.user.id,
      name: nameInput.value.trim(),
      slug,
      category_id: $('#store-cat').value || null,
      tagline: $('#store-tagline').value.trim() || null
    });
    if (error) {
      btn.disabled = false;
      const message = error.code === '23505'
        ? 'That store link is taken. Try another.'
        : error.code === '23514'
          ? 'Store link must be 3-40 lowercase letters, numbers or dashes, with no dash at the start or end.'
          : error.message;
      toast(message, 'error');
      return;
    }
    toast('Store created. Add your first product.', 'success');
    setTimeout(() => location.reload(), 600);
  });
}
