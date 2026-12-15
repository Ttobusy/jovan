"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { vendorMfaSatisfied } = require("../lib/payments");
const { originAllowed } = require("../lib/payments");
const renderStorePage = require("../api/store-page");
const renderCategoryPage = require("../api/category-page");

function responseMock() {
  return {
    headers: {},
    setHeader: function (name, value) { this.headers[name] = value; },
    end: function (body) { this.body = body; },
  };
}

test("vendor API MFA guard requires AAL2 only when a verified TOTP exists", function () {
  const verified = [{ factor_type: "totp", status: "verified" }];
  const pending = [{ factor_type: "totp", status: "unverified" }];
  assert.equal(vendorMfaSatisfied([], "aal1"), true);
  assert.equal(vendorMfaSatisfied(pending, "aal1"), true);
  assert.equal(vendorMfaSatisfied(verified, "aal1"), false);
  assert.equal(vendorMfaSatisfied(verified, "aal2"), true);
});

test("account APIs allow canonical and JOVAN Vercel origins only", function () {
  assert.equal(originAllowed({ headers: { origin: "https://jovanon.vercel.app" } }), true);
  assert.equal(originAllowed({ headers: { origin: "https://jovanon-abc123.vercel.app" } }), true);
  assert.equal(originAllowed({ headers: { origin: "https://example.test" } }), false);
  assert.equal(originAllowed({ headers: { origin: "http://jovanon.vercel.app" } }), false);
});

test("server-rendered store pages escape vendor text and omit payment secrets", async function () {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  const previousFetch = global.fetch;
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  global.fetch = async function () {
    return {
      ok: true,
      json: async function () {
        return [{
          store_id: "vendor-1-store",
          store_name: '<img src=x onerror="alert(1)">',
          store_category: "Fashion",
          store_description: "A vendor store",
          store_data: {
            products: [{ name: "<script>alert(1)</script>", price: 2500, currency: "NGN" }],
            paymentDetails: { accountNumber: "1234567890" },
          },
        }];
      },
    };
  };
  try {
    const res = responseMock();
    await renderStorePage({ method: "GET", query: { storeId: "vendor-1-store" } }, res);
    assert.equal(res.statusCode, 200);
    assert.match(res.headers["Content-Type"], /text\/html/);
    assert.match(res.body, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
    assert.match(res.body, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(res.body, /1234567890/);
    assert.match(res.body, /rel="canonical"/);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
  }
});

test("category renderer rejects unknown category slugs before querying data", async function () {
  const previousFetch = global.fetch;
  global.fetch = async function () { throw new Error("Unexpected category query"); };
  try {
    const res = responseMock();
    await renderCategoryPage({ method: "GET", query: { slug: "unknown" } }, res);
    assert.equal(res.statusCode, 404);
    assert.match(res.body, /Category not found/);
  } finally {
    global.fetch = previousFetch;
  }
});

test("category renderer shows matching stores as marketplace cards and handles an empty category", async function () {
  const previousUrl = process.env.SUPABASE_URL;
  const previousKey = process.env.SUPABASE_ANON_KEY;
  const previousFetch = global.fetch;
  const requests = [];
  process.env.SUPABASE_URL = "https://project.supabase.co";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  global.fetch = async function (url) {
    requests.push(new URL(url));
    return {
      ok: true,
      json: async function () {
        return requests.length === 1 ? [{
          store_id: "fashion-store",
          store_name: "<script>unsafe</script>",
          store_description: "Independent fashion made locally.",
          store_category: "Fashion",
          store_theme: "#123456",
          banner_image: "https://images.example.test/fashion.jpg",
          logo_image: "javascript:alert(1)",
          listing_count: 2,
        }] : [];
      },
    };
  };
  try {
    const fashion = responseMock();
    await renderCategoryPage({ method: "GET", query: { slug: "fashion" } }, fashion);
    assert.equal(fashion.statusCode, 200);
    assert.equal(requests[0].searchParams.get("store_category"), "eq.Fashion");
    assert.equal(requests[0].searchParams.get("deleted_at"), "is.null");
    assert.match(fashion.body, /class="directory-grid"/);
    assert.match(fashion.body, /href="\/stores\/fashion-store"/);
    assert.match(fashion.body, /&lt;script&gt;unsafe&lt;\/script&gt;/);
    assert.match(fashion.body, /directory-card-image" src="https:\/\/images\.example\.test\/fashion\.jpg"/);
    assert.doesNotMatch(fashion.body, /javascript:alert\(1\)/);
    assert.match(fashion.body, /aria-current="page">Fashion/);
    assert.match(fashion.body, /2 listings/);

    const beauty = responseMock();
    await renderCategoryPage({ method: "GET", query: { slug: "beauty" } }, beauty);
    assert.equal(requests[1].searchParams.get("store_category"), "eq.Beauty");
    assert.match(beauty.body, /No beauty stores just yet/);
    assert.match(beauty.body, /Browse every store/);
    assert.doesNotMatch(beauty.body, /class="directory-card"/);
  } finally {
    global.fetch = previousFetch;
    if (previousUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.SUPABASE_ANON_KEY;
    else process.env.SUPABASE_ANON_KEY = previousKey;
  }
});
