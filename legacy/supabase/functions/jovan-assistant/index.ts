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

function answerQuestion(question: string) {
  const query = question.toLowerCase();
  if (/storefront|website|ai studio|ai store/.test(query) ||
    (/publish|edit|revise/.test(query) && /design|website/.test(query))) {
    return "Sign in as a vendor, enter a description in AI Studio, and choose Generate storefront. You can refine the design and publish it there. Customer and vendor dashboards are being rebuilt, so store-profile and product-listing tools are temporarily unavailable.";
  }
  if (/bank|account number|payment|checkout/.test(query)) {
    return "Do not share bank details in chat. Vendor payment and payout settings are temporarily unavailable while the dashboards are rebuilt. Checkout availability depends on the store and enabled payment methods; keep your payment reference and use the Support page for payment guidance.";
  }
  if (/sign up|signup|register|create account|become a vendor|vendor account|customer account/.test(query)) {
    return "Choose Customer or Online Vendor when signing up. Customers can browse public stores and use available marketplace features. Vendors can create and publish storefront designs in AI Studio; customer and vendor dashboard tools for listings, orders, inquiries, and payouts are temporarily unavailable.";
  }
  if (/login|log in|sign in|password/.test(query)) {
    return "Sign in with the email or phone number and password registered to your JOVAN account. Never share your password with a vendor or in a chat.";
  }
  if (/order|track|delivery|shipping/.test(query)) {
    return "Customer and vendor order-management dashboards are temporarily unavailable. Keep your payment reference, check the Support page for payment guidance, and contact the store through its public contact link for delivery questions.";
  }
  if (/refund|return|cancel|exchange/.test(query)) {
    return "JOVAN does not process or guarantee refunds, returns, or exchanges. Check the store's published policies and contact the vendor directly.";
  }
  if (/product|service|listing|stock|catalog/.test(query)) {
    return "Existing public storefronts remain browseable, but vendors cannot currently create or manage product and service listings because the vendor dashboard is being rebuilt.";
  }
  if (/portfolio|quote|bespoke|custom/.test(query)) {
    return "Vendors cannot currently manage portfolio listings while the dashboard is being rebuilt. Customers can browse published storefront information and use a store's public contact link for custom requests.";
  }
  if (/broadcast|promotion|announcement|update/.test(query)) {
    return "Vendor broadcast and promotion tools are temporarily unavailable while the dashboard is being rebuilt. The site header still shows any JOVAN notifications available to your account.";
  }
  if (/store name|store profile|business name|polic|logo|banner|artwork|edit.*store/.test(query)) {
    return "AI Studio can edit a vendor storefront's generated design. Store profile settings such as business details, policies, contact information, and logo management are temporarily unavailable while the vendor dashboard is being rebuilt.";
  }
  if (/wishlist|favorite|favourite|save for later/.test(query)) {
    return "Use the heart button to save an item in this browser. The saved-items list is temporarily unavailable while the customer dashboard is being rebuilt; saved data has not been deleted.";
  }
  if (/search|filter|category|marketplace|browse|find a store/.test(query)) {
    return "In Marketplace, search by store, maker, or idea and use the category filter. Select a store card for a preview, then choose Step inside to open the full store.";
  }
  if (/notification|bell|alert/.test(query)) {
    return "The bell in the header opens JOVAN notifications available to your account. Customer and vendor dashboard views for managing orders and inquiries are temporarily unavailable.";
  }
  if (/what is jovan|how does jovan work|about jovan/.test(query)) {
    return "JOVAN connects independent vendors with customers through public storefronts, marketplace browsing, AI Studio, and checkout when enabled. The customer and vendor dashboard interfaces are being rebuilt; AI Studio can still create, edit, and publish storefront designs.";
  }
  return "I can help with JOVAN accounts, marketplace browsing, AI Studio, published stores, and available checkout features. Customer and vendor dashboard tools are temporarily unavailable while replacement workspaces are being built.";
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
  return jsonResponse({ answer: answerQuestion(input) });
});
