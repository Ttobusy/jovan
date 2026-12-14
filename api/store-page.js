"use strict";

function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
  });
}

function imageUrl(value) {
  if (!value) return "";
  try {
    const parsed = new URL(String(value), "https://jovanon.vercel.app");
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch (_) {
    return "";
  }
}

function htmlResponse(res, status, html) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", status === 200 ? "public, s-maxage=300, stale-while-revalidate=86400" : "no-store");
  res.end(html);
}

module.exports = async function handler(req, res) {
  const storeId = String(req.query && req.query.storeId || "");
  if (req.method !== "GET") return htmlResponse(res, 405, "<!doctype html><title>Method not allowed</title>");
  if (!/^[a-zA-Z0-9_-]{1,140}$/.test(storeId)) return htmlResponse(res, 400, "<!doctype html><title>Invalid store link</title>");
  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!projectUrl || !anonKey) return htmlResponse(res, 503, "<!doctype html><title>Store page unavailable</title><p>Store pages are temporarily unavailable.</p>");

  try {
    const endpoint = new URL("/rest/v1/jovan_public_stores", projectUrl);
    endpoint.searchParams.set("select", "store_id,store_name,store_category,store_description,banner_image,store_data");
    endpoint.searchParams.set("store_id", "eq." + storeId);
    endpoint.searchParams.set("deleted_at", "is.null");
    const response = await fetch(endpoint.href, {
      headers: { apikey: anonKey, Authorization: "Bearer " + anonKey, Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Store directory request failed.");
    const rows = await response.json();
    const row = Array.isArray(rows) && rows[0];
    if (!row) return htmlResponse(res, 404, "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Store not found | JOVAN</title><h1>This store is not available</h1><a href=\"/marketplace.html\">Browse JOVAN stores</a></html>");

    const store = row.store_data && typeof row.store_data === "object" ? row.store_data : {};
    const name = String(row.store_name || store.name || "Independent JOVAN store");
    const description = String(row.store_description || store.description || "Explore products and services from an independent JOVAN vendor.");
    const canonical = "https://jovanon.vercel.app/stores/" + encodeURIComponent(storeId);
    const image = imageUrl(row.banner_image || store.bannerImage || store.logoImage);
    const products = Array.isArray(store.products) ? store.products.slice(0, 100) : [];
    const productMarkup = products.map(function (product) {
      if (!product || !product.name) return "";
      const productImage = imageUrl(product.image);
      const price = product.price == null ? "" : String(product.price);
      const currency = String(product.currency || "NGN");
      return '<article itemscope itemtype="https://schema.org/Product"><h2 itemprop="name">' + escapeHtml(product.name) + '</h2>' +
        (productImage ? '<img src="' + escapeHtml(productImage) + '" alt="' + escapeHtml(product.name) + '" width="640" height="480" loading="lazy" itemprop="image">' : "") +
        (product.description ? '<p itemprop="description">' + escapeHtml(product.description) + '</p>' : "") +
        (price ? '<p itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="priceCurrency" content="' + escapeHtml(currency) + '"><span itemprop="price" content="' + escapeHtml(price) + '">' + escapeHtml(currency) + " " + escapeHtml(price) + '</span></p>' : "") +
        '</article>';
    }).join("");
    const storeLink = "/store.html?store=" + encodeURIComponent(storeId);
    const markup = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(name) + " | JOVAN" + '</title><meta name="description" content="' + escapeHtml(description.slice(0, 300)) + '">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '"><meta property="og:type" content="website">' +
      '<meta property="og:title" content="' + escapeHtml(name) + ' | JOVAN"><meta property="og:description" content="' + escapeHtml(description.slice(0, 300)) + '">' +
      (image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : "") +
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/theme.css"></head><body>' +
      '<header><a href="/">JOVAN</a> / <a href="/marketplace.html">Marketplace</a></header>' +
      '<main itemscope itemtype="https://schema.org/Store"><meta itemprop="name" content="' + escapeHtml(name) + '">' +
      '<meta itemprop="description" content="' + escapeHtml(description) + '">' +
      (image ? '<img src="' + escapeHtml(image) + '" alt="" width="1200" height="600" fetchpriority="high">' : "") +
      '<p>' + escapeHtml(row.store_category || store.category || "Independent business") + '</p><h1>' + escapeHtml(name) + '</h1><p>' + escapeHtml(description) + '</p>' +
      (products.length ? '<section><h2>Products and services</h2>' + productMarkup + '</section>' : '<p>This vendor has not published any listings yet.</p>') +
      '<p><a href="' + escapeHtml(storeLink) + '">Open this store and view current details</a></p></main>' +
      '<footer>Powered by <a href="/">JOVAN</a></footer></body></html>';
    return htmlResponse(res, 200, markup);
  } catch (error) {
    console.error("Could not render public store page:", error.message);
    return htmlResponse(res, 503, "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Store temporarily unavailable | JOVAN</title><h1>Store temporarily unavailable</h1><p>Please try again shortly.</p></html>");
  }
};
