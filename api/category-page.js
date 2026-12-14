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
    endpoint.searchParams.set("select", "store_id,store_name,store_description,store_category");
    endpoint.searchParams.set("store_category", "eq." + category);
    endpoint.searchParams.set("deleted_at", "is.null");
    endpoint.searchParams.set("order", "created_at.desc");
    endpoint.searchParams.set("limit", "200");
    const response = await fetch(endpoint.href, { headers: { apikey: anonKey, Authorization: "Bearer " + anonKey } });
    if (!response.ok) throw new Error("Could not load category stores.");
    const stores = await response.json();
    const title = category + " stores in Nigeria | JOVAN";
    const description = "Browse independent " + category.toLowerCase() + " stores published by JOVAN vendors.";
    const items = (Array.isArray(stores) ? stores : []).map(function (store) {
      const link = "/stores/" + encodeURIComponent(store.store_id);
      return '<li itemscope itemtype="https://schema.org/Store"><a itemprop="url" href="' + escapeHtml(link) + '"><strong itemprop="name">' +
        escapeHtml(store.store_name || "Independent store") + '</strong></a><p itemprop="description">' +
        escapeHtml(store.store_description || description) + '</p></li>';
    }).join("");
    const canonical = "https://jovanon.vercel.app/categories/" + slug;
    return respond(200, '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>' + escapeHtml(title) + '</title><meta name="description" content="' + escapeHtml(description) + '">' +
      '<link rel="canonical" href="' + escapeHtml(canonical) + '"><meta property="og:title" content="' + escapeHtml(title) + '">' +
      '<meta property="og:description" content="' + escapeHtml(description) + '"><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/theme.css"></head><body>' +
      '<header><a href="/">JOVAN</a> / <a href="/marketplace.html">Marketplace</a></header><main><p>JOVAN / CATEGORY</p><h1>' +
      escapeHtml(category) + ' stores</h1><p>' + escapeHtml(description) + '</p>' +
      (items ? '<ul>' + items + '</ul>' : '<p>No stores are published in this category yet.</p>') +
      '<p><a href="/auth.html?role=vendor">Open a vendor store ↗</a></p></main><footer>Powered by <a href="/">JOVAN</a></footer></body></html>');
  } catch (error) {
    console.error("Could not render category page:", error.message);
    return respond(503, "<!doctype html><title>Category temporarily unavailable | JOVAN</title><p>Please try again shortly.</p>");
  }
};
