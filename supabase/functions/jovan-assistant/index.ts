const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function storefrontFromPrompt(prompt: string) {
  const firstSentence = prompt.split(/[.!?]/)[0].trim();
  const title = (firstSentence || prompt).slice(0, 70);
  const isFood = /cake|food|pastry|bakery|restaurant|coffee/i.test(prompt);
  const isTech = /tech|digital|software|design|web/i.test(prompt);
  const theme = isFood ? "#805b43" : isTech ? "#55412e" : "#9b4e2c";
  const sections = [
    { title: "Our story", description: "Meet the people and ideas behind " + title + "." },
    { title: "What we offer", description: prompt.slice(0, 160) },
    { title: "Get in touch", description: "Tell us what you have in mind and start a conversation." },
  ];
  return {
    title,
    tagline: isFood ? "A little something lovely" : isTech ? "Thoughtfully made for modern life" : "Made with intention",
    description: prompt.slice(0, 500),
    theme,
    sections,
  };
}

function answerQuestion(question: string, role: string) {
  const query = question.toLowerCase();
  if (/storefront|website|ai studio|ai store/.test(query) ||
    (/publish|edit|revise/.test(query) && /design|website/.test(query))) {
    return "Sign in, enter a description in AI Studio, and choose Generate storefront. The preview uses your prompt and public vendor profile. Vendors can publish it to their store and return to edit it in AI Studio or Dashboard → Store builder.";
  }
  if (/bank|account number|payment|checkout/.test(query)) {
    return "Vendors manage bank name, account name, and account number in Dashboard → Store builder. These details are kept out of the public storefront and shown only during checkout. A cart contains products from one vendor at a time. Customers pay that vendor directly and must complete the current vendor’s payment before adding another vendor’s products. JOVAN does not verify bank transfers or collect card payments.";
  }
  if (/sign up|signup|register|create account|become a vendor|vendor account|customer account/.test(query)) {
    return "Choose Customer or Online Vendor when signing up. Vendors manage a public store, listings, orders, inquiries, broadcasts, and portfolios. Customers can browse stores, save items, place orders, and request service quotes.";
  }
  if (/login|log in|sign in|password/.test(query)) {
    return "Sign in with the email or phone number and password registered to your JOVAN account. Never share your password with a vendor or in a chat.";
  }
  if (/order|track|delivery|shipping/.test(query)) {
    return role === "vendor"
      ? "Your private order inbox is in Dashboard → Orders. Update order status there; customers can see updates in Dashboard → My orders."
      : "Customers can track orders in Dashboard → My orders. Vendors update statuses from their private Dashboard → Orders inbox. Contact the store owner about delivery arrangements.";
  }
  if (/refund|return|cancel|exchange/.test(query)) {
    return "JOVAN does not process or guarantee refunds, returns, or exchanges. Check the store's published policies and contact the vendor directly.";
  }
  if (/product|service|listing|stock|catalog/.test(query)) {
    return "Vendors manage products and bespoke services in Dashboard → Products & services. Customers can order products or request a quote for a service.";
  }
  if (/portfolio|quote|bespoke|custom/.test(query)) {
    return "Vendors add projects in Dashboard → Portfolio and bespoke offers in Dashboard → Products & services. Customers can open a store and request a quote.";
  }
  if (/broadcast|promotion|announcement|update/.test(query)) {
    return "Vendors can publish updates from Dashboard → Broadcasts. Customers following the store can receive an in-app notification.";
  }
  if (/store name|store profile|business name|polic|logo|banner|artwork|edit.*store/.test(query)) {
    return "Vendors can edit the store name, category, description, contact link, policies, cover, and logo in Dashboard → Store builder.";
  }
  if (/wishlist|favorite|favourite|save for later/.test(query)) {
    return "Use the heart button on a product or portfolio piece to save it. Open Wishlist from the header or your dashboard. Sign in so saved items are associated with your account.";
  }
  if (/search|filter|category|marketplace|browse|find a store/.test(query)) {
    return "In Marketplace, search by store, maker, or idea and use the category filter. Select a store card for a preview, then choose Step inside to open the full store.";
  }
  if (/notification|bell|alert/.test(query)) {
    return "The bell in the header opens JOVAN notifications. Customers receive order and followed-store updates; vendors receive order and inquiry notices.";
  }
  if (/what is jovan|how does jovan work|about jovan/.test(query)) {
    return "JOVAN connects independent vendors with customers. Customers browse stores, save items, follow vendors, order products, and request bespoke quotes. Vendors manage listings, portfolios, broadcasts, inquiries, and orders from their dashboard.";
  }
  return "I can help with JOVAN accounts, marketplace browsing, vendor stores, products and services, orders, quotes, notifications, checkout, and the storefront builder. Ask about one of these features and I’ll give you the steps.";
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Use POST to ask JOVAN." }, 405);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "The request body must be valid JSON." }, 400);
  }

  const mode = body.mode === "storefront" ? "storefront" : "answer";
  const input = String(mode === "storefront" ? body.prompt || "" : body.question || "").trim();
  if (!input || input.length > 2000) {
    return jsonResponse({ error: "Enter a request between 1 and 2,000 characters." }, 400);
  }

  if (mode === "storefront") {
    return jsonResponse({ storefront: storefrontFromPrompt(input) });
  }
  const role = body.role === "vendor" ? "vendor" : body.role === "customer" ? "customer" : "visitor";
  return jsonResponse({ answer: answerQuestion(input, role) });
});
