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

function colorValue(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : fallback;
}

function contactUrl(value) {
  try {
    const parsed = new URL(String(value || ""));
    return parsed.protocol === "https:" ? parsed.href : "";
  } catch (_) {
    return "";
  }
}

function publicProductMarkup(product, storeLink) {
  if (!product || !product.name) return "";
  const productImage = imageUrl(product.image);
  const price = product.price == null ? "" : String(product.price);
  const currency = String(product.currency || "NGN");
  const service = product.kind === "service";
  const soldOut = !service && product.stock === 0;
  return '<article class="public-product-card" itemscope itemtype="https://schema.org/Product">' +
    (productImage
      ? '<img class="public-product-image" src="' + escapeHtml(productImage) + '" alt="' + escapeHtml(product.name) + '" width="640" height="480" loading="lazy" itemprop="image">'
      : '<div class="public-product-placeholder" aria-hidden="true">' + escapeHtml(String(product.name).trim().charAt(0).toUpperCase()) + '</div>') +
    '<div class="public-product-copy"><p class="public-product-type">' + (service ? "Bespoke service" : "From the collection") + '</p>' +
    '<h3 itemprop="name">' + escapeHtml(product.name) + '</h3>' +
    (product.description ? '<p itemprop="description">' + escapeHtml(product.description) + '</p>' : "") +
    '<div class="public-product-footer">' +
    (price ? '<span class="public-product-price" itemprop="offers" itemscope itemtype="https://schema.org/Offer"><meta itemprop="priceCurrency" content="' + escapeHtml(currency) + '"><span itemprop="price" content="' + escapeHtml(price) + '">' + escapeHtml(currency) + " " + escapeHtml(price) + '</span></span>' : '<span class="public-product-price">Contact for details</span>') +
    '<a class="public-product-link" href="' + escapeHtml(storeLink) + '">View in store <span aria-hidden="true">↗</span></a>' +
    '</div>' + (soldOut ? '<p class="public-product-stock">Currently unavailable</p>' : "") +
    '</div></article>';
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
    const image = imageUrl(row.banner_image || store.bannerImage);
    const logo = imageUrl(row.logo_image || store.logoImage);
    const products = Array.isArray(store.products) ? store.products.slice(0, 100) : [];
    const storeLink = "/store.html?store=" + encodeURIComponent(storeId) + "#store-products";
    const productMarkup = products.map(function (product) { return publicProductMarkup(product, storeLink); }).join("");
    const portfolio = Array.isArray(store.portfolio) ? store.portfolio.slice(0, 24) : [];
    const portfolioMarkup = portfolio.map(function (piece) {
      if (!piece || !piece.title) return "";
      const pieceImage = imageUrl(piece.image);
      return '<article class="public-work-card">' +
        (pieceImage ? '<img src="' + escapeHtml(pieceImage) + '" alt="' + escapeHtml(piece.title) + '" width="640" height="480" loading="lazy">' : "") +
        '<div><h3>' + escapeHtml(piece.title) + '</h3>' +
        (piece.description ? '<p>' + escapeHtml(piece.description) + '</p>' : "") +
        '</div></article>';
    }).join("");
    const design = store.siteDesign && typeof store.siteDesign === "object" ? store.siteDesign : {};
    const about = String(design.aboutStory || "").trim();
    const contact = contactUrl(store.contact);
    const displayFonts = { "Fraunces": "'Fraunces', Georgia, serif", "DM Sans": "'DM Sans', Arial, sans-serif", "Manrope": "Manrope, Arial, sans-serif", "Georgia": "Georgia, serif" };
    const palette = design.palette && typeof design.palette === "object" ? design.palette : {};
    const displayFont = displayFonts[design.fonts && design.fonts.display] || displayFonts.Fraunces;
    const primary = colorValue(palette.primary || store.theme, "#a64f30");
    const accent = colorValue(palette.accent, "#d7aa5b");
    const background = colorValue(palette.background, "#fffaf2");
    const ink = colorValue(palette.ink, "#302119");
    const designSections = Array.isArray(design.sections) ? design.sections.slice(0, 4) : [];
    const designMarkup = design.brandName || design.heroHeading
      ? '<section class="public-store-story" style="--store-primary:' + primary + ';--store-accent:' + accent + ';--store-background:' + background + ';--store-ink:' + ink + ';--store-display:' + displayFont + '">' +
        '<span class="public-store-eyebrow">THE MAKER’S POINT OF VIEW</span>' +
        '<h2>' + escapeHtml(design.heroHeading || design.brandName || name) + '</h2>' +
        (design.heroSubheading ? '<p>' + escapeHtml(design.heroSubheading) + '</p>' : "") +
        (about ? '<div class="public-store-about"><h3>A note from ' + escapeHtml(design.brandName || name) + '</h3><p>' + escapeHtml(about) + '</p></div>' : "") +
        (designSections.length ? '<div class="public-store-story-grid">' + designSections.map(function (section, index) {
          return '<article><span>0' + (index + 1) + '</span><h3>' + escapeHtml(section && section.title || "Discover") + '</h3><p>' + escapeHtml(section && section.description || "") + '</p></article>';
        }).join("") + '</div>' : "") +
        '</section>'
      : (about ? '<section class="public-store-story"><span class="public-store-eyebrow">A NOTE FROM THE MAKER</span><h2>' + escapeHtml(name) + '</h2><p>' + escapeHtml(about) + '</p></section>' : "");
    const markup = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(name) + " | JOVAN" + '</title><meta name="description" content="' + escapeHtml(description.slice(0, 300)) + '">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '"><meta property="og:type" content="website">' +
      '<meta property="og:title" content="' + escapeHtml(name) + ' | JOVAN"><meta property="og:description" content="' + escapeHtml(description.slice(0, 300)) + '">' +
      (image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : "") +
      '<link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/theme.css"><link rel="stylesheet" href="/css/storefront.css"></head><body class="public-store-page">' +
      '<header class="public-store-header"><a class="public-store-brand" href="/">JOVAN</a><nav aria-label="Store navigation"><a href="/marketplace.html">Marketplace</a><span aria-hidden="true">/</span><span>' + escapeHtml(name) + '</span></nav></header>' +
      '<main class="public-store-main" itemscope itemtype="https://schema.org/Store"><meta itemprop="name" content="' + escapeHtml(name) + '">' +
      '<meta itemprop="description" content="' + escapeHtml(description) + '">' +
      '<a class="public-store-back" href="/marketplace.html">← Back to the marketplace</a>' +
      '<section class="public-store-hero" style="--store-tone:' + colorValue(store.theme, "#a64f30") + '">' +
      (image ? '<img class="public-store-hero-image" src="' + escapeHtml(image) + '" alt="" width="1600" height="800" fetchpriority="high">' : '<div class="public-store-hero-image public-store-hero-placeholder" aria-hidden="true"></div>') +
      '<div class="public-store-hero-shade"></div><div class="public-store-hero-content">' +
      '<div class="public-store-mark">' + (logo ? '<img src="' + escapeHtml(logo) + '" alt="">' : '<span aria-hidden="true">' + escapeHtml(name.trim().charAt(0).toUpperCase()) + '</span>') + '</div>' +
      '<span class="public-store-eyebrow">' + escapeHtml(row.store_category || store.category || "Independent business") + ' · INDEPENDENT ON JOVAN</span>' +
      '<h1>' + escapeHtml(name) + '</h1><p>' + escapeHtml(description) + '</p>' +
      '<div class="public-store-actions"><a class="public-store-button public-store-button-light" href="' + escapeHtml(storeLink) + '">Explore the collection <span aria-hidden="true">↗</span></a>' +
      (contact ? '<a class="public-store-button public-store-button-outline" href="' + escapeHtml(contact) + '" target="_blank" rel="noopener noreferrer">Contact the maker</a>' : "") + '</div>' +
      '</div></section>' +
      '<div class="public-store-meta"><span>' + products.length + (products.length === 1 ? ' listed piece' : ' listed pieces') + '</span><a href="' + escapeHtml(storeLink) + '">Enter interactive store ↓</a></div>' +
      (designMarkup ? designMarkup : "") +
      '<section class="public-store-section" id="store-products"><div class="public-store-section-heading"><div><span class="public-store-eyebrow">THE COLLECTION</span><h2>Made by ' + escapeHtml(name) + '</h2></div><p>Browse current products and services, with details provided by the maker.</p></div>' +
      (productMarkup ? '<div class="public-product-grid">' + productMarkup + '</div>' : '<p class="public-store-empty">This maker has not published any products or services yet. Check back soon.</p>') +
      '<a class="public-store-text-link" href="' + escapeHtml(storeLink) + '">Continue to the interactive store <span aria-hidden="true">↗</span></a></section>' +
      (portfolioMarkup ? '<section class="public-store-section public-store-work"><div class="public-store-section-heading"><div><span class="public-store-eyebrow">A CLOSER LOOK</span><h2>Selected work</h2></div><p>A few projects and services from this maker.</p></div><div class="public-work-grid">' + portfolioMarkup + '</div></section>' : "") +
      '</main><footer class="public-store-footer"><a class="public-store-brand" href="/">JOVAN</a><span>An independent store, made with care.</span><a href="/marketplace.html">Discover more makers ↗</a></footer></body></html>';
    return htmlResponse(res, 200, markup);
  } catch (error) {
    console.error("Could not render public store page:", error.message);
    return htmlResponse(res, 503, "<!doctype html><html lang=\"en\"><meta charset=\"utf-8\"><title>Store temporarily unavailable | JOVAN</title><h1>Store temporarily unavailable</h1><p>Please try again shortly.</p></html>");
  }
};

module.exports._test = { escapeHtml, imageUrl, publicProductMarkup, colorValue, contactUrl };
