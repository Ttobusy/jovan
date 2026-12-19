"use strict";

const CATEGORIES = {
  fashion: "Fashion",
  "food-and-pastries": "Food & Pastries",
  tech: "Tech",
  "graphic-web-design": "Graphic/Web Design",
  beauty: "Beauty",
  "home-and-living": "Home & Living",
  other: "Other",
};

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

function colorValue(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : "#a64f30";
}

function storeCard(store, category, description) {
  const name = String(store.store_name || "Independent store");
  const storeId = String(store.store_id || "");
  const banner = imageUrl(store.banner_image);
  const logo = imageUrl(store.logo_image);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(function (part) {
    return part.charAt(0);
  }).join("").toUpperCase() || "J";
  const count = Math.max(0, Math.floor(Number(store.listing_count) || 0));
  const storeLink = "/stores/" + encodeURIComponent(storeId);
  const artwork = (banner
    ? '<img class="directory-card-image" src="' + escapeHtml(banner) + '" alt="" loading="lazy" decoding="async">'
    : "") + (logo
    ? '<img class="directory-card-logo" src="' + escapeHtml(logo) + '" alt="" loading="lazy" decoding="async">'
    : '<span class="store-monogram" aria-hidden="true">' + escapeHtml(initials) + "</span>");
  return '<a class="directory-card" href="' + escapeHtml(storeLink) + '" itemscope itemtype="https://schema.org/Store">' +
    '<meta itemprop="url" content="' + escapeHtml("https://jovanon.vercel.app/stores/" + encodeURIComponent(storeId)) + '">' +
    '<div class="directory-card-art" style="--store-tone:' + colorValue(store.store_theme) + '">' +
    artwork + '<span class="store-category-label">' + escapeHtml(category) + '</span>' +
    '<span class="store-open-label" aria-hidden="true">↗</span></div>' +
    '<div class="directory-card-copy"><h3 itemprop="name">' + escapeHtml(name) + '</h3>' +
    '<p itemprop="description">' + escapeHtml(store.store_description || description) + '</p>' +
    '<div class="directory-card-foot"><span>' + count + (count === 1 ? " listing" : " listings") +
    '</span><strong>Explore store ↗</strong></div></div></a>';
}

