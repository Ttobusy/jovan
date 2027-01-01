import { supabase } from '../supabase.js';
import { api } from '../api.js';
import { ask, $, escapeHtml, formatDate, setBusy, statusClass, statusLabel, toast, emptyState } from '../ui.js';
import { formatNaira, parseNairaInput } from '../money.js';
import { vendorContext, getCategories, slugify } from './vendor-common.js';
import { DEMO_PRODUCTS } from '../demo-data.js';

const ctx = await vendorContext();
const demo = Boolean(ctx?.demo);
if (ctx?.vendor) init(ctx); else if (ctx) location.replace('vendor-dashboard.html');

let products = [];
let categories = [];
let pendingImages = [];

// Shows the change in BizLedger, if the store is connected. Never holds up this page.
const tellBizLedger = () => { if (!demo) api('/api/vendor?action=bizledger-sync', { method: 'POST' }).catch(() => { /* it is queued and goes later */ }); };

async function init({ me, vendor }) {
  if (demo) {
    $('#add-product').disabled = true;
    $('#add-product').textContent = 'Demo only';
    products = DEMO_PRODUCTS.filter((p) => p.vendor_id === vendor.id).map((p) => ({ ...p, status: 'active' }));
    render();
    $('#product-search').addEventListener('input', render);
    return;
  }
  categories = await getCategories();
  const top = categories.filter((c) => !c.parent_id);
  const services = categories.filter((c) => c.parent_id);
  $('#p-category').innerHTML =
    `<option value="" disabled>Choose a category</option>` + top.map((c) => `<option value="${c.id}" data-slug="${c.slug}">${escapeHtml(c.name)}</option>`).join('')
    + (services.length
      ? `<optgroup label="Services">${services.map((c) => `<option value="${c.id}" data-slug="${c.slug}">${escapeHtml(c.name)}</option>`).join('')}</optgroup>`
      : '');
  await load();
  tellBizLedger();
  $('#add-product').addEventListener('click', () => openForm());
  $('#cancel-product').addEventListener('click', () => $('#product-dialog').close());
  $('#product-search').addEventListener('input', render);
  $('#p-category').addEventListener('change', syncCategoryFields);
  $('#product-form').addEventListener('submit', (e) => save(e, me, vendor));
  openFromAddress();
  addEventListener('hashchange', openFromAddress);
}

// #add opens an empty form and #edit=<id> opens one product: BizLedger links here.
function openFromAddress() {
  const [what, id] = location.hash.slice(1).split('=');
  if (!what) return;
  history.replaceState(null, '', location.pathname + location.search);
  if ($('#product-dialog').open) return;
  if (what === 'add') openForm();
  const product = what === 'edit' && products.find((p) => p.id === id);
  if (product) openForm(product);
  else if (what === 'edit') toast('That product is no longer on JOVAN.', 'error');
}

function syncCategoryFields() {
  const opt = $('#p-category').selectedOptions[0];
  const slug = opt?.dataset.slug || '';
  const isService = slug.startsWith('service-') || opt?.closest('optgroup')?.label === 'Services';
  const isOthers = slug === 'others' || slug === 'service-others';
  $('#p-category').dataset.kind = isService ? 'service' : 'product';
  $('#stock-field').hidden = isService;
  $('#p-stock').required = !isService;
  $('#service-note').hidden = !isService;
  $('#custom-category-field').hidden = !isOthers;
  $('#p-custom-category').required = isOthers;
}

async function load() {
  const { data, error } = await supabase.from('products')
    .select('id, title, slug, price_kobo, compare_at_kobo, stock, kind, custom_category, status, images, category_id, description, created_at')
    .eq('vendor_id', ctx.vendor.id).order('created_at', { ascending: false });
  if (error) { toast(error.message, 'error'); return; }
  products = data || [];
  render();
}

function render() {
  const q = $('#product-search').value.trim().toLowerCase();
  const list = q ? products.filter((p) => p.title.toLowerCase().includes(q)) : products;
  $('#products-list').innerHTML = !list.length
    ? emptyState('No products yet.', 'Add your first product so customers have something to buy.', '<button class="btn btn-sm" type="button" data-add-product>Add product</button>')
    : `<div class="table-wrap"><table class="data">
        <thead><tr><th>Product</th><th class="num">Price</th><th class="num">Stock</th><th>Status</th><th>Added</th><th>Actions</th></tr></thead>
        <tbody>${list.map((p) => `
          <tr>
            <td>
              <div style="display:flex;gap:10px;align-items:center">
                ${p.images?.[0] ? `<img src="${escapeHtml(p.images[0])}" alt="" width="40" height="48" style="object-fit:cover;border-radius:6px">` : `<span style="width:40px;height:48px;background:var(--surface-2);border-radius:6px;display:inline-block"></span>`}
                <div><strong>${escapeHtml(p.title)}</strong><div class="small muted">${escapeHtml(p.slug)}</div></div>
              </div>
            </td>
            <td class="num">${formatNaira(p.price_kobo)}</td>
            <td class="num">${p.kind === 'service' ? 'Service' : p.stock}</td>
            <td><span class="badge ${statusClass(p.status)}">${statusLabel(p.status)}</span></td>
            <td>${formatDate(p.created_at)}</td>
            <td class="table-actions">
              ${demo ? '<span class="small muted">Preview only</span>' : `
                <button class="btn btn-sm btn-secondary" data-edit="${p.id}">Edit</button>
                <button class="btn btn-sm btn-ghost" data-toggle="${p.id}">${p.status === 'active' ? 'Unlist' : 'List'}</button>
                <button class="btn btn-sm btn-danger" data-delete="${p.id}">Delete</button>`}
            </td>
          </tr>`).join('')}</tbody>
      </table></div>`;

  document.querySelector('[data-add-product]')?.addEventListener('click', () => openForm());
  document.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => openForm(products.find((p) => p.id === b.dataset.edit))));
  document.querySelectorAll('[data-delete]').forEach((b) => b.addEventListener('click', () => remove(b.dataset.delete)));
  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => toggle(b.dataset.toggle)));
}

