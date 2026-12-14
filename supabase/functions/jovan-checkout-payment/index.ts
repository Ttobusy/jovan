import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set([
  "https://jovanon.vercel.app",
  ...(Deno.env.get("JOVAN_ALLOWED_ORIGINS") || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
]);

function headersFor(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (origin && allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function respond(body: Record<string, unknown>, origin: string | null, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: headersFor(origin) });
}

type CheckoutItemRequest = {
  product_id?: unknown;
  quantity?: unknown;
};

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return respond({ error: "This site is not allowed to use checkout." }, origin, 403);
  if (request.method === "OPTIONS") return new Response("ok", { headers: headersFor(origin) });
  if (request.method !== "POST") return respond({ error: "Use POST to request checkout details." }, origin, 405);

  const authorization = request.headers.get("Authorization") || "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "");
  if (!accessToken) return respond({ error: "Sign in before starting checkout." }, origin, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return respond({ error: "Secure checkout is not configured on the server." }, origin, 503);
  }

  let payload: { store_id?: unknown; items?: CheckoutItemRequest[] };
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 8192) return respond({ error: "Checkout request is too large." }, origin, 413);
    payload = JSON.parse(rawBody);
  } catch {
    return respond({ error: "The checkout request must contain valid JSON." }, origin, 400);
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return respond({ error: "The checkout request must be a JSON object." }, origin, 400);
  }
  const storeId = typeof payload.store_id === "string" ? payload.store_id.trim() : "";
  if (!storeId || storeId.length > 120 || !Array.isArray(payload.items) || !payload.items.length || payload.items.length > 30) {
    return respond({ error: "Choose an available store and one or more products." }, origin, 400);
  }

  const requestedItems = new Map<string, number>();
  for (const item of payload.items) {
    const productId = typeof item?.product_id === "string" ? item.product_id.trim() : "";
    const quantity = Number(item?.quantity);
    if (!productId || productId.length > 120 || !Number.isInteger(quantity) || quantity < 1 || quantity > 99 ||
      requestedItems.has(productId)) {
      return respond({ error: "The product list or quantities are invalid." }, origin, 400);
    }
    requestedItems.set(productId, quantity);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const userResult = await userClient.auth.getUser(accessToken);
  if (userResult.error || !userResult.data.user) return respond({ error: "Your sign-in session is invalid. Log in and try again." }, origin, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const storeResult = await admin.from("jovan_public_stores")
    .select("store_id,owner_id,store_data,deleted_at")
    .eq("store_id", storeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (storeResult.error) {
    console.error("Could not verify the checkout store:", storeResult.error.message);
    return respond({ error: "Could not verify this store. Try checkout again shortly." }, origin, 503);
  }
  const storeData = storeResult.data?.store_data;
  if (!storeResult.data || !storeResult.data.owner_id || !storeData || typeof storeData !== "object") {
    return respond({ error: "This store is not available for checkout." }, origin, 404);
  }

  const products = Array.isArray(storeData.products) ? storeData.products : [];
  const verifiedItems: Array<{ product_id: string; name: string; price: number; currency: string; quantity: number }> = [];
  for (const [productId, quantity] of requestedItems.entries()) {
    const product = products.find((entry: Record<string, unknown>) => entry && entry.id === productId);
    if (!product || product.kind === "service") return respond({ error: "A selected product is no longer available." }, origin, 409);
    const price = Number(product.price);
    const currency = String(product.currency || "NGN").toUpperCase();
    const stock = product.stock == null ? null : Number(product.stock);
    if (!Number.isFinite(price) || price < 0 || currency !== "NGN" ||
      (stock !== null && (!Number.isInteger(stock) || stock < quantity))) {
      return respond({ error: "A selected product is not available at checkout. Refresh your cart and try again." }, origin, 409);
    }
    verifiedItems.push({
      product_id: productId,
      name: String(product.name || "Product").slice(0, 160),
      price,
      currency,
      quantity,
    });
  }

  const rateLimit = await admin.rpc("jovan_record_checkout_payment_access", {
    p_customer_id: userResult.data.user.id,
    p_store_id: storeId,
  });
  if (rateLimit.error) {
    console.error("Could not enforce checkout payment-detail limits:", rateLimit.error.message);
    return respond({ error: "Secure checkout is temporarily unavailable. Try again shortly." }, origin, 503);
  }
  if (rateLimit.data !== true) return respond({ error: "Too many checkout attempts. Try again later." }, origin, 429);

  const paymentResult = await admin.from("jovan_store_payment_details")
    .select("bank_name,account_name,account_number,vendor_email")
    .eq("store_id", storeId)
    .eq("owner_id", storeResult.data.owner_id)
    .maybeSingle();
  if (paymentResult.error) {
    console.error("Could not load checkout payment details:", paymentResult.error.message);
    return respond({ error: "Could not load the vendor's checkout details. Try again shortly." }, origin, 503);
  }
  const payment = paymentResult.data;
  if (!payment || !payment.bank_name || !payment.account_name || !payment.account_number) {
    return respond({ error: "This vendor has not added complete bank-transfer details." }, origin, 409);
  }

  return respond({
    payment: {
      bank_name: payment.bank_name,
      account_name: payment.account_name,
      account_number: payment.account_number,
      vendor_email: payment.vendor_email || "",
    },
    items: verifiedItems,
  }, origin);
});