module.exports = async function handler(req, res) {
  const slug = String(req.query && req.query.slug || "");
  const category = CATEGORIES[slug];
  function respond(status, body) {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", status === 200 ? "public, s-maxage=300, stale-while-revalidate=86400" : "no-store");
    res.end(body);
  }
  if (req.method !== "GET") return respond(405, "<!doctype html><title>Method not allowed</title>");
  if (!category) return respond(404, "<!doctype html><title>Category not found | JOVAN</title><a href=\"/marketplace.html\">Browse JOVAN stores</a>");
  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!projectUrl || !anonKey) return respond(503, "<!doctype html><title>Category unavailable | JOVAN</title><p>Marketplace categories are temporarily unavailable.</p>");
  try {
    const endpoint = new URL("/rest/v1/jovan_public_stores", projectUrl);
    endpoint.searchParams.set("select", "store_id,store_name,store_description,store_category,store_theme,banner_image,logo_image,listing_count");
    endpoint.searchParams.set("store_category", "eq." + category);
    endpoint.searchParams.set("deleted_at", "is.null");
    endpoint.searchParams.set("order", "created_at.desc");
    endpoint.searchParams.set("limit", "200");
    const response = await fetch(endpoint.href, { headers: { apikey: anonKey, Authorization: "Bearer " + anonKey, Accept: "application/json" } });
    if (!response.ok) throw new Error("Could not load category stores.");
    const responseStores = await response.json();
    const stores = Array.isArray(responseStores) ? responseStores : [];
    const title = category + " stores in Nigeria | JOVAN";
    const description = "Browse independent " + category.toLowerCase() + " stores published by JOVAN vendors.";
    const items = stores.map(function (store) {
      return storeCard(store, category, description);
    }).join("");
    const categories = Object.keys(CATEGORIES).map(function (itemSlug) {
      const current = itemSlug === slug;
      return '<a href="/categories/' + itemSlug + '"' + (current ? ' aria-current="page"' : "") + '>' +
        escapeHtml(CATEGORIES[itemSlug]) + '</a>';
    }).join("");
    const canonical = "https://jovanon.vercel.app/categories/" + slug;
    return respond(200, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '"><meta property="og:title" content="' + escapeHtml(title) + '">' +
      '<meta property="og:description" content="' + escapeHtml(description) + '">' +
      '<link rel="icon" type="image/svg+xml" href="/assets/favicon.svg">' +
      '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
      '<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&display=swap&subset=latin" rel="stylesheet">' +
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/theme.css">' +
      '<link rel="stylesheet" href="/css/marketplace.css?v=20261214"><link rel="stylesheet" href="/css/brand-polish.css">' +
      '<link rel="stylesheet" href="/css/category-page.css"></head><body class="marketplace-page category-page">' +
      '<header class="category-header"><a class="category-brand" href="/" aria-label="JOVAN home">JOVAN</a>' +
      '<nav aria-label="Primary navigation"><a href="/">Home</a><a href="/how-it-works.html">How it works</a>' +
      '<a href="/marketplace.html" aria-current="page">Marketplace</a><a href="/support.html">Support</a></nav>' +
      '<a class="category-account-link" href="/auth.html">Log in</a></header><main>' +
      '<section class="marketplace-masthead"><div class="masthead-inner">' +
      '<span class="eyebrow">JOVAN / MARKETPLACE / ' + escapeHtml(category.toUpperCase()) + '</span>' +
      '<h1>Find your next<br><em>favorite ' + escapeHtml(category.toLowerCase()) + ' store.</em></h1>' +
      '<p>Explore independent ' + escapeHtml(category.toLowerCase()) +
      ' shops made by vendors on JOVAN. Open a store to see its products, services, and story.</p>' +
      '<div class="masthead-foot"><span>INDEPENDENT BY NATURE</span><span>' +
      stores.length + ' STORES IN ' + escapeHtml(category.toUpperCase()) + '</span></div></div>' +
      '<div class="masthead-art" aria-hidden="true"><div class="sun-disc"></div><div class="sand-dune dune-back"></div>' +
      '<div class="sand-dune dune-front"></div><span class="art-caption">MADE BY<br>INDEPENDENT<br>MAKERS</span></div></section>' +
      '<section class="directory-section"><div class="directory-heading"><div><span class="eyebrow">BROWSE THE DIRECTORY</span>' +
      '<h2>Discover <em>' + escapeHtml(category) + '</em><br>made by local vendors.</h2></div>' +
      '<span class="store-count">' + stores.length + ' ' +
      (stores.length === 1 ? 'STORE' : 'STORES') + '</span></div>' +
      '<nav class="directory-category-links" aria-label="Browse other categories">' + categories + '</nav>' +
      (items ? '<div class="directory-grid">' + items + '</div>' :
        '<div class="category-empty"><span class="empty-sigil" aria-hidden="true">✳</span>' +
        '<div><h3>No ' + escapeHtml(category.toLowerCase()) + ' stores just yet.</h3>' +
        '<p>Be the first to discover a new shop in this category. You can also explore all confirmed JOVAN stores.</p>' +
        '<a class="button button-primary" href="/auth.html?role=vendor">Create a store <span aria-hidden="true">↗</span></a>' +
        '<a class="category-empty-link" href="/marketplace.html">Browse every store</a></div></div>') +
      '</section><section class="marketplace-vendor-cta"><div><span class="eyebrow">HAVE SOMETHING TO SHARE?</span>' +
      '<h2>Your store belongs<br><em>in this directory.</em></h2></div>' +
      '<a class="button button-light" href="/auth.html?role=vendor">Build your JOVAN store <span aria-hidden="true">↗</span></a>' +
      '</section></main><footer class="site-footer"><a class="brand" href="/">JOVAN</a>' +
      '<span>Independent stores, all in one place.</span><nav aria-label="Footer navigation">' +
      '<a href="/marketplace.html">Marketplace</a><a href="/how-it-works.html">How it works</a>' +
      '<a href="/support.html">Support</a><a href="/privacy.html">Privacy</a></nav><span>© 2026 JOVAN</span></footer></body></html>');
  } catch (error) {
    console.error("Could not render category page:", error.message);
    return respond(503, "<!doctype html><title>Category temporarily unavailable | JOVAN</title><p>Please try again shortly.</p>");
  }
};
