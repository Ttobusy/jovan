"use strict";

const STATIC_PAGES = [
  "", "how-it-works.html", "marketplace.html", "pricing.html", "ai-studio.html",
  "buyer-protection.html", "terms.html", "privacy.html", "refunds.html",
  "vendor-agreement.html", "acceptable-use.html",
];
const CATEGORY_SLUGS = [
  "fashion", "food-and-pastries", "tech", "graphic-web-design",
  "beauty", "home-and-living", "other",
];

function xml(value) {
  return String(value || "").replace(/[<>&'"]/g, function (char) {
    return { "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[char];
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }
  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!projectUrl || !anonKey) {
    res.statusCode = 503;
    res.setHeader("Cache-Control", "no-store");
    res.end("Store sitemap is not configured.");
    return;
  }
  try {
    const ids = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const endpoint = new URL("/rest/v1/jovan_public_stores", projectUrl);
      endpoint.searchParams.set("select", "store_id");
      endpoint.searchParams.set("deleted_at", "is.null");
      endpoint.searchParams.set("order", "created_at.desc");
      const response = await fetch(endpoint.href, {
        headers: {
          apikey: anonKey,
          Authorization: "Bearer " + anonKey,
          Range: offset + "-" + (offset + 999),
        },
      });
      if (!response.ok) throw new Error("Store directory request failed.");
      const rows = await response.json();
      (Array.isArray(rows) ? rows : []).forEach(function (row) { if (row.store_id) ids.push(String(row.store_id)); });
      if (!Array.isArray(rows) || rows.length < 1000) break;
    }
    const urls = STATIC_PAGES.map(function (page) {
      return "<url><loc>" + xml("https://jovanon.vercel.app/" + page) + "</loc></url>";
    }).concat(CATEGORY_SLUGS.map(function (slug) {
      return "<url><loc>" + xml("https://jovanon.vercel.app/categories/" + slug) + "</loc></url>";
    }).concat(ids.map(function (id) {
      return "<url><loc>" + xml("https://jovanon.vercel.app/stores/" + encodeURIComponent(id)) + "</loc></url>";
    })));
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.end('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + urls.join("") + "</urlset>");
  } catch (error) {
    console.error("Could not generate JOVAN sitemap:", error.message);
    res.statusCode = 503;
    res.setHeader("Cache-Control", "no-store");
    res.end("Sitemap temporarily unavailable.");
  }
};
