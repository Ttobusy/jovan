(function () {
  "use strict";
  const J = window.Jovan;
  let supportAnswersPromise = null;
  let supportMatcherPromise = null;
  async function findSupportAnswer(text, user) {
    if (!supportAnswersPromise) {
      supportAnswersPromise = fetch(new URL("/support.html", location.origin).href, {
        credentials: "same-origin",
        headers: { Accept: "text/html" },
      }).then(function (response) {
        if (!response.ok) throw new Error("Could not load the JOVAN support guide.");
        return response.text();
      }).then(function (html) {
        const page = new DOMParser().parseFromString(html, "text/html");
        return Array.from(page.querySelectorAll("[data-faq-item]")).map(function (item, index) {
          const section = item.closest("[data-faq-category]");
          const summary = item.querySelector("summary");
          return {
            id: item.id || "support-answer-" + (index + 1),
            question: summary ? summary.textContent.trim() : "",
            category: section && section.querySelector("h2") ? section.querySelector("h2").textContent.trim() : "",
            text: Array.from(item.querySelectorAll("p")).map(function (paragraph) {
              return paragraph.textContent.replace(/\s+/g, " ").trim();
            }).filter(Boolean).join(" "),
          };
        }).filter(function (answer) { return answer.question && answer.text; });
      }).catch(function (error) {
        supportAnswersPromise = null;
        throw error;
      });
    }
    if (!supportMatcherPromise) {
      supportMatcherPromise = import(new URL("/js/support-knowledge.mjs", location.origin).href)
        .catch(function (error) {
          supportMatcherPromise = null;
          throw error;
        });
    }
    const results = await Promise.all([supportAnswersPromise, supportMatcherPromise]);
    const answer = results[1].matchSupportAnswer(text, results[0], user && user.role);
    if (!answer) return null;
    return {
      text: answer.text,
      source: {
        href: "/support.html#" + encodeURIComponent(answer.id),
        label: "Read support answer: " + answer.question,
      },
    };
  }
  async function reply(text, user) {
    const query = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    const has = function () { return Array.prototype.slice.call(arguments).some(function (word) { return query.indexOf(word) >= 0; }); };
    try {
      const supportAnswer = await findSupportAnswer(text, user);
      if (supportAnswer) return supportAnswer;
    } catch (error) {
      console.error("Could not search JOVAN's support answers:", error);
    }
    if (has("free studio", "pro studio", "featured studio", "studio plus", "generation limit", "monthly generations", "daily actions", "ai allowance", "ai studio plan", "ai studio pricing", "ai studio price", "ai studio cost", "how much is ai studio", "how much does ai studio cost", "ai generations", "how many generations", "generation allowance", "how many tokens", "ai studio tokens", "200 tokens", "200 per day")) {
      return "Free Studio includes 3 AI actions per month. Studio Plus costs ₦9,500 for one month and includes 200 AI actions per UTC day; this means questions, storefront drafts or revisions, product-copy requests, and captions, not 200 underlying model tokens. To purchase, sign in as a vendor and open ai-studio-payment.html to see the OPay transfer details. Submit your transfer reference; an authorized JOVAN administrator must verify the payment before access starts. The plan does not auto-renew. Existing confirmed Pro access remains at its recorded limit and expiry. See Pricing for details.";
    }
    if (has("create a storefront", "make a store", "generate a store", "build a website", "create a website", "make a website", "generate storefront")) {
      return "Sign in to your vendor account, choose one of the 10 business templates, and describe your business in AI Studio. The builder asks two or three follow-up questions, creates an editable storefront draft, and lets you refine text, colors, fonts, and layout before publishing. Each completed AI request uses one action from your daily paid or monthly free allowance.";
    }
    if (has("dashboard", "workspace")) {
      return "After you confirm your email and sign in, vendors open the vendor Dashboard to manage their store, products, orders, payments, and account. Customers open My account to review eligible orders, saved stores, profile details, and payment preferences.";
    }
    if (has("set up my store", "store setup", "start a store", "new vendor store", "create my store")) {
      return "Create or sign in to a vendor account, then use AI Studio to draft, edit, and publish a storefront design. Open your vendor dashboard to manage the live store profile, products, orders, promotions, payouts, and account security.";
    }
    if (has("storefront builder", "ai store", "ai studio", "storefront", "generated website") ||
      has("publish", "edit", "revise", "change") && has("design", "website")) {
      return "To build a storefront, sign in as a vendor, select a template, and describe the business in AI Studio. Answer the follow-up questions, then refine the generated brand name, colors, fonts, page copy, and sections in the live preview. Review the policy drafts before publishing. The structured design is saved to your vendor store and can be edited in AI Studio or through your vendor dashboard. AI Studio does not publish executable HTML.";
    }
    if (has("trial", "12 days", "12 day", "vendor pricing", "vendor plan", "25%", "40,000", "40000", "commission", "subscription", "keep my store live", "keep store live")) {
      return "There is no monthly vendor fee. JOVAN deducts a category-based commission from each successful, verified Paystack sale, starting with the first sale. The 12-day setup window does not waive commission. Paystack's processing fee is separate, and buyers pay no JOVAN surcharge. If JOVAN separately confirms a manual commission is due, vendors can send it to OPay account 8144438584 and email the receipt and reference to support@jovan.app. Do not pay a commission already deducted from a Paystack payout. See Pricing or Terms for the category schedule.";
    }
    if (has("different", "compare", "shopify", "jumia", "selar", "instagram", "whatsapp") && has("jovan", "store", "marketplace", "selling")) {
      return "JOVAN works alongside the channels where customers already find you: it gives your business an editable storefront, marketplace listing, and a vendor workspace for orders, listings, payouts, and performance. JOVAN orders use verified Paystack checkout so payment and commission are recorded together. Sales arranged outside JOVAN cannot be detected or assessed by the website. Compare current features and prices directly with other platforms before choosing.";
    }
    if (has("jumia") && has("commission", "fee", "fees", "rate", "percentage")) {
      return "Jumia Nigeria's published 2026 seller commission schedule varies by category, from 7% to 22%, and Jumia states that its rates include VAT. JOVAN benchmarks its product-category commission schedule against those published percentages. Jumia's separate shipping contributions relate to its fulfillment services; JOVAN does not add those shipping charges. Jumia's VAT statement does not determine JOVAN's tax treatment. See JOVAN Pricing and Jumia's official VendorHub schedule for current details.";
    }
    if (has("bank", "account number", "payment detail", "checkout", "pay for", "payment")) {
      return user && user.role === "vendor"
        ? "For a vendor payout account, sign in and open your dashboard menu → Payment Methods → Verified payout account. Choose your bank, enter the 10-digit account number, then select Verify & save payout account. Paystack checks the account name; the dashboard shows the bank, account name, and last four digits after saving. JOVAN's OPay account is only for a commission JOVAN separately confirms is due, not vendor payouts."
        : "For a JOVAN order, choose Paystack and enter payment details only on Paystack's secure hosted checkout page. JOVAN does not store your card details. A direct transfer is arranged with the vendor outside JOVAN and is not verified or recorded as a paid order.";
    }
    if (has("customer", "buyer") && has("sign up", "signup", "register", "create account")) {
      return "When creating a customer account, choose a preferred payment method: Paystack (recommended) or contacting the vendor about a direct transfer. Paystack is safer because JOVAN verifies its payment before recording an order. A direct transfer is arranged outside JOVAN and is not recorded or covered by JOVAN order support. You can change the method for an individual cart before continuing.";
    }
    if (has("sign up", "signup", "register", "create account", "vendor account", "customer account", "become a vendor", "role")) {
      return "Choose Online Vendor on the sign-up page, enter your business details, and accept the vendor fee terms. Confirm your email if requested, then sign in; JOVAN takes you to Dashboard to complete your draft storefront and publish it. There is no monthly listing fee; category-based commission applies to successful, verified Paystack sales from the first order.";
    }
    if (has("delete my account", "delete account", "close my account", "remove my account")) {
      return "Sign in to your vendor account, open Dashboard → Account, enter your current password, and type DELETE. Pending payments, payouts, or disputes must be resolved first. Payment and order records may be retained for accounting, refunds, disputes, or legal obligations. See Support for details.";
    }
    if (has("password", "log in", "login", "sign in", "locked out", "forgot")) {
      return "Use the same email or phone number and password you registered with, and make sure you select the correct account. If sign-in still fails, contact the JOVAN site administrator for help. Never share your password with a vendor or in a chat.";
    }
    if (has("search", "filter", "category", "find a store", "browse", "marketplace")) {
      return "In Marketplace, search by store, maker, or idea and use the category filter to narrow results. Select a store card to open the vendor's storefront directly, where each product shows its name, price, and verified review summary when available. You can follow stores and save products or portfolio pieces when signed in.";
    }
    if (has("wishlist", "favorite", "favourite", "save for later", "saved item")) {
      return "Sign in and open My account → Wishlist to review saved products and maker work. Your saved items are stored in this browser.";
    }
    if (has("track", "my order", "order status", "delivery", "shipping", "order")) {
      return "Sign in and open My account → My orders to review eligible JOVAN Paystack orders. Keep your payment reference and contact Support or the vendor's public contact link if you need help. Do not pay again while a payment is still processing. Payments made directly to a vendor outside JOVAN are not recorded as JOVAN orders.";
    }
    if (has("write a review", "leave a review", "review a product", "rate a product", "product review")) {
      return "After a Paystack order is marked delivered or released, sign in and open My account → My orders. Choose a purchased product, select a 1–5 star rating, and submit one verified review for that product. Reviews are available only when that vendor has enabled reviews for the listing.";
    }
    if (has("product", "service", "listing", "restock", "catalog", "stock")) {
      return "Vendors can create and edit product or service listings from the Products & services section of the vendor dashboard. AI Studio can also help draft product descriptions; review all generated details before publishing.";
    }
    if (has("quote", "bespoke", "custom", "portfolio", "project")) {
      return "Vendors can review customer inquiries and manage portfolio listings from their dashboard. Customers can contact a store using its public contact link; for general help with an active inquiry, see the Support page.";
    }
    if (has("refund", "return", "cancel", "exchange")) {
      return "For an eligible Paystack order, open My account → My orders, keep the payment reference, and contact JOVAN Support to request help. Refund requests require review and are not guaranteed. For payments arranged directly with a vendor outside JOVAN, contact the vendor; JOVAN cannot verify or manage them.";
    }
    if (has("broadcast", "promotion", "announcement", "announce", "update")) {
      return "Vendors can create and manage promotional banners and broadcasts from the vendor dashboard. Changes are saved through the connected store workflow; check the public storefront after publishing to confirm what customers can see.";
    }
    if (has("notification", "bell", "alert")) {
      return "The bell in the header opens JOVAN notifications. Vendors can review order and inquiry details in their dashboard; customers can check eligible Paystack orders in My account → My orders. For delivery updates, use the store's public contact link.";
    }
    if (has("contact", "message a vendor", "reach the vendor", "support", "help")) {
      return "For JOVAN account, publishing, or payment help, open the Support page, search its categorized answers, or use Email JOVAN Support to write to support@jovan.app. For product, quote, or delivery questions about a specific store, use that vendor's public contact link. Never send passwords, one-time codes, or bank login details.";
    }
    if (has("fee", "commission", "cost to join", "free")) {
      return "There is no monthly vendor fee. JOVAN applies a category-based commission to each successful, verified Paystack sale starting with the first order; rates vary by product category. The 12-day setup window does not waive commission. Paystack's processing fee is separate and buyers pay no JOVAN surcharge. JOVAN cannot detect or assess sales completed outside its checkout. Active, previously signed rate agreements remain in effect until their recorded expiry. See Pricing for the full fee schedule.";
    }
    if (has("data", "privacy", "personal information", "secure")) {
      return "Do not enter passwords, bank login details, or full card details into chat. JOVAN checkout does not request direct vendor bank details; use Paystack's hosted payment page for JOVAN orders.";
    }
    if (has("sync", "another device", "different device", "not showing", "missing store")) {
      return "Shared stores require Supabase to be configured and the vendor to be signed into the account that owns the store. If cloud sync is unavailable, changes may be visible only in the browser where they were made.";
    }
    if (has("store", "profile", "business name", "description", "policy", "logo", "banner", "artwork", "edit my")) {
      return "Vendors can edit and republish a storefront design in AI Studio, and manage store profile, contact details, policies, logo, and listings from the vendor dashboard. Changes saved only in a browser are not live until cloud sync succeeds.";
    }
    if (has("how does jovan work", "what is jovan", "about jovan", "what can i do")) {
      return "JOVAN connects independent vendors with customers through public storefronts, marketplace browsing, AI Studio, and verified Paystack checkout when enabled. Vendors manage stores, products, orders, payments, and performance in the vendor dashboard. Customers can review eligible orders, saved stores, profile details, and payment preferences in My account.";
    }
    if (has("emoji", "iphone", "mobile", "phone screen", "small screen")) {
      return "JOVAN pages are designed to adapt to smaller screens. If text looks clipped, refresh the page and check your browser zoom or text-size setting. Storefront previews also switch to a single-column layout on narrow screens.";
    }
    return {
      text: "I couldn't find that exact answer in JOVAN's published help yet. Tell me which page or button you are using and the exact message you see, or email support@jovan.app. Please don't send passwords, verification codes, full card numbers, or bank login details.",
      source: { href: "/support.html", label: "Browse the JOVAN Support guide" },
    };
  }
  function appendMessage(log, text, kind) {
    const message = document.createElement("div");
    message.className = "chat-message " + (kind === "user" ? "user-message" : "assistant-message");
    message.textContent = text;
    log.appendChild(message);
    log.scrollTop = log.scrollHeight;
    return message;
  }
  function attachChat(form, input, log) {
    if (!form || !input || !log) return;
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      if (text.length > 2000) { J.toast("Please keep your question under 2,000 characters.", true); return; }
      const user = J.currentUser();
      const submit = form.querySelector('button[type="submit"]');
      appendMessage(log, text, "user");
      input.value = "";
      if (submit) submit.disabled = true;
      const response = appendMessage(log, "Checking JOVAN's published support answers…", "assistant");
      try {
        const answer = await reply(text, user);
        response.textContent = typeof answer === "string" ? answer : answer.text;
        if (typeof answer !== "string" && answer.source) {
          const link = document.createElement("a");
          link.className = "chat-source-link";
          link.href = answer.source.href;
          link.textContent = answer.source.label;
          response.appendChild(document.createElement("br"));
          response.appendChild(link);
        }
      } catch (error) {
        console.error("Could not answer the concierge question:", error);
        response.textContent = "I couldn't load JOVAN's help answers right now. Please open the Support guide or email support@jovan.app. Do not send passwords, verification codes, or bank login details.";
      } finally {
        if (submit) submit.disabled = false;
        log.scrollTop = log.scrollHeight;
      }
    });
  }
  function escapeCode(text) { return String(text).replace(/[&<>"']/g, function (char) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]; }); }
  function publicContactHref(value) {
    try {
      const url = new URL(String(value || ""), location.href);
      return url.protocol === "https:" ? url.href : "";
    } catch (_) { return ""; }
  }
  function vendorStorefrontDetails(store) {
    if (!store) return "";
    const products = Array.isArray(store.products) ? store.products : [];
    const portfolio = Array.isArray(store.portfolio) ? store.portfolio : [];
    const productCards = products.map(function (item) {
      return '<article><h3>' + escapeCode(item.name || "Store item") + '</h3><p>' + escapeCode(item.kind === "service" ? "Bespoke service" : "Product") + ' · ' + escapeCode(J.formatMoney(item.price, item.currency)) + '</p></article>';
    }).join("");
    const portfolioCards = portfolio.map(function (item) {
      return '<article><h3>' + escapeCode(item.title || "Selected work") + '</h3><p>' + escapeCode(item.description || "") + '</p></article>';
    }).join("");
    const contactHref = publicContactHref(store.contact);
    const contact = contactHref
      ? '<a class="button" href="' + escapeCode(contactHref) + '" target="_blank" rel="noopener noreferrer">Contact ' + escapeCode(store.name) + ' ↗</a>'
      : "";
    const policies = store.policies
      ? '<section><h2>Store policies</h2><p>' + escapeCode(store.policies) + '</p></section>'
      : "";
    return '<section class="vendor-profile"><span class="kicker">' + escapeCode(store.category || "Independent store") + ' · JOVAN VENDOR</span><h2>' + escapeCode(store.name || "Independent store") + '</h2>' +
      (store.description ? '<p>' + escapeCode(store.description) + '</p>' : "") +
      (productCards ? '<section><h2>Products &amp; services</h2><div class="cards">' + productCards + '</div></section>' : "") +
      (portfolioCards ? '<section><h2>Selected work</h2><div class="cards">' + portfolioCards + '</div></section>' : "") +
      policies + contact + '<p class="payment-note">JOVAN orders use verified Paystack checkout.</p></section>';
  }
  function generateSite(prompt) {
    const clean = prompt.trim(); if (!clean) { J.toast("Describe the business or storefront you want to create.", true); return null; }
    const theme = /cake|food|pastry|bakery/i.test(clean) ? ["#805b43","#f3e8d8","A little something lovely"] : /tech|digital|software/i.test(clean) ? ["#55412e","#eee4d3","Thoughtfully made for modern life"] : ["#9b4e2c","#f1e7d8","Made with intention"];
    const title = clean.split(/[.!?]/)[0].slice(0, 62);
    const html = '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + escapeCode(title) + '</title><style>\n*{box-sizing:border-box}body{margin:0;background:' + theme[1] + ';color:#202b3b;font:16px Arial,sans-serif}.bar{padding:18px 8%;display:flex;justify-content:space-between;border-bottom:1px solid #ddd6}main{max-width:900px;margin:10vh auto;padding:24px}small{color:' + theme[0] + ';letter-spacing:.18em;text-transform:uppercase}h1{font:normal clamp(38px,7vw,72px)/1.05 Georgia,serif;max-width:750px;margin:20px 0}p{color:#687382;max-width:550px;line-height:1.7}.button{display:inline-block;margin-top:18px;background:' + theme[0] + ';color:white;padding:13px 19px;border:0;text-decoration:none;cursor:pointer}.inquiry{display:flex;gap:8px;max-width:500px;margin:25px 0}.inquiry input{flex:1;min-width:0;padding:12px;border:1px solid #ddd}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:55px}.cards div{min-height:100px;padding:17px;background:#fff9;border:1px solid #ddd8;font-size:12px}@media(max-width:600px){.cards{grid-template-columns:1fr}.inquiry{flex-direction:column}}\n</style></head>\n<body><header class="bar"><strong>STUDIO / ' + escapeCode(title.slice(0, 20).toUpperCase()) + '</strong><span>MENU&nbsp;&nbsp; CONTACT</span></header><main><small>' + escapeCode(theme[2]) + '</small><h1>' + escapeCode(title) + '</h1><p>' + escapeCode(clean) + '. A considered collection, made for you. Explore the work and get in touch to make something personal.</p><form class="inquiry" id="inquiry-form"><input type="email" placeholder="Your email address" required><button class="button">Request a quote ↗</button></form><p id="inquiry-feedback" aria-live="polite"></p><section class="cards"><div>01 &nbsp; OUR STORY</div><div>02 &nbsp; SIGNATURE WORK</div><div>03 &nbsp; GET IN TOUCH</div></section></main><script>document.getElementById("inquiry-form").addEventListener("submit",function(event){event.preventDefault();document.getElementById("inquiry-feedback").textContent="Thanks! The studio will be in touch.";event.currentTarget.reset();});</script></body></html>';
    return { html: html, title: title };
  }
  function generateConceptSite(prompt, concept, store) {
    const clean = prompt.trim();
    const theme = /^#[0-9a-f]{6}$/i.test(concept && concept.theme || "")
      ? concept.theme
      : /cake|food|pastry|bakery/i.test(clean) ? "#805b43" : /tech|digital|software/i.test(clean) ? "#55412e" : "#9b4e2c";
    const title = String(concept && concept.title || clean.split(/[.!?]/)[0]).trim().slice(0, 70);
    const tagline = String(concept && concept.tagline || "Made with intention").trim().slice(0, 100);
    const description = String(concept && concept.description || clean).trim().slice(0, 500);
    const requestedSections = Array.isArray(concept && concept.sections) && concept.sections.length
      ? concept.sections.slice(0, 3)
      : [
      { title: "Our story", description: "A little about the people and ideas behind this store." },
      { title: "Signature work", description: "Explore a considered collection, made with care." },
      { title: "Get in touch", description: "Tell us what you have in mind and start a conversation." },
    ];
    while (requestedSections.length < 3) requestedSections.push({ title: "Discover", description: "Explore more from this independent store." });
    const sections = requestedSections.map(function (item) {
      return {
        title: String(item && item.title || "Discover").trim().slice(0, 50),
        description: String(item && item.description || "").trim().slice(0, 160),
      };
    });
    const cards = sections.map(function (item, index) {
      return '<article><span>0' + (index + 1) + '</span><h2>' + escapeCode(item.title) + '</h2><p>' + escapeCode(item.description) + '</p></article>';
    }).join("");
    const currentUser = J.currentUser();
    const storeName = store && store.name ? store.name : currentUser && currentUser.businessName ? currentUser.businessName : title;
    const storeCategory = store && store.category ? store.category : currentUser && currentUser.category ? currentUser.category : "Independent / JOVAN";
    const html = '<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' + escapeCode(title) + '</title><style>\n*{box-sizing:border-box}body{margin:0;background:#f4eee5;color:#29241f;font:16px Arial,sans-serif}.bar{padding:20px 8%;display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #ddd5c9;letter-spacing:.08em;font-size:12px}.bar strong{overflow-wrap:anywhere}main{max-width:1040px;margin:8vh auto;padding:24px}small,.kicker{color:' + theme + ';letter-spacing:.18em;text-transform:uppercase}h1{font:normal clamp(42px,8vw,82px)/1.02 Georgia,serif;max-width:800px;margin:20px 0}main>p,.vendor-profile>p{color:#6b6258;max-width:700px;line-height:1.8}.button{display:inline-block;margin-top:18px;background:' + theme + ';color:white;padding:13px 19px;text-decoration:none}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:28px}.cards article{padding:24px 20px;min-height:120px;background:#fffaf2;border:1px solid #e4dbce}.cards article>span{color:' + theme + ';font-size:12px;letter-spacing:.12em}.cards h2,.vendor-profile h2{font:normal 25px Georgia,serif}.cards h3{font:normal 20px Georgia,serif}.cards p,.vendor-profile p{color:#756d63;line-height:1.6;font-size:14px}.vendor-profile{margin-top:64px;padding:32px;background:#fffaf2;border:1px solid #e4dbce}.vendor-profile section{margin-top:36px}.vendor-profile section>.cards{margin-top:12px}.payment-note{font-size:12px!important;font-style:italic}@media(max-width:650px){.cards{grid-template-columns:1fr}.bar{padding:16px 6%;flex-wrap:wrap}main{margin:4vh auto;padding:18px}.vendor-profile{padding:22px}}\n</style></head>\n<body><header class="bar"><strong>' + escapeCode(storeName.toUpperCase()) + '</strong><span>' + escapeCode(storeCategory) + '</span></header><main><small class="kicker">' + escapeCode(tagline) + '</small><h1>' + escapeCode(title) + '</h1><p>' + escapeCode(description) + '</p><a class="button" href="#offerings">Explore the collection ↓</a><section class="cards" id="offerings">' + cards + '</section>' + vendorStorefrontDetails(store) + '</main></body></html>';
    const design = { title: title, tagline: tagline, description: description, theme: theme, sections: sections };
    return { html: html, title: title, tagline: tagline, description: description, design: design };
  }
  document.addEventListener("DOMContentLoaded", async function () {
    await J.whenReady();
    const studioForm = document.getElementById("studio-chat-form");
    const studioLog = document.getElementById("studio-chat-log");
    attachChat(studioForm, document.getElementById("studio-chat-input"), studioLog);
    document.querySelectorAll(".quick-prompts button").forEach(function (button) { button.addEventListener("click", function () { const input = document.getElementById("studio-chat-input"); input.value = button.textContent; input.form.requestSubmit(); }); });
    const prompt = document.getElementById("generator-prompt"), preview = document.getElementById("preview-pane"), code = document.getElementById("code-pane");
    const promptCounter = document.getElementById("prompt-counter");
    const studioStatus = document.getElementById("studio-status");
    let generated = null;
    let promptEdited = false;
    let restoredPublishedDesign = false;
    function updatePromptCounter() {
      if (promptCounter && prompt) promptCounter.textContent = prompt.value.length.toLocaleString() + " / 2,000";
    }
    document.querySelectorAll("[data-prompt-starter]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!prompt) return;
        prompt.value = button.dataset.promptStarter || "";
        prompt.dispatchEvent(new Event("input", { bubbles: true }));
        prompt.focus();
        const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("storefront-builder").scrollIntoView({ behavior: prefersReducedMotion ? "auto" : "smooth", block: "start" });
      });
    });
    if (prompt) prompt.addEventListener("input", function () {
      promptEdited = true;
      updatePromptCounter();
      if (generated) {
        document.getElementById("publish-site").disabled = true;
        if (studioStatus) studioStatus.textContent = "Your prompt changed. Generate a fresh preview before publishing.";
      }
    });
    updatePromptCounter();
    function renderGenerated() {
      preview.innerHTML = '<iframe class="generated-site-frame" title="Generated JOVAN storefront preview" sandbox="" srcdoc="' + J.escapeHtml(generated.html) + '"></iframe>';
      code.textContent = generated.html;
      preview.classList.remove("hidden");
      code.classList.add("hidden");
      document.querySelectorAll("[data-preview]").forEach(function (tab) {
        const selected = tab.dataset.preview === "preview";
        tab.classList.toggle("active", selected);
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
      });
      document.getElementById("publish-site").disabled = false;
      document.getElementById("download-site").disabled = false;
      if (studioStatus) studioStatus.textContent = restoredPublishedDesign
        ? "Your saved storefront is ready to preview. Generate a new version or publish edits."
        : "Preview ready. Review it, then publish to your vendor store.";
      const publishButton = document.getElementById("publish-site");
      publishButton.innerHTML = restoredPublishedDesign
        ? 'Update published storefront <span aria-hidden="true">↗</span>'
        : 'Publish to my store <span aria-hidden="true">↗</span>';
    }
    const user = J.currentUser();
    const vendorContext = document.getElementById("vendor-store-context");
    function linkedVendorStore() {
      return user && user.role === "vendor"
        ? J.getStores().find(function (store) { return store.ownerId === user.id; })
        : null;
    }
    function renderVendorStoreContext() {
      if (!vendorContext || !user || user.role !== "vendor") return;
      const store = linkedVendorStore();
      vendorContext.textContent = "";
      const heading = document.createElement("h3");
      const details = document.createElement("p");
      const payment = document.createElement("p");
      if (store) {
        heading.textContent = "Connected to your vendor store: " + store.name;
        details.textContent = [store.category, store.description, store.contact ? "Public contact link is included" : ""].filter(Boolean).join(" · ");
        payment.textContent = store.bankName && store.accountName && store.accountNumber
          ? "Your bank, account name, and account number stay linked to this store and are shown only during checkout."
          : "Manage your verified payout account in the Payment Methods section of your vendor workspace.";
      } else {
        heading.textContent = "Your AI storefront will use your vendor account";
        details.textContent = "Publishing creates a storefront owned by this account.";
        payment.textContent = "Publish your store first, then manage its profile and payout preferences from your vendor workspace.";
      }
      payment.className = "payment-note";
      vendorContext.appendChild(heading);
      vendorContext.appendChild(details);
      vendorContext.appendChild(payment);
      vendorContext.classList.remove("hidden");
    }
    if (user && user.role === "vendor") {
      renderVendorStoreContext();
      if (typeof J.whenStoresReady === "function") {
        J.whenStoresReady().then(renderVendorStoreContext).catch(function (error) {
          console.error("Could not load the linked vendor store:", error);
        });
      }
    }
    if (prompt && !user) {
      const loginLink = document.createElement("a");
      loginLink.className = "button button-outline";
      loginLink.href = "auth.html?mode=login&next=" + encodeURIComponent("ai-studio.html");
      loginLink.textContent = "Log in to use the storefront builder";
      document.querySelector(".generator-actions").appendChild(loginLink);
    }
    function restoreSavedStorefront() {
      if (!prompt || promptEdited || generated || !user || user.role !== "vendor") return;
      const savedStore = J.getStores().find(function (store) { return store.ownerId === user.id; });
      if (!savedStore || !savedStore.sitePrompt || (!savedStore.siteDesign && !savedStore.siteConcept)) return;
      prompt.value = savedStore.sitePrompt;
      updatePromptCounter();
      generated = generateConceptSite(savedStore.sitePrompt, savedStore.siteDesign || {
        title: savedStore.siteTitle || savedStore.name,
        tagline: savedStore.siteTagline || "Made with intention",
        description: savedStore.siteDescription || savedStore.sitePrompt,
        theme: savedStore.siteTheme || savedStore.theme,
      }, savedStore);
      restoredPublishedDesign = true;
      renderGenerated();
    }
    restoreSavedStorefront();
    if (prompt && typeof J.whenStoresReady === "function") {
      J.whenStoresReady().then(restoreSavedStorefront).catch(function (error) {
        console.error("Could not load storefront data for AI Studio:", error);
      });
    }
    const generate = document.getElementById("generate-site");
    if (generate) generate.addEventListener("click", async function () {
      const cleanPrompt = prompt.value.trim();
      if (!cleanPrompt) { J.toast("Describe the business or storefront you want to create.", true); return; }
      if (cleanPrompt.length > 2000) { J.toast("Keep your storefront prompt under 2,000 characters.", true); return; }
      generate.disabled = true;
      prompt.disabled = true;
      generate.textContent = "Designing your storefront…";
      if (studioStatus) studioStatus.textContent = "Preparing a JOVAN storefront preview from your prompt…";
      try {
        if (typeof J.whenStoresReady === "function") await J.whenStoresReady();
        const vendorStore = linkedVendorStore();
        generated = generateConceptSite(cleanPrompt, null, vendorStore);
        restoredPublishedDesign = false;
        renderGenerated();
        J.toast(J.currentUser()
          ? "Your prompt-based storefront is ready to preview."
          : "Preview ready. Sign up as a vendor when you are ready to publish.");
      } finally {
        generate.disabled = false;
        prompt.disabled = false;
        generate.innerHTML = 'Generate storefront <span>✳</span>';
      }
    });
    document.querySelectorAll("[data-preview]").forEach(function (button) { button.addEventListener("click", function () { const showCode = button.dataset.preview === "code"; preview.classList.toggle("hidden", showCode); code.classList.toggle("hidden", !showCode); document.querySelectorAll(".preview-tab").forEach(function (tab) { const selected = tab === button; tab.classList.toggle("active", selected); tab.setAttribute("aria-selected", String(selected)); tab.tabIndex = selected ? 0 : -1; }); }); });
    const previewTabs = document.querySelector(".preview-tabs");
    if (previewTabs) previewTabs.addEventListener("keydown", function (event) {
      if (["ArrowRight", "ArrowLeft", "Home", "End"].indexOf(event.key) < 0) return;
      const tabs = Array.from(previewTabs.querySelectorAll("[role='tab']"));
      const currentIndex = tabs.indexOf(document.activeElement);
      if (currentIndex < 0) return;
      event.preventDefault();
      const nextIndex = event.key === "Home" ? 0
        : event.key === "End" ? tabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
      tabs[nextIndex].focus();
      tabs[nextIndex].click();
    });
    const publish = document.getElementById("publish-site");
    if (publish) publish.addEventListener("click", async function () {
      await J.whenReady();
      if (!generated) { J.toast("Generate a storefront before publishing.", true); return; }
      const currentUser = J.currentUser();
      if (!currentUser || currentUser.role !== "vendor") {
        J.toast("Publishing requires a vendor account. Dashboard tools are being rebuilt.", true);
        if (!currentUser) location.href = "auth.html?role=vendor&next=ai-studio.html";
        return;
      }
      publish.disabled = true;
      try {
        if (typeof J.whenStoresReady === "function") await J.whenStoresReady();
        const saved = await J.updateOwnedStore({
          sitePrompt: prompt.value.trim(),
          siteConcept: generated.html,
          siteTitle: generated.title,
          siteTagline: generated.tagline,
          siteDescription: generated.description,
          siteDesign: generated.design,
          siteUpdatedAt: new Date().toISOString(),
        }, "AI storefront published to your store.", "store");
        if (saved) {
          restoredPublishedDesign = true;
          publish.innerHTML = 'Update published storefront <span aria-hidden="true">↗</span>';
          if (studioStatus) studioStatus.textContent = "Published to your vendor store. You can revise the storefront design here in AI Studio.";
          renderVendorStoreContext();
        }
      } catch (error) {
        console.error("Could not publish the AI storefront:", error);
        J.toast("Could not publish your storefront: " + error.message, true);
      } finally {
        publish.disabled = false;
      }
    });
    const download = document.getElementById("download-site");
    if (download) download.addEventListener("click", function () { if (!generated) return; const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([generated.html], { type: "text/html;charset=utf-8" })); link.download = "jovan-storefront.html"; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000); });
    const widgetRoot = document.getElementById("ai-widget-root"), fab = document.querySelector(".ai-fab");
    if (widgetRoot && fab) {
      fab.addEventListener("click", function () {
        if (widgetRoot.firstElementChild) { widgetRoot.innerHTML = ""; return; }
        widgetRoot.innerHTML = '<section class="ai-widget"><div class="ai-widget-head"><strong>✳ JOVAN Concierge</strong><button type="button" aria-label="Close assistant">×</button></div><div class="ai-widget-log" aria-live="polite" aria-relevant="additions text"><div class="chat-message assistant-message">Ask about JOVAN’s Support guide. I’ll search the published answers and link you to the matching help topic.</div></div><form class="ai-widget-form"><input aria-label="Ask JOVAN Concierge" placeholder="Ask JOVAN anything…" autocomplete="off" maxlength="2000"><button type="submit" aria-label="Send question">↑</button></form></section>';
        const widget = widgetRoot.querySelector(".ai-widget"); widget.querySelector(".ai-widget-head button").addEventListener("click", function () { widgetRoot.innerHTML = ""; });
        attachChat(widget.querySelector("form"), widget.querySelector("input"), widget.querySelector(".ai-widget-log"));
      });
    }
  });
}());