function openForm(product) {
  pendingImages = product?.images ? [...product.images] : [];
  $('#product-dialog-title').textContent = product ? 'Edit product' : 'Add product';
  $('#product-id').value = product?.id || '';
  $('#p-title').value = product?.title || '';
  $('#p-price').value = product ? (product.price_kobo / 100) : '';
  $('#p-compare').value = product?.compare_at_kobo ? product.compare_at_kobo / 100 : '';
  $('#p-stock').value = product?.stock ?? 1;
  $('#p-category').value = product?.category_id || (product ? '' : ctx.vendor.category_id) || '';
  $('#p-custom-category').value = product?.custom_category || '';
  syncCategoryFields();
  $('#p-desc').value = product?.description || '';
  $('#p-status').value = product?.status || 'active';
  $('#p-images').value = '';
  renderPreviews();
  $('#product-dialog').showModal();
}

function renderPreviews() {
  $('#image-previews').innerHTML = pendingImages.map((url, i) => `
    <div style="position:relative">
      <img src="${escapeHtml(url)}" alt="" width="56" height="68" style="object-fit:cover;border-radius:6px;border:1px solid var(--line)">
      <button type="button" data-remove-image="${i}" aria-label="Remove image" style="position:absolute;top:-6px;right:-6px;border:0;border-radius:50%;width:20px;height:20px;background:var(--rust);color:#fff;cursor:pointer">×</button>
    </div>`).join('');
  document.querySelectorAll('[data-remove-image]').forEach((b) => b.addEventListener('click', () => {
    pendingImages.splice(Number(b.dataset.removeImage), 1); renderPreviews();
  }));
}

async function uploadImages(files, me) {
  for (const file of [...files].slice(0, 5 - pendingImages.length)) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { toast(`${file.name}: use JPEG, PNG or WebP`, 'error'); continue; }
    if (file.size > 5 * 1024 * 1024) { toast(`${file.name} is larger than 5MB`, 'error'); continue; }
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(-60);
    const path = `${me.user.id}/${crypto.randomUUID()}-${safe}`;
    const { error } = await supabase.storage.from('product-images').upload(path, file, { cacheControl: '31536000' });
    if (error) { toast(error.message, 'error'); continue; }
    const { data } = supabase.storage.from('product-images').getPublicUrl(path);
    pendingImages.push(data.publicUrl);
  }
  renderPreviews();
}

async function save(e, me, vendor) {
  e.preventDefault();
  const btn = $('#save-product');
  const price = parseNairaInput($('#p-price').value);
  const compare = $('#p-compare').value ? parseNairaInput($('#p-compare').value) : null;
  if (price === null || price < 0) return toast('Enter a valid price in Naira.', 'error');
  if (compare !== null && compare !== undefined && compare !== 0 && compare <= price) return toast('Compare-at should be above the price.', 'error');

  const files = $('#p-images').files;
  setBusy(btn, true, 'Saving…');
  if (files?.length) await uploadImages(files, me);

  const id = $('#product-id').value;
  const kind = $('#p-category').dataset.kind === 'service' ? 'service' : 'product';
  const payload = {
    title: $('#p-title').value.trim(),
    slug: slugify($('#p-title').value) || `item-${Date.now().toString(36)}`,
    price_kobo: price,
    compare_at_kobo: compare || null,
    stock: kind === 'service' ? 1000000 : (Number($('#p-stock').value) || 0),
    kind,
    custom_category: $('#custom-category-field').hidden ? null : $('#p-custom-category').value.trim() || null,
    category_id: $('#p-category').value || null,
    description: $('#p-desc').value.trim(),
    status: $('#p-status').value,
    images: pendingImages
  };

  const { error } = id
    ? await supabase.from('products').update(payload).eq('id', id).eq('vendor_id', vendor.id)
    : await supabase.from('products').insert({ ...payload, vendor_id: vendor.id });

  setBusy(btn, false);
  btn.textContent = 'Save product';
  if (error) {
    toast(error.code === '23505' ? 'Two products cannot share the same link. Change the title.' : error.message, 'error');
    return;
  }
  $('#product-dialog').close();
  toast(id ? 'Product updated.' : 'Product added.', 'success');
  tellBizLedger();
  await load();
}

async function toggle(id) {
  const p = products.find((x) => x.id === id);
  const { error } = await supabase.from('products').update({ status: p.status === 'active' ? 'draft' : 'active' }).eq('id', id);
  if (error) return toast(error.message, 'error');
  tellBizLedger();
  await load();
}

async function remove(id) {
  const p = products.find((x) => x.id === id);
  if (!(await ask(`Delete "${p.title}"? Past orders keep their record.`, 'Delete'))) return;
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) return toast(error.message, 'error');
  toast('Product deleted.', 'success');
  tellBizLedger();
  await load();
}
