(function () {
  "use strict";

  const site = window.Jovan;
  const account = site && site.currentUser();
  const accountAuthId = account && typeof account.authId === "string" && account.authId
    ? account.authId
    : account && typeof account.id === "string" && account.id.endsWith("-vendor")
      ? account.id.slice(0, -"-vendor".length)
      : account && account.id;
  const app = document.getElementById("app");
  const data = { account: account, stores: [], orders: [], externalOrders: [], analytics: null, payments: null, paymentsLoading: false, checkoutMethod: null, checkoutMethodLoading: false, dashboardPinConfigured: null, dashboardPinError: "", errors: {} };
  const dashboardPinSessionKey = "jovan.dashboard-pin." + String(accountAuthId || account && account.id || "vendor");
  let dashboardPinUnlocked = false;
  const editor = { storeFormOpen: false, storeId: "", productFormOpen: false, productId: "", promotionFormOpen: false };
  const dashboardTour = {
    index: 0,
    open: false,
    returnFocus: null,
    steps: [
      { title: "Your workspace, at a glance", body: "Overview brings together store status, confirmed orders, and the next actions for your business.", route: "overview", label: "Open Overview" },
      { title: "Find your way around", body: "Use the sliding menu to move between your storefront, products, orders, promotions, analytics, and account settings.", route: "overview", label: "Show Overview" },
      { title: "Build and manage your store", body: "My storefronts lets you create, edit, and publish store details. Products is where you manage your catalog and listings.", route: "stores", label: "Open My storefronts" },
      { title: "Handle customer orders", body: "Orders shows vendor-managed payment reports and customer delivery details. Check your own Paystack or bank account before confirming a reported payment.", route: "commerce", label: "Open Orders" },
            { title: "Set up customer payments", body: "Payment Methods lets you save your own Paystack payment link or bank account for customers. This is separate from any legacy vendor payout account.", route: "payments", label: "Open Payment Methods" },
      { title: "Grow, review, and get help", body: "Use AI Studio to draft or edit your storefront, Promotions to share updates, and Analytics to review confirmed activity. Contact Support whenever you need a hand.", route: "aistudio", label: "Open AI Studio" }
    ]
  };

  window.JOVAN_VENDOR_DATA = data;
  window.JOVAN_VENDOR_AUTH_REDIRECTED = false;

  function redirectToLogin() {
    window.JOVAN_VENDOR_AUTH_REDIRECTED = true;
    window.location.replace("../../auth.html?mode=login&role=vendor&next=dashboard.html");
  }

  function dashboardPinGateMarkup() {
    const configured = data.dashboardPinConfigured === true;
    const status = data.dashboardPinError
      ? '<p class="jovan-account-delete-status" role="alert">' + esc(data.dashboardPinError) + '</p>'
      : '<p class="jovan-account-delete-status" role="status">' +
        (configured ? "Enter your 4-digit dashboard PIN to continue." : "Set a 4-digit PIN before your dashboard can open.") + '</p>';
    return '<main class="login-shell"><section class="login-main"><div class="login-panel">' +
      '<p class="login-kicker">JOVAN dashboard security</p><h1>' + (configured ? "Enter your dashboard PIN." : "Set your dashboard PIN.") + '</h1>' +
      '<p class="login-subtitle">This is a separate 4-digit PIN, not your account password. Your vendor sign-in email can send you a secure PIN reset link.</p>' +
      '<form id="vendor-dashboard-pin-form" class="jovan-account-delete-form">' +
      '<label>4-digit PIN<input name="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" required></label>' +
      (configured ? "" : '<label>Confirm PIN<input name="confirm_pin" type="password" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" required></label>') +
      status + '<button class="btn btn-primary" type="submit">' + (configured ? "Unlock dashboard" : "Set PIN and open dashboard") +
      ' ' + icon("arrowRight") + '</button></form>' +
      (configured ? '<button class="btn btn-secondary" type="button" data-action="reset-dashboard-pin">Forgot your PIN? Email me a reset link</button>' : '') +
      '</div></section></main>';
  }

  window.JOVAN_VENDOR_RENDER_GATE = function () {
    if (!appState.session || dashboardPinUnlocked) return false;
    app.innerHTML = dashboardPinGateMarkup();
    return true;
  };

  async function accountSecurityRequest(body) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("Secure dashboard settings are unavailable.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account that owns this dashboard.");
    }
    const response = await fetch("/api/account/delete", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + secureSession.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body)
    });
    return window.JovanApi.readResponse(response, "Dashboard PIN");
  }

  async function ensureDashboardPin() {
    try {
      const session = sessionStorage.getItem(dashboardPinSessionKey);
      const status = await accountSecurityRequest({ action: "get_dashboard_pin_status" });
      data.dashboardPinConfigured = Boolean(status.configured);
      data.dashboardPinError = "";
      dashboardPinUnlocked = status.configured && session === "verified";
      return true;
    } catch (error) {
      data.dashboardPinError = error.message || "Dashboard security could not be checked.";
      return false;
    }
  }

  async function requestDashboardPinReset() {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("Secure dashboard settings are unavailable.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId || !secureSession.user.email) {
      throw new Error("Sign in to the vendor account that owns this dashboard.");
    }
    const result = await supabase.auth.resetPasswordForEmail(secureSession.user.email, {
      redirectTo: (window.JOVAN_SITE_URL || window.location.origin) + "/password-reset.html?flow=dashboard-pin"
    });
    if (result.error) throw result.error;
  }

  function replaceDemoState() {
    const categories = {};
    CATEGORY_ORDER.forEach(function (category) { categories[category] = 0; });
    appState.session = {
      name: String(account.name || account.businessName || "Vendor"),
      email: String(account.email || ""),
      business: String(account.businessName || account.storeName || account.name || "Your store"),
      role: "Vendor",
      plan: "JOVAN vendor"
    };
    appState.transactions = [];
    appState.vendors = [];
    appState.team = [];
    appState.customers = [];
    appState.catalog = [];
    appState.payments = [];
    appState.orders = [];
    appState.enquiries = [];
    appState.transfers = [];
    appState.promotions = [];
    appState.broadcasts = [];
    appState.reviews = [];
    appState.aiDrafts = [];
    appState.productChecks = [];
    appState.paystack = { publicKey: "", secretKey: "", connected: false };
    appState.profile = { name: appState.session.name, email: appState.session.email, role: "Vendor" };
    appState.payoutAccount = {};
    appState.security = { sessions: [], twoFactorEnabled: false };
    appState.rules = [];
    appState.cards = [];
    appState.money = {
      availableBalance: 0,
      monthlyBudget: 0,
      categorySpend: Object.assign({}, categories),
      categoryBudgets: Object.assign({}, categories)
    };

    const visibleRoutes = ["overview", "commerce", "stores", "products", "marketing", "analytics", "aistudio", "pricing", "payments", "account"];
    const routes = NAV_ITEMS.filter(function (item) { return visibleRoutes.indexOf(item.id) >= 0; });
    if (!routes.some(function (item) { return item.id === "payments"; })) {
      const pricingIndex = routes.findIndex(function (item) { return item.id === "pricing"; });
      routes.splice(pricingIndex < 0 ? routes.length : pricingIndex + 1, 0, {
        id: "payments",
        label: "Payment Methods",
        icon: "creditCard",
        sub: "Add or update your verified payout bank account"
      });
    }
    routes.forEach(function (item) {
      const labels = {
        commerce: ["Orders", "creditCard", "Review paid orders and fulfillment"],
        stores: ["My storefronts", "storefront", "Create, edit and publish your stores"],
        pricing: ["Vendor pricing", "wallet", "Category fees and payout terms"],
        payments: ["Payment Methods", "creditCard", "Set your customer payment option and payout account"],
        marketing: ["Promotions", "megaphone", "Manage your storefront presence"],
        analytics: ["Analytics", "chart", "Track confirmed sales and store activity"],
        aistudio: ["AI Studio", "sparkles", "Build and edit your storefront"],
        account: ["Account", "settings", "Your vendor account"]
      }[item.id];
      if (labels) {
        item.label = labels[0];
        item.icon = labels[1];
        item.sub = labels[2];
      }
    });
    NAV_ITEMS.splice(0, NAV_ITEMS.length, ...routes);
  }

  function money(kobo) {
    return formatCurrency(Number(kobo || 0) / 100, 0);
  }

  function panel(title, subtitle, content, action) {
    return '<section class="panel"><div class="panel-head"><div><h2 class="panel-title">' + esc(title) + '</h2><p class="panel-sub">' + esc(subtitle) + '</p></div>' +
      (action || "") + '</div>' + content + '</section>';
  }

  function emptyState(title, message) {
    return '<div class="table-empty"><span class="table-empty-icon">' + icon("package") + '</span><h3>' + esc(title) + '</h3><p>' + esc(message) + '</p></div>';
  }

  function connectionNotice(key) {
    const message = data.errors[key];
    return message
      ? '<p class="jovan-live-note" role="status">' + esc(message) + ' <a href="../../support.html">Contact support</a>.</p>'
      : "";
  }

  function chartMarkup(metrics) {
    const points = metrics && Array.isArray(metrics.sales_by_day) ? metrics.sales_by_day : [];
    if (!points.length) return emptyState("Your sales story starts here", "Confirmed online sales will appear after your first paid order.");
    const max = Math.max.apply(null, points.map(function (item) { return Number(item.sales_kobo) || 0; }).concat([1]));
    const coordinates = points.map(function (item, index) {
      return {
        x: points.length === 1 ? 360 : 18 + index * (684 / (points.length - 1)),
        y: 158 - (Number(item.sales_kobo) || 0) / max * 138,
        item: item
      };
    });
    const line = coordinates.map(function (point, index) {
      return (index ? "L" : "M") + point.x.toFixed(1) + " " + point.y.toFixed(1);
    }).join(" ");
    const area = line + " L702 170 L18 170 Z";
    return '<svg class="cashflow-chart" viewBox="0 0 720 190" role="img" aria-label="Confirmed sales by day">' +
      '<path class="chart-grid" d="M18 20H702 M18 65H702 M18 110H702 M18 170H702"/>' +
      '<path class="chart-area" d="' + area + '"/><path class="chart-line" d="' + line + '"/>' +
      coordinates.map(function (point) {
        return '<circle class="chart-point" cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="3.5"><title>' +
          esc(point.item.date) + ': ' + esc(money(point.item.sales_kobo)) + '</title></circle>';
      }).join("") + '</svg><div class="chart-axis"><span>' + esc(coordinates[0].item.date) + '</span><span>' +
      esc(coordinates[coordinates.length - 1].item.date) + '</span></div>';
  }

  function statCard(label, value, note, iconName, dark) {
    return '<article class="stat-card reveal' + (dark ? " dark" : "") + '"><div class="stat-top"><span class="stat-label">' +
      esc(label) + '</span><span class="stat-icon">' + icon(iconName) + '</span></div><div class="stat-value">' +
      esc(value) + '</div><div class="stat-bottom"><span class="stat-meta">' + esc(note) + '</span></div></article>';
  }

  function statsMarkup(metrics) {
    const values = metrics ? [
      statCard("Gross sales", money(metrics.gross_sales_kobo), "Confirmed online orders", "wallet", true),
      statCard("Paid orders", String(Number(metrics.order_count || 0)), "In the selected period", "receipt", false),
      statCard("Store visits", String(Number(metrics.visits || 0)), "Recorded store activity", "eye", false),
      statCard("Net profit", metrics.net_profit_kobo == null ? "Add product costs" : money(metrics.net_profit_kobo), metrics.net_profit_kobo == null ? "Not enough cost data yet" : "After fees and expenses", "chart", false)
    ] : [
      statCard("Gross sales", "—", "Live analytics unavailable", "wallet", true),
      statCard("Paid orders", "—", "Live analytics unavailable", "receipt", false),
      statCard("Store visits", "—", "Live analytics unavailable", "eye", false),
      statCard("Net profit", "—", "Live analytics unavailable", "chart", false)
    ];
    return '<div class="stat-grid">' + values.join("") + '</div>';
  }

  function currentStoreLink() {
    const store = data.stores.find(function (item) { return item.published !== false; }) || data.stores[0];
    return store && store.published !== false
      ? '<a class="btn btn-secondary" href="../../store.html?store=' + encodeURIComponent(store.handle || store.id) + '">View storefront ' + icon("arrowUpRight") + '</a>'
      : store
        ? '<button class="btn btn-primary" type="button" data-vendor-action="edit-store" data-id="' + esc(store.id) + '">Publish your storefront ' + icon("arrowRight") + '</button>'
      : '<button class="btn btn-primary" type="button" data-vendor-action="new-store">Create your storefront ' + icon("arrowRight") + '</button>';
  }

  function overviewPage() {
    const metrics = data.analytics && data.analytics.metrics;
    const store = data.stores[0];
    const topProducts = metrics && Array.isArray(metrics.top_products_by_revenue) ? metrics.top_products_by_revenue : [];
    const productRows = topProducts.length
      ? '<div class="compact-list">' + topProducts.map(function (item) {
        return '<div class="compact-row"><span><strong>' + esc(item.name || "Product") + '</strong><small>' +
          Number(item.units_sold || 0) + ' sold</small></span><b>' + esc(money(item.revenue_kobo)) + '</b></div>';
      }).join("") + '</div>'
      : emptyState("No paid product sales yet", "Products with confirmed sales will appear here.");
    const storeContent = store
      ? '<div class="store-summary"><span class="store-summary-icon">' + icon("storefront") + '</span><div><strong>' +
        esc(store.name || "Your storefront") + '</strong><p>' + esc(store.category || "JOVAN vendor store") +
        ' · ' + (Array.isArray(store.products) ? store.products.length : 0) + ' products</p></div>' +
        '<span class="status ' + (store.published ? "success" : "pending") + '">' + (store.published ? "Live" : "Draft") + '</span></div>'
      : emptyState("Your store is ready to build", "Create your storefront in JOVAN AI Studio to start listing products.");
    return '<div class="page" id="page-overview">' +
      pageHeaderMarkup({
        eyebrow: new Date().toLocaleDateString("en-NG", { weekday: "long", day: "numeric", month: "long" }) + " · " + esc(currentCompany()),
        title: greeting() + ", <em>" + esc(firstName(currentUserName())) + ".</em>",
        subtitle: "Your JOVAN storefront, paid orders, and business performance in one place.",
        actions: currentStoreLink()
      }) + connectionNotice("analytics") + connectionNotice("stores") + statsMarkup(metrics) +
      '<div class="overview-grid">' +
      panel("Sales over time", "Confirmed online sales · Nigerian naira", chartMarkup(metrics)) +
      panel("Your storefront", "Public presence and catalog", storeContent, currentStoreLink()) +
      '</div><div class="overview-grid equal">' +
      panel("Top products", "Ranked by confirmed sales", productRows, '<button class="link-action" type="button" data-route="products">View products ' + icon("arrowRight") + '</button>') +
      panel("Orders", "Recent online orders", orderRows(5), '<button class="link-action" type="button" data-route="commerce">View orders ' + icon("arrowRight") + '</button>') +
      '</div></div>';
  }

  function orderRows(limit) {
    const orders = data.orders.slice(0, limit || data.orders.length);
    if (!orders.length) return emptyState("No online orders yet", "Orders placed through your JOVAN store will appear here.");
    return '<div class="table-wrap"><table class="data-table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th class="num">Amount</th></tr></thead><tbody>' +
      orders.map(function (order) {
        const status = String(order.fulfillment_status || order.payment_status || "pending").replace(/_/g, " ");
        return '<tr><td><strong>' + esc(order.reference || order.id || "Order") + '</strong><small>' +
          esc(new Date(order.created_at || Date.now()).toLocaleDateString("en-NG")) + '</small></td><td>' +
          esc(order.customer_name || "Customer") + '</td><td><span class="status">' + esc(status) +
          '</span></td><td class="num">' + esc(money(order.amount_kobo)) + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  function externalPaymentOrdersMarkup() {
    if (data.errors.externalOrders) {
      return '<p class="jovan-payout-error" role="alert">' + esc(data.errors.externalOrders) + ' <a href="../../support.html">Contact Support</a>.</p>';
    }
    if (!data.externalOrders.length) {
      return emptyState("No vendor-managed payments yet", "Customer Paystack-link and direct-transfer orders will appear here. JOVAN does not process or independently verify those payments.");
    }
    return '<div class="jovan-external-order-list">' + data.externalOrders.map(function (order) {
      const status = String(order.vendor_payment_status || "awaiting_payment").replace(/_/g, " ");
      const itemNames = (order.items || []).map(function (item) {
        return String(item.name || "Product") + " × " + Number(item.quantity || 0);
      }).join(", ");
      const actions = order.vendor_payment_status === "payment_reported"
        ? '<button class="btn btn-primary btn-sm" type="button" data-external-payment-action="confirm_payment" data-order-id="' + esc(order.id) + '">Confirm payment received</button>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-external-payment-action="reject_payment" data-order-id="' + esc(order.id) + '">Could not confirm</button>'
        : order.vendor_payment_status === "vendor_confirmed"
          ? '<button class="btn btn-secondary btn-sm" type="button" data-external-payment-action="retry_vendor_email" data-order-id="' + esc(order.id) + '">Retry order email</button>'
          : "";
      const state = order.vendor_payment_status === "vendor_confirmed"
        ? "You marked this customer-reported payment as received. JOVAN did not process or independently verify it."
        : order.vendor_payment_status === "payment_reported"
          ? "The customer submitted a payment reference. Check your own Paystack or bank account before confirming."
          : order.vendor_payment_status === "vendor_rejected"
            ? "You could not confirm the reported payment. The customer needs to contact your store."
            : "Waiting for the customer to report payment.";
      return '<article class="payment-order-card"><div><h3>' + esc(itemNames || order.reference) + '</h3><p>' +
        esc(money(order.amount_kobo)) + ' · ' + esc(new Date(order.created_at || Date.now()).toLocaleDateString("en-NG")) + '</p></div>' +
        '<div class="payment-order-meta"><span>' + esc(order.payment_method === "vendor_paystack_link" ? "Your Paystack link" : "Bank transfer") +
        '</span><span>Status: ' + esc(status) + '</span></div><p>' + esc(state) + '</p>' +
        '<p><strong>Customer:</strong> ' + esc(order.customer_name || "Customer") + ' · ' + esc(order.customer_email || "") +
        (order.customer_phone ? ' · ' + esc(order.customer_phone) : "") + '<br><strong>Delivery:</strong> ' + esc(order.delivery_address || "Not provided") + '</p>' +
        (order.customer_payment_reference ? '<p><strong>Customer payment reference:</strong> ' + esc(order.customer_payment_reference) + '</p>' : "") +
        '<p class="panel-sub">Order ' + esc(order.reference) + '</p>' + (actions ? '<div class="jovan-order-actions">' + actions + '</div>' : "") +
        '</article>';
    }).join("") + '</div>';
  }

  function commercePage() {
    return '<div class="page" id="page-commerce">' +
      pageHeaderMarkup({
        eyebrow: "Orders & payments",
        title: "Commerce, <em>clearly.</em>",
        subtitle: "Review customer order details and vendor-confirmed payments. Check your own account before marking a reported transfer as received.",
        actions: currentStoreLink()
      }) + connectionNotice("orders") + panel("Vendor-managed payments", "Customer payments go to your own Paystack account or bank account. JOVAN does not process or independently verify them.", externalPaymentOrdersMarkup()) +
      panel("Historical JOVAN orders", "Legacy JOVAN-hosted Paystack orders", orderRows()) +
      '</div>';
  }

  function storeFormMarkup(store) {
    const selectedCategory = store && store.category || account.category || "";
    const categoryList = Array.from(new Set(VENDOR_CATEGORIES.concat(selectedCategory ? [selectedCategory] : [])));
    const categories = categoryList.map(function (category) {
      return '<option value="' + esc(category) + '"' + (selectedCategory === category ? " selected" : "") + '>' + esc(category) + '</option>';
    }).join("");
    const theme = /^#[0-9a-f]{6}$/i.test(store && store.theme || "") ? store.theme : "#b66a3d";
    return '<section class="panel jovan-editor-panel"><div class="panel-head"><div><h2 class="panel-title">' +
      (store ? "Edit storefront" : "Create a storefront") + '</h2><p class="panel-sub">Add your public details, brand images, and customer policies. Publishing makes this profile visible on JOVAN.</p></div></div>' +
      '<form class="jovan-editor-form" id="vendor-store-form" data-store-id="' + esc(store && store.id || "") + '">' +
      '<div class="jovan-editor-grid"><label>Store name<input name="name" maxlength="70" required value="' + esc(store && store.name || account.businessName || "") + '" placeholder="The name customers know"></label>' +
      '<label>Store handle<input name="handle" maxlength="50" pattern="[a-zA-Z0-9][a-zA-Z0-9 -]*" required value="' + esc(store && store.handle || normalizeHandle(store && store.name || account.businessName || "")) + '" placeholder="your-store-name"><small>Letters, numbers, and spaces are converted to a lowercase, hyphenated public handle.</small></label>' +
      '<label>Business category<select name="category" required><option value="">Choose a category</option>' + categories + '</select></label>' +
      '<label>Brand colour<input name="theme" type="color" value="' + esc(theme) + '"></label>' +
      '<label>Customer contact<input name="contact" maxlength="140" value="' + esc(store && store.contact || "") + '" placeholder="Email address or phone number"></label>' +
      '<label>Instagram handle<input name="instagramHandle" maxlength="80" value="' + esc(store && store.instagramHandle || "") + '" placeholder="@yourbrand"></label>' +
      '<label>Snapchat handle<input name="snapchatHandle" maxlength="80" value="' + esc(store && store.snapchatHandle || "") + '" placeholder="@yourbrand"></label>' +
      '<label class="jovan-editor-wide">About your store<textarea name="description" rows="4" maxlength="1000" required placeholder="Tell customers what you make, sell, or offer.">' + esc(store && store.description || "") + '</textarea></label>' +
      '<label class="jovan-editor-wide">Store policies<textarea name="policies" rows="4" maxlength="2000" placeholder="Delivery, returns, custom orders, and other useful details.">' + esc(store && store.policies || "") + '</textarea></label>' +
      '<label>Store logo<input name="logoFile" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG, or WebP; up to 8 MB.</small>' +
      (store && store.logoImage ? '<img class="jovan-image-preview" src="' + esc(store.logoImage) + '" alt="Current store logo">' : '') +
      '<span class="jovan-file-preview" data-preview-for="logoFile"></span><span class="jovan-checkbox"><input type="checkbox" name="removeLogo"> Remove current logo</span></label>' +
      '<label>Cover image<input name="bannerFile" type="file" accept="image/jpeg,image/png,image/webp"><small>A wide photo works best; JPG, PNG, or WebP up to 8 MB.</small>' +
      (store && store.bannerImage ? '<img class="jovan-image-preview" src="' + esc(store.bannerImage) + '" alt="Current cover image">' : '') +
      '<span class="jovan-file-preview" data-preview-for="bannerFile"></span><span class="jovan-checkbox"><input type="checkbox" name="removeBanner"> Remove current cover image</span></label></div>' +
      '<p class="jovan-editor-error" role="alert" hidden></p><div class="jovan-editor-actions"><button class="btn btn-secondary" type="button" data-vendor-action="cancel-store-edit">Cancel</button>' +
      '<button class="btn btn-primary" type="submit">Save and publish ' + icon("arrowUpRight") + '</button></div></form></section>';
  }

  function storeCardsMarkup() {
    if (!data.stores.length) return emptyState("Start your first storefront", "Create a store profile, add your products, and publish when it is ready.");
    return '<div class="jovan-store-grid">' + data.stores.map(function (store) {
      const url = "../../store.html?store=" + encodeURIComponent(store.handle || store.id);
      const studioUrl = "../../ai-studio.html?store=" + encodeURIComponent(store.id);
      const aiDesign = store.siteDesign && typeof store.siteDesign === "object" ? store.siteDesign : null;
      const aiDesignSummary = aiDesign
        ? '<p class="jovan-ai-design-summary"><span>AI storefront</span> · ' + esc(aiDesign.brandName || store.siteTitle || store.name || "Custom design") + '</p>'
        : store.siteConcept
          ? '<p class="jovan-ai-design-summary"><span>Legacy AI storefront</span> · Rebuild as an editable design in AI Studio.</p>'
          : "";
      const artwork = store.logoImage || store.bannerImage;
      return '<article class="jovan-store-card">' + (artwork
        ? '<img class="jovan-store-art" src="' + esc(artwork) + '" alt="">'
        : '<div class="jovan-store-art jovan-store-art-empty">' + icon("storefront") + '</div>') +
        '<div class="jovan-store-card-content"><div class="jovan-store-card-title"><div><h3>' + esc(store.name || "Your storefront") +
        '</h3><span>@' + esc(store.handle || store.id) + '</span></div><span class="status ' + (store.published === false ? "pending" : "success") + '">' +
        (store.published === false ? "Local draft" : "Published") + '</span></div>' +
        '<p>' + esc(store.category || "Other") + ' · ' + (Array.isArray(store.products) ? store.products.length : 0) + ' products</p>' +
        aiDesignSummary +
        '<div class="jovan-store-card-actions"><button class="btn btn-secondary btn-sm" type="button" data-vendor-action="edit-store" data-id="' + esc(store.id) + '">Edit details</button>' +
        '<a class="btn btn-secondary btn-sm" href="' + esc(studioUrl) + '">' + (aiDesign ? "Edit AI design" : store.siteConcept ? "Rebuild AI design" : "Build with AI") + '</a>' +
        (store.published === false ? "" : '<a class="btn btn-soft btn-sm" href="' + esc(url) + '" target="_blank" rel="noopener">View store ' + icon("arrowUpRight") + '</a>') +
        '<button class="btn btn-danger btn-sm" type="button" data-vendor-action="delete-store" data-id="' + esc(store.id) + '">Delete store</button>' +
        '</div></div></article>';
    }).join("") + '</div>';
  }

  function storesPage() {
    const store = data.stores.find(function (item) { return item.id === editor.storeId; }) || null;
    const aiStore = store || data.stores[0] || null;
    const studioUrl = "../../ai-studio.html" + (aiStore ? "?store=" + encodeURIComponent(aiStore.id) : "");
    const hasDesign = aiStore && aiStore.siteDesign && typeof aiStore.siteDesign === "object";
    const studioTitle = hasDesign ? "Edit this store’s AI design" : "Build an AI storefront design";
    const studioDescription = hasDesign
      ? "Your AI design is saved with " + String(aiStore.name || "this storefront") + ". Edit its visual direction in AI Studio, then manage listings, promotions, and orders here."
      : "Build or refine an AI design for " + (aiStore ? String(aiStore.name || "this storefront") : "your business") + ". Its listings, promotions, and orders remain manageable in this dashboard.";
    return '<div class="page" id="page-stores">' +
      pageHeaderMarkup({
        eyebrow: "Store management",
        title: "Your storefront, <em>your rules.</em>",
        subtitle: "Create multiple storefronts, manage your public information and imagery, and publish updates directly from your workspace.",
        actions: '<button class="btn btn-primary" type="button" data-vendor-action="new-store">' + icon("plus") + ' Create storefront</button>'
      }) + connectionNotice("stores") +
      (editor.storeFormOpen ? storeFormMarkup(store) : panel("Your storefronts", data.stores.length + " published store" + (data.stores.length === 1 ? "" : "s"), storeCardsMarkup())) +
      '<div class="jovan-store-builder-callout"><span>' + icon("sparkles") + '</span><div><strong>' + esc(studioTitle) + '</strong><p>' + esc(studioDescription) + '</p></div><a class="btn btn-secondary btn-sm" href="' + esc(studioUrl) + '">' + (hasDesign ? "Edit AI design" : "Open AI Studio") + ' ' + icon("arrowRight") + '</a></div></div>';
  }

  function productFormMarkup(store, product) {
    const rates = window.JovanCommissionRates;
    const categories = rates ? rates.categories : [];
    const categoryValue = product && product.commissionCategory || "others";
    const categoryOptions = categories.map(function (category) {
      return '<option value="' + esc(category.id) + '"' + (category.id === categoryValue ? " selected" : "") + '>' +
        esc(category.name) + ' · ' + (category.basisPoints / 100) + '%</option>';
    }).join("");
    return '<section class="panel jovan-editor-panel"><div class="panel-head"><div><h2 class="panel-title">' +
      (product ? "Edit product or service" : "Add a product or service") + '</h2><p class="panel-sub">Add the details customers need to make a confident choice.</p></div></div>' +
      '<form class="jovan-editor-form" id="vendor-product-form" data-product-id="' + esc(product && product.id || "") + '">' +
      '<div class="jovan-editor-grid"><label>Storefront<select name="storeId" required>' + data.stores.map(function (item) {
        return '<option value="' + esc(item.id) + '"' + (store && item.id === store.id ? " selected" : "") + '>' + esc(item.name || "Your storefront") + '</option>';
      }).join("") + '</select></label><label>Listing type<select name="kind"><option value="product"' + (!product || product.kind !== "service" ? " selected" : "") + '>Physical or digital product</option><option value="service"' + (product && product.kind === "service" ? " selected" : "") + '>Bespoke service</option></select></label>' +
      '<label>Listing name<input name="name" maxlength="120" required value="' + esc(product && product.name || "") + '" placeholder="e.g. Signature celebration cake"></label>' +
      '<label>Price<input name="price" type="number" min="0" step="0.01" required value="' + esc(product && product.price != null ? String(product.price) : "") + '" placeholder="25000"></label>' +
      '<label>Currency<select name="currency"><option value="NGN"' + (!product || product.currency !== "USD" ? " selected" : "") + '>NGN ₦</option><option value="USD"' + (product && product.currency === "USD" ? " selected" : "") + '>USD $</option></select></label>' +
      '<label>Commission category<select name="commissionCategory" required>' + categoryOptions + '</select><small>JOVAN applies this category rate to eligible verified online sales.</small></label>' +
      '<label>Stock quantity<input name="stock" type="number" min="0" step="1" value="' + esc(product && product.stock != null ? String(product.stock) : "") + '" placeholder="Leave blank for made to order"></label>' +
      '<label class="jovan-editor-wide">Description<textarea name="description" rows="4" maxlength="2000" placeholder="Product details, materials, sizing, or service scope.">' + esc(product && (product.description || product.longDescription) || "") + '</textarea></label>' +
      '<label class="jovan-editor-wide">Product image URL<input name="imageUrl" type="url" maxlength="1000" value="' + esc(product && product.image && !/^data:image\\//i.test(product.image) ? product.image : "") + '" placeholder="https://…"><small>Or choose an image file below.</small></label>' +
      '<label class="jovan-editor-wide">Upload product image<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG, or WebP; up to 8 MB. Images are resized before upload.</small>' +
      (product && product.image ? '<img class="jovan-image-preview" src="' + esc(product.image) + '" alt="Current product image">' : '') +
      '<span class="jovan-file-preview" data-preview-for="imageFile"></span><span class="jovan-checkbox"><input type="checkbox" name="removeImage"> Remove current image</span></label></div>' +
      '<p class="jovan-editor-error" role="alert" hidden></p><div class="jovan-editor-actions">' +
      '<button class="btn btn-secondary" type="button" data-vendor-action="cancel-product-edit">Cancel</button>' +
      (product ? '<button class="btn btn-danger btn-sm" type="button" data-vendor-action="remove-product" data-id="' + esc(product.id) + '">Remove listing</button>' : '') +
      '<button class="btn btn-primary" type="submit">' + (product ? "Save listing" : "Add listing") + '</button></div></form></section>';
  }

  function productsPage() {
    const allProducts = data.stores.reduce(function (all, store) {
      return all.concat((Array.isArray(store.products) ? store.products : []).map(function (product) {
        return Object.assign({ storeId: store.id, storeName: store.name || "Your store", category: store.category || "Other" }, product);
      }));
    }, []);
    const editingProduct = editor.productId ? allProducts.find(function (product) { return product.id === editor.productId; }) : null;
    const editingStore = editingProduct ? data.stores.find(function (store) { return store.id === editingProduct.storeId; }) : data.stores[0];
    const cards = allProducts.length
      ? '<div class="jovan-product-grid">' + allProducts.map(function (product) {
        const commission = window.JovanCommissionRates && window.JovanCommissionRates.resolve(product.commissionCategory);
        return '<article class="jovan-product-card">' + (product.image
          ? '<img class="jovan-product-art" src="' + esc(product.image) + '" alt="' + esc(product.name || "Product") + '">'
          : '<div class="jovan-product-art jovan-product-art-empty">' + icon("package") + '</div>') +
          '<div class="jovan-product-card-content"><div class="jovan-product-card-title"><h3>' + esc(product.name || "Untitled listing") + '</h3><strong>' +
          esc(formatCurrency(Number(product.price) || 0, 0)) + '</strong></div><p>' + esc(product.storeName) + ' · ' +
          (product.kind === "service" ? "Service" : "Product") + '</p><p class="jovan-product-description">' +
          esc(product.description || product.longDescription || "No description added yet.") + '</p><div class="jovan-product-meta"><span>' +
          esc(commission ? commission.name + " · " + (commission.basisPoints / 100) + "% fee" : product.category) + '</span><span>' +
          (product.stock == null ? "Made to order" : esc(String(product.stock)) + " in stock") + '</span></div>' +
          '<button class="btn btn-secondary btn-sm" type="button" data-vendor-action="edit-product" data-id="' + esc(product.id) + '">Edit listing</button></div></article>';
      }).join("") + '</div>'
      : emptyState("No products listed yet", data.stores.length ? "Add your first product or bespoke service here." : "Create a storefront before adding products.");
    return '<div class="page" id="page-products">' +
      pageHeaderMarkup({
        eyebrow: "Your catalog",
        title: "Products that <em>move you forward.</em>",
        subtitle: "Add, edit, photograph, price, and categorize every product or service in your storefronts.",
        actions: data.stores.length
          ? '<button class="btn btn-primary" type="button" data-vendor-action="new-product">' + icon("plus") + ' Add product</button>'
          : '<button class="btn btn-primary" type="button" data-vendor-action="new-store">Create storefront first</button>'
      }) + connectionNotice("stores") +
      (editor.productFormOpen && data.stores.length ? productFormMarkup(editingStore, editingProduct) : '') +
      panel("Your listings", allProducts.length + " product" + (allProducts.length === 1 ? "" : "s") + " across your storefronts", cards) +
      '</div>';
  }

  function vendorPricingPage() {
    const rates = window.JovanCommissionRates;
    const table = rates && rates.categories.length
      ? '<div class="table-wrap"><table class="data-table"><thead><tr><th>Product category</th><th class="num">JOVAN commission</th></tr></thead><tbody>' +
        rates.categories.map(function (category) {
          return '<tr><td>' + esc(category.name) + '</td><td class="num">' + (category.basisPoints / 100) + '%</td></tr>';
        }).join("") + '</tbody></table></div>'
      : emptyState("Fee schedule unavailable", "Reload the page or visit the public vendor pricing page.");
    return '<div class="page" id="page-pricing">' +
      pageHeaderMarkup({
        eyebrow: "Vendor pricing",
        title: "Clear fees. <em>No monthly vendor fee.</em>",
        subtitle: "Store creation and product listings are free. JOVAN earns a category-based commission from eligible successful, verified Paystack sales."
      }) + '<div class="stat-grid">' +
      statCard("Monthly vendor fee", "₦0", "No subscription to keep your store open", "wallet", true) +
      statCard("Commission range", rates ? (Math.min.apply(null, rates.categories.map(function (item) { return item.basisPoints; })) / 100) + "–" +
        (Math.max.apply(null, rates.categories.map(function (item) { return item.basisPoints; })) / 100) + "%" : "—", "Depends on the product category", "chart", false) +
      statCard("AI Studio Plus", "₦9,500", "Separate optional plan · 200 AI actions/day", "sparkles", false) +
      '</div>' + panel("Category fee schedule", "Commission is deducted from the vendor payout. Paystack processing fees are separate.", table) +
      '<div class="jovan-pricing-links"><a class="btn btn-secondary" href="../../pricing.html#commission-rates">Full vendor pricing details ' + icon("arrowUpRight") + '</a>' +
      '<a class="btn btn-soft" href="../../pricing.html#ai-studio-plans">AI Studio plan details ' + icon("arrowUpRight") + '</a></div></div>';
  }

  async function vendorPaymentRequest(method, body) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("Secure payment settings are unavailable. Contact JOVAN Support.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account that owns these payout details.");
    }
    const response = await fetch("../../api/payments/payouts", {
      method: method,
      headers: {
        Authorization: "Bearer " + secureSession.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return window.JovanApi.readResponse(response, "Payment Methods");
  }
  async function vendorCheckoutMethodRequest(method, body) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("Secure customer payment settings are unavailable. Contact JOVAN Support.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account that owns these customer payment settings.");
    }
    const response = await fetch("../../api/payments/vendor-checkout-methods", {
      method: method,
      headers: {
        Authorization: "Bearer " + secureSession.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return window.JovanApi.readResponse(response, "Customer payment method");
  }

  async function vendorExternalOrderRequest(body) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("Secure vendor order access is unavailable.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account that owns these orders.");
    }
    const response = await fetch("../../api/payments/vendor-external-orders", {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + secureSession.access_token,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return window.JovanApi.readResponse(response, "Vendor-managed orders");
  }

  function paymentMethodsPage() {
    if (!data.payments && !data.paymentsLoading && !data.errors.payments) {
      data.paymentsLoading = true;
      vendorPaymentRequest("GET").then(function (result) {
        data.payments = result;
      }).catch(function (error) {
        data.errors.payments = "";
        console.error("Could not load vendor Payment Methods:", error);
      }).finally(function () {
        data.paymentsLoading = false;
        if (window.location.hash.replace(/^#\/?/, "").split("?")[0] === "payments") render();
      });
    }
    if (!data.checkoutMethod && !data.checkoutMethodLoading && !data.errors.checkoutMethod) {
      data.checkoutMethodLoading = true;
      vendorCheckoutMethodRequest("GET").then(function (result) {
        data.checkoutMethod = result.method || {};
      }).catch(function (error) {
        data.errors.checkoutMethod = error.message || "Customer payment settings could not be loaded.";
      }).finally(function () {
        data.checkoutMethodLoading = false;
        if (window.location.hash.replace(/^#\/?/, "").split("?")[0] === "payments") render();
      });
    }

    const paymentData = data.payments;
    const checkoutMethod = data.checkoutMethod || {};
    const savedAccount = paymentData && paymentData.account;
    const bankOptions = paymentData && Array.isArray(paymentData.banks)
      ? paymentData.banks.map(function (bank) {
        return '<option value="' + esc(bank.code) + '">' + esc(bank.name) + '</option>';
      }).join("")
      : "";
    const savedSummary = savedAccount
      ? '<div class="jovan-payout-summary" role="status"><span class="jovan-payout-check" aria-hidden="true">' + icon("checkCircle") +
        '</span><div><strong>' + esc(savedAccount.account_name) + '</strong><p>' + esc(savedAccount.bank_name) +
        ' · Account ending ' + esc(savedAccount.last_four) + '</p><small>Verified payout account</small></div></div>'
      : '<p class="panel-sub jovan-payout-empty">No payout account saved yet. Add one below so eligible vendor payouts can be sent to you.</p>';
    const error = "";
    const form = paymentData
      ? '<form id="vendor-payment-method-form" class="jovan-payout-form"><label>Bank<select name="bank_code" required><option value="">Choose your bank</option>' +
        bankOptions + '</select></label><label>10-digit account number<input name="account_number" type="text" inputmode="numeric" autocomplete="off" maxlength="10" pattern="[0-9]{10}" required></label>' +
        '<p class="jovan-payout-note">Paystack verifies the account name. Your full account number is not shown after saving; the dashboard displays only the bank, account name, and last four digits.</p>' +
        '<p id="vendor-payment-method-status" role="status" aria-live="polite"></p><button class="btn btn-primary" type="submit">Verify &amp; save payout account ' +
        icon("arrowRight") + '</button></form>'
      : data.paymentsLoading
        ? '<p class="panel-sub" role="status" aria-live="polite">Loading your secure payout settings…</p>'
        : "";
    const customerMethodForm = data.checkoutMethod
      ? '<form id="vendor-checkout-method-form" class="jovan-payout-form"><label>How customers pay<select name="method"><option value="vendor_paystack_link"' +
        (checkoutMethod.method === "vendor_paystack_link" || !checkoutMethod.method ? " selected" : "") + '>My Paystack payment link</option><option value="bank_transfer"' +
        (checkoutMethod.method === "bank_transfer" ? " selected" : "") + '>Direct bank transfer</option></select></label>' +
        '<div data-customer-method-fields="vendor_paystack_link"' + (checkoutMethod.method === "bank_transfer" ? ' hidden' : '') + '><label>Paystack payment-page URL<input name="paystack_url" type="url" maxlength="500"' + (checkoutMethod.method === "bank_transfer" ? '' : ' required') + ' value="' + esc(checkoutMethod.paystack_url || "") + '" placeholder="https://paystack.com/pay/…"></label></div>' +
        '<div data-customer-method-fields="bank_transfer"' + (checkoutMethod.method === "bank_transfer" ? '' : ' hidden') + '><label>Bank name<input name="bank_name" maxlength="120"' + (checkoutMethod.method === "bank_transfer" ? ' required' : '') + ' value="' + esc(checkoutMethod.bank_name || "") + '"></label>' +
        '<label>Account name<input name="account_name" maxlength="160"' + (checkoutMethod.method === "bank_transfer" ? ' required' : '') + ' value="' + esc(checkoutMethod.account_name || "") + '"></label>' +
        '<label>10-digit account number<input name="account_number" inputmode="numeric" maxlength="10" pattern="[0-9]{10}"' + (checkoutMethod.method === "bank_transfer" ? ' required' : '') + ' value="' + esc(checkoutMethod.account_number || "") + '"></label></div>' +
        '<p class="panel-sub">This is how customers pay you directly. JOVAN shows your details only inside a customer’s private order flow and does not process or independently verify payment.</p>' +
        '<p id="vendor-checkout-method-status" role="status" aria-live="polite"></p><button class="btn btn-primary" type="submit">Save customer payment method ' + icon("arrowRight") + '</button></form>'
      : data.checkoutMethodLoading
        ? '<p class="panel-sub" role="status" aria-live="polite">Loading customer payment settings…</p>'
        : '<p class="jovan-payout-error" role="alert">' + esc(data.errors.checkoutMethod || "Customer payment settings are unavailable.") + '</p>';

    return '<div class="page" id="page-payments">' +
      pageHeaderMarkup({
        eyebrow: "Private vendor payout settings",
        title: "Payment <em>Methods.</em>",
        subtitle: "Set the Paystack link or bank account customers use to pay you. This is separate from any legacy JOVAN payout account."
      }) +
      panel("Customer payment method", "Choose how customers pay you. This is separate from the bank account used for any eligible JOVAN payouts.", customerMethodForm) +
      panel("Keep your payment details safe", "A few important things to know",
        '<ul class="jovan-payout-guidance"><li>Use your own public Paystack payment page or bank account for customer payments.</li>' +
        '<li>JOVAN records the order and vendor confirmation but does not process or independently verify customer payments.</li>' +
        '<li>Never share your full account number, password, one-time code, or bank login in Support messages.</li></ul>' +
        '<a class="btn btn-secondary" href="../../support.html">Contact JOVAN Support ' + icon("arrowUpRight") + '</a>') +
      '</div>';
  }

  function promotionFormMarkup() {
    return '<section class="panel jovan-editor-panel"><div class="panel-head"><div><h2 class="panel-title">Create a storefront banner</h2>' +
      '<p class="panel-sub">Promote a new arrival, seasonal collection, or offer on your store page.</p></div></div>' +
      '<form class="jovan-editor-form" id="vendor-promotion-form"><div class="jovan-editor-grid"><label>Storefront<select name="storeId" required>' +
      data.stores.map(function (store) { return '<option value="' + esc(store.id) + '">' + esc(store.name || "Your storefront") + '</option>'; }).join("") +
      '</select></label><label>Promotion title<input name="title" maxlength="70" required placeholder="Weekend special"></label>' +
      '<label>Short label<input name="kicker" maxlength="40" placeholder="NEW ARRIVAL"></label>' +
      '<label>Promotion link<input name="link" type="url" maxlength="1000" placeholder="https://…"></label>' +
      '<label class="jovan-editor-wide">Description<textarea name="description" rows="3" maxlength="240" required placeholder="Tell customers what makes this offer worth a look."></textarea></label>' +
      '<label>Visibility<select name="active"><option value="true">Show on my store</option><option value="false">Save as hidden</option></select></label>' +
      '<label>Banner image<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp"><small>Optional JPG, PNG, or WebP up to 8 MB.</small><span class="jovan-file-preview" data-preview-for="imageFile"></span></label></div>' +
      '<p class="jovan-editor-error" role="alert" hidden></p><div class="jovan-editor-actions"><button class="btn btn-secondary" type="button" data-vendor-action="cancel-promotion">Cancel</button>' +
      '<button class="btn btn-primary" type="submit">Save promotion</button></div></form></section>';
  }

  function marketingPage() {
    const promotions = data.stores.reduce(function (all, store) {
      return all.concat((store.promotions || []).map(function (promotion) {
        return Object.assign({ storeId: store.id, storeName: store.name || "Your store" }, promotion);
      }));
    }, []);
    const content = promotions.length
      ? '<div class="jovan-promotion-list">' + promotions.map(function (promotion) {
        return '<article class="jovan-promotion-card">' + (promotion.image
          ? '<img src="' + esc(promotion.image) + '" alt="' + esc(promotion.title || "Promotion") + '">'
          : '<div class="jovan-promotion-art">' + icon("megaphone") + '</div>') +
          '<div><div class="jovan-promotion-heading"><h3>' + esc(promotion.title || "Store promotion") + '</h3><span class="status ' +
          (promotion.active === false ? "pending" : "success") + '">' + (promotion.active === false ? "Hidden" : "Visible") + '</span></div>' +
          '<p>' + esc(promotion.description || "") + '</p><small>' + esc(promotion.storeName) +
          (promotion.kicker ? ' · ' + esc(promotion.kicker) : '') + '</small></div>' +
          '<button class="btn btn-danger btn-sm" type="button" data-vendor-action="remove-promotion" data-id="' + esc(promotion.id) +
          '" data-store-id="' + esc(promotion.storeId) + '">Remove</button></article>';
      }).join("") + '</div>'
      : emptyState("No storefront promotions yet", "Create a banner to highlight something in your store.");
    return '<div class="page" id="page-marketing">' +
      pageHeaderMarkup({
        eyebrow: "Storefront marketing",
        title: "Bring your storefront <em>to life.</em>",
        subtitle: "Manage public promotional banners for new arrivals, collections, and special offers.",
        actions: data.stores.length
          ? '<button class="btn btn-primary" type="button" data-vendor-action="new-promotion">' + icon("plus") + ' New promotion</button>'
          : '<button class="btn btn-primary" type="button" data-vendor-action="new-store">Create storefront first</button>'
      }) + (editor.promotionFormOpen && data.stores.length ? promotionFormMarkup() : '') +
      panel("Your storefront promotions", promotions.length + " promotion" + (promotions.length === 1 ? "" : "s"), content) +
      '</div>';
  }

  function analyticsPage() {
    return '<div class="page" id="page-analytics">' +
      pageHeaderMarkup({
        eyebrow: "Your business, in focus",
        title: "Store <em>analytics.</em>",
        subtitle: "Only confirmed online orders and recorded store activity are included."
      }) + connectionNotice("analytics") + statsMarkup(data.analytics && data.analytics.metrics) +
      '<div class="overview-grid">' +
      panel("Sales over time", "Confirmed online sales · Nigerian naira", chartMarkup(data.analytics && data.analytics.metrics)) +
      panel("Top products", "Ranked by confirmed sales", (data.analytics && data.analytics.metrics && data.analytics.metrics.top_products_by_revenue || []).length
        ? '<div class="compact-list">' + data.analytics.metrics.top_products_by_revenue.map(function (item) {
          return '<div class="compact-row"><span><strong>' + esc(item.name || "Product") + '</strong><small>' + Number(item.units_sold || 0) +
            ' sold</small></span><b>' + esc(money(item.revenue_kobo)) + '</b></div>';
        }).join("") + '</div>'
        : emptyState("No sales to analyze yet", "Your confirmed orders will appear here.")) +
      '</div></div>';
  }

  function aistudioPage() {
    const store = data.stores[0] || null;
    const studioUrl = "../../ai-studio.html" + (store ? "?store=" + encodeURIComponent(store.id) : "");
    return '<div class="page" id="page-aistudio">' +
      pageHeaderMarkup({
        eyebrow: "Store builder",
        title: "Build a storefront <em>that feels like you.</em>",
        subtitle: "Draft or refine your storefront design, then manage its public details and product listings in this dashboard.",
        actions: '<a class="btn btn-primary" href="' + esc(studioUrl) + '">Open AI Studio ' + icon("arrowRight") + '</a>'
      }) + panel("Your store, your direction", "Store creation and editing are handled in JOVAN AI Studio",
        '<p class="panel-sub">AI designs stay attached to their selected storefront. Manage its profile, products, promotions, orders, analytics, and pricing from the dashboard, or reopen AI Studio to refine its design.</p><div class="jovan-pricing-links"><button class="btn btn-secondary" type="button" data-route="stores">Manage storefronts ' + icon("arrowRight") + '</button><button class="btn btn-soft" type="button" data-route="products">Manage products ' + icon("arrowRight") + '</button><button class="btn btn-soft" type="button" data-route="marketing">Manage promotions ' + icon("arrowRight") + '</button><button class="btn btn-soft" type="button" data-route="commerce">View orders ' + icon("arrowRight") + '</button><button class="btn btn-soft" type="button" data-route="pricing">View vendor pricing ' + icon("arrowRight") + '</button></div><a class="btn btn-secondary" href="' + esc(studioUrl) + '">Continue to AI Studio ' + icon("arrowRight") + '</a>') +
      '</div>';
  }

  function accountPage() {
    return '<div class="page" id="page-account">' +
      pageHeaderMarkup({
        eyebrow: "Vendor account",
        title: "Your JOVAN <em>account.</em>",
        subtitle: "Account details, secure sign-out, and account deletion."
      }) + panel("Profile", "Signed-in vendor", '<div class="compact-list"><div class="compact-row"><span><strong>Name</strong></span><b>' +
        esc(account.name || "Vendor") + '</b></div><div class="compact-row"><span><strong>Email</strong></span><b>' +
        esc(account.email || "Not available") + '</b></div></div><button class="btn btn-secondary" type="button" data-action="logout">' +
        icon("logout") + ' Sign out</button>') +
      '<section class="panel jovan-account-danger"><div class="panel-head"><div><h2 class="panel-title">Delete your account</h2>' +
      '<p class="panel-sub">This permanently removes your vendor login, retires your public storefronts, and removes payout details and uploaded files. Payment and order records may be retained for accounting, refunds, disputes, and legal obligations.</p></div></div>' +
      '<form id="delete-account-form" class="jovan-account-delete-form"><label>Current password<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label>' +
      '<label>Type DELETE to confirm<input name="confirmation" type="text" autocomplete="off" required maxlength="6" pattern="DELETE" aria-describedby="account-delete-help"></label>' +
      '<small id="account-delete-help">Your account cannot be restored after deletion. Pending payments, payouts, and disputes must be resolved first.</small>' +
      '<p class="jovan-account-delete-status" id="account-delete-status" role="status" aria-live="polite"></p>' +
      '<a class="jovan-account-delete-support" href="../../support.html">Contact Support before deleting</a>' +
      '<button class="btn btn-danger" type="submit">Permanently delete account</button></form></section>' +
      '</div>';
  }

  function clearDashboardTourQuery() {
    const url = new URL(window.location.href);
    url.searchParams.delete("tutorial");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }

  function renderDashboardTour() {
    if (!dashboardTour.open) return;
    let root = document.getElementById("jovan-dashboard-tour-root");
    if (!root) {
      root = document.createElement("div");
      root.id = "jovan-dashboard-tour-root";
      document.body.appendChild(root);
    }
    const step = dashboardTour.steps[dashboardTour.index];
    const total = dashboardTour.steps.length;
    const progress = Math.round((dashboardTour.index + 1) / total * 100);
    root.innerHTML = '<div class="jovan-tour-scrim"><section class="jovan-tour-card" role="dialog" aria-modal="true" aria-labelledby="jovan-tour-title" tabindex="-1">' +
      '<div class="jovan-tour-top"><span class="eyebrow">YOUR DASHBOARD TOUR</span><button type="button" class="jovan-tour-close" data-tour-action="skip" aria-label="Skip dashboard tour">×</button></div>' +
      '<div class="jovan-tour-progress" role="progressbar" aria-label="Dashboard tour progress" aria-valuemin="1" aria-valuemax="' + total + '" aria-valuenow="' +
      (dashboardTour.index + 1) + '"><span style="width:' + progress + '%"></span></div><p class="jovan-tour-step" aria-live="polite">STEP ' +
      (dashboardTour.index + 1) + ' OF ' + total + '</p><h2 id="jovan-tour-title">' + esc(step.title) + '</h2><p class="jovan-tour-copy">' +
      esc(step.body) + '</p><div class="jovan-tour-actions">' +
      '<button class="btn btn-soft" type="button" data-tour-action="previous"' + (dashboardTour.index === 0 ? " disabled" : "") + '>Back</button>' +
      '<div class="jovan-tour-actions-next">' +
      '<button class="btn btn-secondary" type="button" data-tour-action="visit">' + esc(step.label) + '</button>' +
      '<button class="btn btn-primary" type="button" data-tour-action="' + (dashboardTour.index === total - 1 ? "finish" : "next") + '">' +
      (dashboardTour.index === total - 1 ? "Finish tour" : "Next") + ' ' + icon("arrowRight") + '</button></div></div>' +
      '<button type="button" class="jovan-tour-skip" data-tour-action="skip">Skip tutorial</button></section></div>';
    const dialog = root.querySelector(".jovan-tour-card");
    if (dialog) dialog.focus({ preventScroll: true });
  }

  function finishDashboardTour() {
    if (!dashboardTour.open) return;
    dashboardTour.open = false;
    try { localStorage.setItem("jovan.vendor-dashboard-tour.v1." + accountAuthId, "complete"); }
    catch (error) { console.error("Could not save dashboard tour progress:", error); }
    const root = document.getElementById("jovan-dashboard-tour-root");
    if (root) root.remove();
    clearDashboardTourQuery();
    if (dashboardTour.returnFocus && dashboardTour.returnFocus.isConnected) dashboardTour.returnFocus.focus();
  }

  window.JOVAN_VENDOR_START_TOUR = function () {
    if (!account || account.role !== "vendor" || new URLSearchParams(window.location.search).get("tutorial") !== "vendor") return;
    let completed = false;
    try {
      completed = localStorage.getItem("jovan.vendor-dashboard-tour.v1." + accountAuthId) === "complete";
    } catch (error) {
      console.error("Could not read dashboard tour progress:", error);
    }
    if (completed) {
      clearDashboardTourQuery();
      return;
    }
    dashboardTour.index = 0;
    dashboardTour.open = true;
    dashboardTour.returnFocus = document.activeElement;
    renderDashboardTour();
  };

  document.addEventListener("click", function (event) {
    const action = event.target instanceof Element ? event.target.closest("[data-tour-action]") : null;
    if (!action || !dashboardTour.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const intent = action.getAttribute("data-tour-action");
    if (intent === "skip" || intent === "finish") {
      finishDashboardTour();
    } else if (intent === "next") {
      dashboardTour.index = Math.min(dashboardTour.index + 1, dashboardTour.steps.length - 1);
      renderDashboardTour();
    } else if (intent === "previous") {
      dashboardTour.index = Math.max(0, dashboardTour.index - 1);
      renderDashboardTour();
    } else if (intent === "visit") {
      navigate(dashboardTour.steps[dashboardTour.index].route);
      renderDashboardTour();
    }
  });

  document.addEventListener("keydown", function (event) {
    if (!dashboardTour.open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      finishDashboardTour();
      return;
    }
    if (event.key !== "Tab") return;
    const dialog = document.querySelector(".jovan-tour-card");
    const focusable = dialog ? Array.from(dialog.querySelectorAll("button:not(:disabled)")) : [];
    if (!focusable.length) return;
    if (event.shiftKey && (document.activeElement === focusable[0] || document.activeElement === dialog)) {
      event.preventDefault();
      focusable[focusable.length - 1].focus();
    } else if (!event.shiftKey && (document.activeElement === focusable[focusable.length - 1] || document.activeElement === dialog)) {
      event.preventDefault();
      focusable[0].focus();
    }
  });

  function makeId(prefix) {
    const token = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
    return prefix + "-" + token.toLowerCase();
  }

  function normalizeHandle(value) {
    return String(value || "").trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function showEditorError(form, message) {
    const error = form.querySelector(".jovan-editor-error");
    if (!error) return;
    error.textContent = message;
    error.hidden = false;
  }

  function compressVendorImage(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      return Promise.reject(new Error("Choose a JPG, PNG, or WebP image."));
    }
    if (file.size > 8 * 1024 * 1024) return Promise.reject(new Error("Choose an image smaller than 8 MB."));
    return new Promise(function (resolve, reject) {
      const source = URL.createObjectURL(file);
      const image = new Image();
      image.onload = function () {
        const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext("2d");
        if (!context) {
          URL.revokeObjectURL(source);
          reject(new Error("Your browser could not prepare this image."));
          return;
        }
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(function (blob) {
          URL.revokeObjectURL(source);
          if (!blob) {
            reject(new Error("Your browser could not compress this image."));
            return;
          }
          resolve(blob);
        }, "image/webp", 0.84);
      };
      image.onerror = function () {
        URL.revokeObjectURL(source);
        reject(new Error("This image could not be opened. Choose another file."));
      };
      image.src = source;
    });
  }

  async function uploadVendorImage(file, storeId, label) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("The secure image service is unavailable. Try again when JOVAN is online.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureUser = sessionResult.data.session && sessionResult.data.session.user;
    if (!secureUser || secureUser.id !== accountAuthId) throw new Error("Sign in to the vendor account that owns this storefront before uploading images.");
    const blob = await compressVendorImage(file);
    const objectPath = secureUser.id + "/" + storeId + "/" + label + "-" + makeId("image") + ".webp";
    const result = await supabase.storage.from("jovan-store-images").upload(objectPath, blob, {
      cacheControl: "3600",
      contentType: "image/webp",
      upsert: false
    });
    if (result.error) {
      console.error("Could not upload a vendor storefront image:", result.error.message);
      throw new Error("Image upload failed. Confirm the jovan-store-images bucket and policies are installed, then retry.");
    }
    const publicUrl = supabase.storage.from("jovan-store-images").getPublicUrl(objectPath).data.publicUrl;
    if (!publicUrl) throw new Error("The image uploaded, but JOVAN did not return its public image URL.");
    return publicUrl;
  }

  async function ensureHandleAvailable(handle, storeId, supabase) {
    const result = await supabase.from("jovan_public_stores")
      .select("store_id")
      .filter("store_data->>handle", "eq", handle)
      .limit(2);
    if (result.error) throw new Error("Could not verify that this store handle is available: " + result.error.message);
    if ((result.data || []).some(function (row) { return row.store_id !== storeId; })) {
      throw new Error("That store handle is already in use. Choose another handle.");
    }
  }

  function publicStorePayload(store) {
    const safe = Object.assign({}, store, { published: true });
    [
      "bankName", "accountName", "accountNumber", "vendorEmail", "bank_name", "account_name",
      "account_number", "vendor_email", "paymentDetails", "payment_details", "bankDetails",
      "bank_details", "payoutAccount", "payout_account"
    ].forEach(function (key) { delete safe[key]; });
    return safe;
  }

  async function externalizeLegacyImages(store) {
    const updated = Object.assign({}, store);
    async function moveImage(value, label) {
      if (typeof value !== "string" || value.indexOf("data:image/") !== 0) return value;
      const response = await fetch(value);
      if (!response.ok) throw new Error("A saved image could not be prepared for publishing.");
      const blob = await response.blob();
      const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
      return uploadVendorImage(new File([blob], label + "." + extension, { type: blob.type }), store.id, label);
    }
    for (const field of ["logoImage", "bannerImage"]) {
      updated[field] = await moveImage(updated[field], field);
    }
    for (const field of ["products", "promotions", "portfolio"]) {
      if (!Array.isArray(updated[field])) continue;
      const items = [];
      for (let index = 0; index < updated[field].length; index += 1) {
        const item = updated[field][index];
        if (!item || typeof item !== "object") {
          items.push(item);
          continue;
        }
        items.push(Object.assign({}, item, {
          image: await moveImage(item.image, field + "-" + (item.id || index))
        }));
      }
      updated[field] = items;
    }
    return updated;
  }

  async function publishStoreRecord(store) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("The JOVAN store service is not configured. Your changes were not published.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureUser = sessionResult.data.session && sessionResult.data.session.user;
    if (!secureUser || secureUser.id !== accountAuthId || store.ownerId !== secureUser.id) {
      throw new Error("Sign in to the vendor account that owns this storefront before publishing.");
    }
    const existing = await supabase.from("jovan_public_stores")
      .select("owner_id,deleted_at")
      .eq("store_id", store.id)
      .maybeSingle();
    if (existing.error) throw new Error("Could not verify storefront ownership: " + existing.error.message);
    if (existing.data && (existing.data.owner_id !== secureUser.id || existing.data.deleted_at)) {
      throw new Error("This storefront cannot be changed from the current vendor account.");
    }
    await ensureHandleAvailable(store.handle, store.id, supabase);
    const timestamp = new Date().toISOString();
    const withHostedImages = await externalizeLegacyImages(Object.assign({}, store, {
      createdAt: store.createdAt || timestamp,
      updatedAt: timestamp
    }));
    const published = publicStorePayload(withHostedImages);
    const row = {
      store_id: published.id,
      owner_id: secureUser.id,
      store_data: published,
      store_name: String(published.name || ""),
      store_category: String(published.category || "Other"),
      store_description: String(published.description || ""),
      store_theme: /^#[0-9a-f]{6}$/i.test(published.theme || "") ? published.theme : "#b66a3d",
      banner_image: String(published.bannerImage || ""),
      logo_image: String(published.logoImage || ""),
      listing_count: (published.products || []).length + (published.portfolio || []).length,
      created_at: published.createdAt,
      updated_at: timestamp
    };
    let result = await supabase.from("jovan_public_stores").upsert(row, { onConflict: "store_id" });
    if (result.error && /column .*store_(name|category|description|theme)|column .*listing_count|column .*banner_image|column .*logo_image/i.test(result.error.message || "")) {
      const legacyRow = Object.assign({}, row);
      ["store_name", "store_category", "store_description", "store_theme", "banner_image", "logo_image", "listing_count"].forEach(function (key) {
        delete legacyRow[key];
      });
      result = await supabase.from("jovan_public_stores").upsert(legacyRow, { onConflict: "store_id" });
    }
    if (result.error) throw new Error("JOVAN could not publish this storefront: " + result.error.message);
    return Object.assign({}, published, { updatedAt: timestamp });
  }

  async function saveVendorStore(store) {
    const published = await publishStoreRecord(store);
    const savedStore = Object.assign({}, store, published);
    const nextStores = data.stores.filter(function (item) { return item.id !== savedStore.id; });
    nextStores.unshift(savedStore);
    data.stores = nextStores;
    const localStores = site.getStores().filter(function (item) {
      return item.id !== savedStore.id || (item.ownerId !== accountAuthId && item.ownerId !== account.id);
    });
    localStores.push(savedStore);
    if (!site.write(site.KEYS.stores, localStores)) {
      site.toast("Your store is live, but this browser could not update its local copy. Reload to sync it.", true);
    } else {
      await site.flush();
    }
    appState.catalog = data.stores.reduce(function (all, item) {
      return all.concat((item.products || []).map(function (product) {
        return Object.assign({ storeId: item.id, category: item.category || "Other" }, product);
      }));
    }, []);
    editor.storeFormOpen = false;
    editor.storeId = "";
    editor.productFormOpen = false;
    editor.productId = "";
    editor.promotionFormOpen = false;
    render();
    showToast("Storefront published", published.name + " is live with the latest details.");
  }

  async function submitStoreForm(form) {
    const formData = new FormData(form);
    const current = data.stores.find(function (item) { return item.id === form.dataset.storeId; }) || null;
    const storeId = current ? current.id : makeId("store");
    const name = String(formData.get("name") || "").trim();
    const handle = normalizeHandle(formData.get("handle"));
    const category = String(formData.get("category") || "").trim();
    const description = String(formData.get("description") || "").trim();
    if (name.length < 2 || !handle || !category || description.length < 10) {
      throw new Error("Add a store name, valid handle, category, and an about description of at least 10 characters.");
    }
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("The JOVAN store service is not configured. Your changes were not published.");
    await ensureHandleAvailable(handle, storeId, supabase);
    let logoImage = formData.get("removeLogo") === "on" ? "" : current && current.logoImage || "";
    let bannerImage = formData.get("removeBanner") === "on" ? "" : current && current.bannerImage || "";
    const logoFile = form.elements.logoFile.files[0];
    const bannerFile = form.elements.bannerFile.files[0];
    if (logoFile) logoImage = await uploadVendorImage(logoFile, storeId, "logo");
    if (bannerFile) bannerImage = await uploadVendorImage(bannerFile, storeId, "cover");
    const timestamp = new Date().toISOString();
    const store = Object.assign({}, current || {}, {
      id: storeId,
      ownerId: accountAuthId,
      name: name,
      handle: handle,
      category: category,
      theme: String(formData.get("theme") || "#b66a3d"),
      contact: String(formData.get("contact") || "").trim(),
      description: description,
      policies: String(formData.get("policies") || "").trim(),
      instagramHandle: String(formData.get("instagramHandle") || "").trim().replace(/^@/, ""),
      snapchatHandle: String(formData.get("snapchatHandle") || "").trim().replace(/^@/, ""),
      logoImage: logoImage,
      bannerImage: bannerImage,
      products: current && Array.isArray(current.products) ? current.products : [],
      portfolio: current && Array.isArray(current.portfolio) ? current.portfolio : [],
      promotions: current && Array.isArray(current.promotions) ? current.promotions : [],
      published: true,
      createdAt: current && current.createdAt || timestamp
    });
    await saveVendorStore(store);
  }

  function validProductImageUrl(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    let parsed;
    try { parsed = new URL(text); } catch (error) { return null; }
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  }

  async function submitProductForm(form) {
    const formData = new FormData(form);
    const store = data.stores.find(function (item) { return item.id === String(formData.get("storeId") || ""); });
    if (!store) throw new Error("Choose one of your storefronts before saving this listing.");
    const name = String(formData.get("name") || "").trim();
    const price = Number(formData.get("price"));
    const currency = String(formData.get("currency") || "NGN");
    const kind = String(formData.get("kind") || "product");
    const stockText = String(formData.get("stock") || "").trim();
    const stock = stockText ? Number(stockText) : null;
    const rates = window.JovanCommissionRates;
    const commission = rates && rates.resolve(formData.get("commissionCategory"));
    if (name.length < 2 || !Number.isFinite(price) || price < 0 || !["NGN", "USD"].includes(currency) ||
      !["product", "service"].includes(kind) || !commission ||
      (stock !== null && (!Number.isInteger(stock) || stock < 0))) {
      throw new Error("Check the listing name, price, currency, commission category, and stock quantity.");
    }
    let image = validProductImageUrl(formData.get("imageUrl"));
    if (image === null) throw new Error("Enter a valid HTTP or HTTPS product image URL, or clear the field and upload a photo.");
    const productId = form.dataset.productId || makeId("product");
    const currentProduct = (store.products || []).find(function (item) { return item.id === productId; });
    if (!image && currentProduct && currentProduct.image) image = currentProduct.image;
    if (formData.get("removeImage") === "on") image = "";
    const imageFile = form.elements.imageFile.files[0];
    if (imageFile) image = await uploadVendorImage(imageFile, store.id, "product-" + productId);
    const product = Object.assign({}, currentProduct || {}, {
      id: productId,
      name: name,
      kind: kind,
      description: String(formData.get("description") || "").trim(),
      price: price,
      currency: currency,
      stock: stock,
      image: image,
      commissionCategory: commission.id,
      updatedAt: new Date().toISOString()
    });
    const products = (store.products || []).filter(function (item) { return item.id !== productId; });
    products.push(product);
    await saveVendorStore(Object.assign({}, store, { products: products }));
  }

  async function submitPromotionForm(form) {
    const formData = new FormData(form);
    const store = data.stores.find(function (item) { return item.id === String(formData.get("storeId") || ""); });
    if (!store) throw new Error("Choose one of your storefronts before creating a promotion.");
    const title = String(formData.get("title") || "").trim();
    const description = String(formData.get("description") || "").trim();
    let link = String(formData.get("link") || "").trim();
    if (link) {
      try {
        const parsed = new URL(link);
        if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
        link = parsed.href;
      } catch (error) {
        throw new Error("Enter a valid HTTP or HTTPS promotion link, or leave it blank.");
      }
    }
    if (title.length < 2 || !description) throw new Error("Add a promotion title and description.");
    let image = "";
    const imageFile = form.elements.imageFile.files[0];
    if (imageFile) image = await uploadVendorImage(imageFile, store.id, "promotion-" + makeId("banner"));
    const promotions = Array.isArray(store.promotions) ? store.promotions.slice() : [];
    promotions.unshift({
      id: makeId("promotion"),
      title: title,
      kicker: String(formData.get("kicker") || "").trim(),
      description: description,
      link: link,
      image: image,
      active: formData.get("active") !== "false",
      createdAt: new Date().toISOString()
    });
    await saveVendorStore(Object.assign({}, store, { promotions: promotions }));
  }

  function handleVendorAction(action, id, storeId) {
    if (action === "new-store") {
      editor.storeFormOpen = true;
      editor.storeId = "";
      editor.productFormOpen = false;
      editor.productId = "";
      navigate("stores");
      return;
    }
    if (action === "edit-store") {
      editor.storeFormOpen = true;
      editor.storeId = id || "";
      navigate("stores");
      return;
    }
    if (action === "delete-store") {
      const store = data.stores.find(function (item) { return item.id === id; });
      if (!store || !window.confirm("Delete \"" + String(store.name || "this storefront") + "\"? This cannot be undone. Past orders and inquiries will remain.")) return;
      deleteVendorStore(id).then(function (result) {
        site.toast(result.message || "Your storefront was deleted.");
      }).catch(function (error) {
        site.toast(error.message || "The storefront could not be deleted.", true);
      });
      return;
    }
    if (action === "cancel-store-edit") {
      editor.storeFormOpen = false;
      editor.storeId = "";
      render();
      return;
    }
    if (action === "new-product") {
      editor.productFormOpen = true;
      editor.productId = "";
      editor.storeFormOpen = false;
      navigate(data.stores.length ? "products" : "stores");
      if (!data.stores.length) {
        editor.storeFormOpen = true;
        render();
      }
      return;
    }
    if (action === "edit-product") {
      editor.productFormOpen = true;
      editor.productId = id || "";
      navigate("products");
      return;
    }
    if (action === "cancel-product-edit") {
      editor.productFormOpen = false;
      editor.productId = "";
      render();
      return;
    }
    if (action === "new-promotion") {
      editor.promotionFormOpen = true;
      editor.storeFormOpen = false;
      editor.productFormOpen = false;
      navigate("marketing");
      return;
    }
    if (action === "cancel-promotion") {
      editor.promotionFormOpen = false;
      render();
      return;
    }
    if (action === "remove-promotion") {
      const store = data.stores.find(function (item) { return item.id === storeId; });
      if (!store || !window.confirm("Remove this promotion from your storefront?")) return;
      const promotions = (store.promotions || []).filter(function (item) { return item.id !== id; });
      saveVendorStore(Object.assign({}, store, { promotions: promotions })).catch(function (error) {
        site.toast("Could not remove this promotion: " + error.message, true);
      });
      return;
    }
    if (action === "remove-product") {
      const store = data.stores.find(function (item) {
        return (item.products || []).some(function (product) { return product.id === id; });
      });
      if (!store || !window.confirm("Remove this listing from your storefront? Past orders will remain in your records.")) return;
      const products = store.products.filter(function (product) { return product.id !== id; });
      saveVendorStore(Object.assign({}, store, { products: products })).catch(function (error) {
        site.toast("Could not remove this listing: " + error.message, true);
      });
    }
  }

  window.pageForRoute = function (route) {
    if (route === "commerce") return commercePage();
    if (route === "stores") return storesPage();
    if (route === "products") return productsPage();
    if (route === "marketing") return marketingPage();
    if (route === "analytics") return analyticsPage();
    if (route === "aistudio") return aistudioPage();
    if (route === "pricing") return vendorPricingPage();
    if (route === "payments") return paymentMethodsPage();
    if (route === "account") return accountPage();
    return overviewPage();
  };

  window.sidebarView = function (route) {
    const nav = NAV_ITEMS.map(function (item) {
      const active = item.id === route;
      return '<button class="nav-item' + (active ? " active" : "") + '" data-route="' + esc(item.id) +
        '" aria-current="' + (active ? "page" : "false") + '">' + icon(item.icon) + '<span>' +
        esc(item.label) + '</span></button>';
    }).join("");
    return '<aside class="sidebar" id="dashboard-sidebar" aria-label="Vendor workspace navigation"><div class="sidebar-brand">' +
      brandMarkup("on-light") + '</div><div class="workspace-switch" aria-label="' + esc(currentCompany()) +
      ' vendor workspace"><span class="workspace-avatar" aria-hidden="true">' + esc(businessInitials(currentCompany())) +
      '</span><span class="workspace-copy"><strong>' + esc(currentCompany()) +
      '</strong><span>Vendor workspace</span></span></div><div class="side-label">Workspace</div>' +
      '<nav class="nav-list" aria-label="Main sections">' + nav + '</nav><div class="sidebar-spacer"></div>' +
      '<div class="sidebar-lower"><a class="sidebar-util" href="../../support.html" aria-label="Contact JOVAN Support">' + icon("help") +
      '<span>Help &amp; support</span></a><button class="sidebar-util" type="button" data-action="logout">' +
      icon("logout") + '<span>Sign out</span></button></div><button class="sidebar-profile" type="button" data-route="account">' +
      avatarMarkup(currentUserName(), "md") + '<span class="profile-copy"><span class="profile-name">' +
      esc(currentUserName()) + '</span><span class="profile-role">Vendor</span></span>' + icon("chevronRight") + '</button></aside>';
  };

  window.topbarView = function (route) {
    const active = NAV_ITEMS.find(function (item) { return item.id === route; }) || NAV_ITEMS[0];
    const dark = document.documentElement.getAttribute("data-theme") === "dark";
    return '<header class="topbar"><div class="topbar-left"><button class="icon-btn menu-trigger" type="button" data-action="toggle-sidebar" aria-label="Open dashboard navigation" aria-controls="dashboard-sidebar" aria-expanded="false">' +
      icon("menu") + '</button><div class="crumbs"><span class="cr-set"><span>' + esc(currentCompany()) +
      '</span>' + icon("chevronRight") + '</span><strong>' + esc(active.label) +
      '</strong></div></div><div class="topbar-actions"><a class="btn btn-secondary btn-sm" href="../../index.html">' +
      'Homepage ' + icon("external") + '</a><a class="btn btn-soft btn-sm" href="../../marketplace.html">' +
      'Marketplace ' + icon("external") + '</a><button class="icon-btn theme-toggle" type="button" data-action="toggle-theme" aria-label="' +
      (dark ? "Switch to light mode" : "Switch to dark mode") + '" title="' + (dark ? "Switch to light mode" : "Switch to dark mode") +
      '" aria-pressed="' + String(dark) + '">' + dashboardThemeIcon(dark) + '</button><button class="topbar-avatar" type="button" data-route="account" aria-label="Open account">' +
      avatarMarkup(currentUserName(), "md") + '</button></div></header>';
  };

  function dashboardThemeIcon(dark) {
    return dark
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"></path></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 15.1A8.4 8.4 0 0 1 8.9 3.8 8.6 8.6 0 1 0 20.2 15.1Z"></path></svg>';
  }

  window.JOVAN_VENDOR_SIGNOUT = async function () {
    const supabase = await site.getSupabaseClient();
    if (supabase) {
      const result = await supabase.auth.signOut({ scope: "local" });
      if (result.error) throw new Error("The secure sign-out request failed. Contact support.");
    }
    localStorage.removeItem("jovan.session");
    window.location.replace("../../auth.html?mode=login");
  };

  async function deleteVendorStore(storeId) {
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("The secure store service is unavailable. Try again when JOVAN is online.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account that owns this storefront.");
    }
    const response = await fetch("/api/account/delete", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + secureSession.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ action: "delete_store", store_id: storeId })
    });
    const result = await window.JovanApi.readResponse(response, "Store deletion");
    data.stores = data.stores.filter(function (store) { return store.id !== storeId; });
    const localStores = site.read(site.KEYS.stores, []);
    if (Array.isArray(localStores)) {
      const remaining = localStores.filter(function (store) {
        return store.id !== storeId || store.ownerId !== accountAuthId;
      });
      if (!site.write(site.KEYS.stores, remaining)) {
        throw new Error("The store was deleted online, but this browser could not refresh its local copy.");
      }
    }
    await site.flush();
    render();
    return result;
  }

  async function submitAccountDeletion(form) {
    const status = form.querySelector("#account-delete-status");
    const supabase = await site.getSupabaseClient();
    if (!supabase) throw new Error("The secure account service is unavailable. Try again when JOVAN is online.");
    const sessionResult = await supabase.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const secureSession = sessionResult.data.session;
    if (!secureSession || !secureSession.user || secureSession.user.id !== accountAuthId) {
      throw new Error("Sign in to the vendor account you want to delete.");
    }

    const response = await fetch("/api/account/delete", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + secureSession.access_token,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        password: form.elements.password.value,
        confirmation: form.elements.confirmation.value.trim()
      })
    });
    const result = await window.JovanApi.readResponse(response, "Account deletion");
    if (!result.success || result.account_deleted !== true) {
      throw new Error("The server did not confirm that your account was deleted.");
    }
    const deletedStoreIds = new Set(Array.isArray(result.retired_store_ids) ? result.retired_store_ids : []);
    const accountIds = new Set([account.id, accountAuthId].filter(Boolean));
    const matchesAccount = function (record, fields) {
      return fields.some(function (field) { return accountIds.has(record && record[field]); });
    };
    const localRecords = [
      { key: site.KEYS.users, fields: ["id", "authId"] },
      { key: site.KEYS.stores, fields: ["ownerId", "owner_id"] },
      { key: site.KEYS.orders, fields: ["customerId", "vendorId", "ownerId", "customer_id", "vendor_id"] },
      { key: site.KEYS.inquiries, fields: ["customerId", "vendorId", "ownerId", "customer_id", "vendor_id"] },
      { key: site.KEYS.notifications, fields: ["userId", "actorId"] },
      { key: site.KEYS.broadcasts, fields: ["ownerId", "vendorId", "vendor_id"] }
    ];
    let localCleanupSucceeded = true;
    localRecords.forEach(function (entry) {
      const records = site.read(entry.key, []);
      if (!Array.isArray(records)) return;
      const remaining = records.filter(function (record) {
        return !matchesAccount(record, entry.fields) &&
          !deletedStoreIds.has(record.storeId || record.store_id);
      });
      if (!site.write(entry.key, remaining)) localCleanupSucceeded = false;
    });
    [site.KEYS.follows, site.KEYS.wishlist, site.KEYS.cart].forEach(function (key) {
      const records = site.read(key, {});
      if (!records || typeof records !== "object" || Array.isArray(records)) return;
      let changed = false;
      accountIds.forEach(function (id) {
        if (Object.prototype.hasOwnProperty.call(records, id)) {
          delete records[id];
          changed = true;
        }
      });
      if (changed && !site.write(key, records)) localCleanupSucceeded = false;
    });
    if (!site.write(site.KEYS.session, null)) localCleanupSucceeded = false;
    try { await site.flush(); } catch (error) {
      localCleanupSucceeded = false;
      console.error("Could not finish clearing deleted vendor data from this browser:", error);
    }
    try {
      const signOut = await supabase.auth.signOut({ scope: "local" });
      if (signOut.error) console.error("Could not clear the deleted vendor's local Supabase session:", signOut.error.message);
    } catch (error) {
      console.error("Could not clear the deleted vendor's local Supabase session:", error);
    }
    try {
      sessionStorage.setItem("jovan.accountDeleted", "true");
    } catch (error) {
      console.error("Could not save the account-deletion confirmation for this tab:", error);
    }
    window.location.replace("../../index.html?account_deleted=1");
  }

  window.JOVAN_VENDOR_BOOTSTRAP = async function () {
    if (!account || account.role !== "vendor") {
      redirectToLogin();
      return;
    }
    document.body.classList.add("jovan-vendor-live");
    replaceDemoState();
    app.innerHTML = '<main class="login-shell" role="status"><section class="login-main"><div class="login-panel"><p class="login-kicker">JOVAN vendor workspace</p><h1>Loading your store.</h1><p class="login-subtitle">Connecting your secure account and current store data.</p></div></section></main>';
    data.stores = site.getStores().filter(function (store) {
      return store.ownerId === accountAuthId || store.ownerId === account.id || store.ownerId === account.authId;
    }).map(function (store) {
      return Object.assign({}, store, { ownerId: accountAuthId });
    });

    const supabase = await site.getSupabaseClient();
    if (!supabase) {
      redirectToLogin();
      return;
    }
    const sessionResult = await supabase.auth.getSession();
    const secureSession = sessionResult.data && sessionResult.data.session;
    if (sessionResult.error || !secureSession || !secureSession.access_token) {
      redirectToLogin();
      return;
    }

    try {
      const storeResult = await supabase.from("jovan_public_stores")
        .select("store_id,owner_id,store_data,created_at,updated_at")
        .eq("owner_id", secureSession.user.id)
        .is("deleted_at", null);
      if (storeResult.error) throw storeResult.error;
      const remoteStores = (storeResult.data || []).map(function (row) {
        return Object.assign({}, row.store_data || {}, {
          id: row.store_id,
          ownerId: row.owner_id,
          published: true,
          createdAt: row.created_at,
          updatedAt: row.updated_at
        });
      });
      const storesById = new Map(data.stores.map(function (store) { return [store.id, store]; }));
      remoteStores.forEach(function (store) { storesById.set(store.id, store); });
      data.stores = Array.from(storesById.values());
    } catch (error) {
      if (!data.stores.length) data.errors.stores = error.message || "Your store could not be loaded.";
      console.error("Could not load the vendor's storefronts:", error);
    }

    if (data.stores[0] && data.stores[0].name) {
      appState.session.business = String(data.stores[0].name);
      appState.profile.business = appState.session.business;
    }

    const headers = { Authorization: "Bearer " + secureSession.access_token };
    const requests = await Promise.allSettled([
      fetch("../../api/analytics/vendor?range=30d", { headers: headers }).then(function (response) {
        return window.JovanApi.readResponse(response, "Vendor analytics");
      }),
      fetch("../../api/payments/orders", { headers: headers }).then(function (response) {
        return window.JovanApi.readResponse(response, "Vendor orders");
      }),
      fetch("../../api/payments/vendor-external-orders", { headers: headers }).then(function (response) {
        return window.JovanApi.readResponse(response, "Vendor-managed orders");
      })
    ]);
    if (requests[0].status === "fulfilled") data.analytics = requests[0].value;
    else {
      data.errors.analytics = requests[0].reason.message || "Analytics are not available right now.";
      console.error("Could not load vendor analytics:", requests[0].reason);
    }
    if (requests[1].status === "fulfilled") data.orders = Array.isArray(requests[1].value.orders) ? requests[1].value.orders : [];
    else {
      data.errors.orders = requests[1].reason.message || "Historical JOVAN orders are not available right now.";
      console.error("Could not load vendor orders:", requests[1].reason);
    }
    if (requests[2].status === "fulfilled") data.externalOrders = Array.isArray(requests[2].value.orders) ? requests[2].value.orders : [];
    else {
      data.errors.externalOrders = requests[2].reason.message || "Vendor-managed orders are not available right now.";
      console.error("Could not load vendor-managed orders:", requests[2].reason);
    }
    await ensureDashboardPin();

    appState.catalog = data.stores.reduce(function (all, store) {
      return all.concat((Array.isArray(store.products) ? store.products : []).map(function (product) {
        return Object.assign({ storeId: store.id, category: store.category || "Other" }, product);
      }));
    }, []);
  };

  document.addEventListener("click", function (event) {
    const resetPin = event.target instanceof Element ? event.target.closest("[data-action='reset-dashboard-pin']") : null;
    if (resetPin) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const status = app.querySelector(".jovan-account-delete-status");
      resetPin.disabled = true;
      if (status) status.textContent = "Sending a secure reset link to your vendor sign-in email…";
      requestDashboardPinReset().then(function () {
        if (status) status.textContent = "Check your vendor sign-in email for a secure link to set a new dashboard PIN.";
      }).catch(function (error) {
        if (status) status.textContent = error.message || "Could not send a PIN reset link. Please try again.";
        resetPin.disabled = false;
      });
      return;
    }
    const externalPaymentAction = event.target instanceof Element ? event.target.closest("[data-external-payment-action]") : null;
    if (externalPaymentAction) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const action = externalPaymentAction.dataset.externalPaymentAction;
      if (action === "confirm_payment" && !window.confirm("Confirm only after checking that the full amount is in your own Paystack or bank account. JOVAN does not verify external payments. Continue?")) return;
      let reason = "";
      if (action === "reject_payment") {
        reason = String(window.prompt("Explain what did not match (at least 5 characters).") || "").trim();
        if (reason.length < 5) return;
      }
      externalPaymentAction.disabled = true;
      vendorExternalOrderRequest({
        action: action,
        order_id: externalPaymentAction.dataset.orderId,
        reason: reason
      }).then(function (result) {
        if (result.notification_status === "failed") {
          site.toast("Payment confirmation was saved, but the vendor order email failed. Retry it from this order.", true);
        } else if (result.notification_status === "sent") {
          site.toast(action === "retry_vendor_email" ? "Order email sent." : "Payment confirmation saved and order email sent.");
        } else {
          site.toast(action === "confirm_payment" ? "Vendor confirmation saved. JOVAN did not independently verify the payment." : "Payment order updated.");
        }
        if (Array.isArray(data.externalOrders)) {
          const order = data.externalOrders.find(function (item) { return item.id === externalPaymentAction.dataset.orderId; });
          if (order) {
            if (action === "confirm_payment") order.vendor_payment_status = "vendor_confirmed";
            if (action === "reject_payment") {
              order.vendor_payment_status = "vendor_rejected";
              order.vendor_payment_rejection_reason = reason;
            }
          }
        }
        render();
      }).catch(function (error) {
        site.toast(error.message || "The order payment could not be updated.", true);
        externalPaymentAction.disabled = false;
      });
      return;
    }
    const vendorAction = event.target instanceof Element ? event.target.closest("[data-vendor-action]") : null;
    if (vendorAction) {
      event.preventDefault();
      event.stopImmediatePropagation();
      handleVendorAction(vendorAction.getAttribute("data-vendor-action"), vendorAction.dataset.id || "", vendorAction.dataset.storeId || "");
      return;
    }
    const themeToggle = event.target instanceof Element ? event.target.closest("[data-action='toggle-theme']") : null;
    if (themeToggle) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const nextTheme = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", nextTheme);
      const themeColor = document.querySelector('meta[name="theme-color"]');
      if (themeColor) themeColor.content = nextTheme === "dark" ? "#1d1714" : "#f7f2e9";
      themeToggle.setAttribute("aria-label", nextTheme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      themeToggle.setAttribute("title", nextTheme === "dark" ? "Switch to light mode" : "Switch to dark mode");
      themeToggle.setAttribute("aria-pressed", String(nextTheme === "dark"));
      themeToggle.innerHTML = dashboardThemeIcon(nextTheme === "dark");
      try {
        localStorage.setItem("jovan.theme", nextTheme);
      } catch (error) {
        site.toast("Theme changed for this visit, but your preference could not be saved.", true);
      }
      return;
    }
    const trigger = event.target instanceof Element ? event.target.closest("[data-action='open-account']") : null;
    if (!trigger) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    navigate("account");
  }, true);

  document.addEventListener("change", function (event) {
    const select = event.target instanceof HTMLSelectElement && event.target.closest("#vendor-checkout-method-form")
      ? event.target
      : null;
    if (!select || select.name !== "method") return;
    const form = select.form;
    form.querySelectorAll("[data-customer-method-fields]").forEach(function (group) {
      const active = group.dataset.customerMethodFields === select.value;
      group.hidden = !active;
      group.querySelectorAll("input").forEach(function (input) { input.required = active; });
    });
  });

  document.addEventListener("submit", function (event) {
    const form = event.target instanceof HTMLFormElement ? event.target : null;
    if (!form) return;
    if (form.id === "vendor-dashboard-pin-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('button[type="submit"]');
      const status = form.querySelector(".jovan-account-delete-status");
      const pin = String(form.elements.pin.value || "");
      const confirmPin = String(form.elements.confirm_pin ? form.elements.confirm_pin.value : pin);
      if (data.dashboardPinConfigured !== true && pin !== confirmPin) {
        if (status) status.textContent = "The two PIN entries must match.";
        return;
      }
      if (submit) {
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
      }
      if (status) status.textContent = data.dashboardPinConfigured ? "Checking your dashboard PIN…" : "Saving your dashboard PIN…";
      accountSecurityRequest({
        action: data.dashboardPinConfigured ? "verify_dashboard_pin" : "set_dashboard_pin",
        pin: pin
      }).then(function (result) {
        if (data.dashboardPinConfigured && !result.verified) throw new Error("That dashboard PIN is incorrect.");
        sessionStorage.setItem(dashboardPinSessionKey, "verified");
        dashboardPinUnlocked = true;
        data.dashboardPinError = "";
        site.toast(data.dashboardPinConfigured ? "Dashboard unlocked." : "Dashboard PIN saved.");
        render();
      }).catch(function (error) {
        if (status) status.textContent = error.message || "The dashboard PIN could not be checked.";
        if (submit) {
          submit.disabled = false;
          submit.removeAttribute("aria-busy");
        }
      });
      return;
    }
    if (form.id === "vendor-checkout-method-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('button[type="submit"]');
      const status = form.querySelector("#vendor-checkout-method-status");
      if (submit) {
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
      }
      if (status) status.textContent = "Saving your customer payment method…";
      const formData = new FormData(form);
      const method = String(formData.get("method") || "");
      const body = method === "vendor_paystack_link"
        ? { method: method, paystack_url: String(formData.get("paystack_url") || "").trim() }
        : {
          method: method,
          bank_name: String(formData.get("bank_name") || "").trim(),
          account_name: String(formData.get("account_name") || "").trim(),
          account_number: String(formData.get("account_number") || "").replace(/\s/g, "")
        };
      vendorCheckoutMethodRequest("POST", body).then(function (result) {
        data.checkoutMethod = result.method;
        showToast("Customer payment method saved", "Customers will see these instructions in their private order flow.");
        render();
      }).catch(function (error) {
        console.error("Could not save vendor customer payment settings:", error);
        if (status) status.textContent = error.message || "Customer payment settings could not be saved.";
        if (submit) {
          submit.disabled = false;
          submit.removeAttribute("aria-busy");
        }
      });
      return;
    }
    if (form.id === "vendor-payment-method-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('button[type="submit"]');
      const status = form.querySelector("#vendor-payment-method-status");
      if (submit) {
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
      }
      if (status) status.textContent = "Verifying your bank account with Paystack…";
      const formData = new FormData(form);
      vendorPaymentRequest("POST", {
        action: "save_account",
        bank_code: String(formData.get("bank_code") || ""),
        account_number: String(formData.get("account_number") || "").trim()
      }).then(function (result) {
        if (!result.account) throw new Error("Paystack verified the account, but JOVAN did not confirm the saved payout details.");
        data.payments = Object.assign({}, data.payments || {}, { account: result.account });
        showToast("Payment Method saved", result.account.bank_name + " account ending " + result.account.last_four + " is ready for eligible payouts.");
        render();
      }).catch(function (error) {
        console.error("Could not save vendor payout details:", error);
        if (status) status.textContent = error.message || "Your payout details could not be saved. Please try again.";
        if (submit) {
          submit.disabled = false;
          submit.removeAttribute("aria-busy");
        }
      });
      return;
    }
    if (form.id === "delete-account-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('button[type="submit"]');
      const status = form.querySelector("#account-delete-status");
      if (submit) {
        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
      }
      if (status) status.textContent = "Verifying your password and preparing account deletion…";
      submitAccountDeletion(form).catch(function (error) {
        console.error("Could not delete the vendor account:", error);
        if (status) {
          const serverSetupMissing = /server-side Supabase admin access is not configured|SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/i.test(error.message || "");
          status.textContent = serverSetupMissing
            ? "Your account has NOT been deleted. JOVAN’s secure deletion service is temporarily unavailable. Contact Support and ask the site administrator to finish server setup; never share a service-role key."
            : error.message || "Account deletion could not be completed. Your account has NOT been deleted.";
        }
      }).finally(function () {
        if (submit && submit.isConnected) {
          submit.disabled = false;
          submit.removeAttribute("aria-busy");
        }
      });
      return;
    }
    if (!["vendor-store-form", "vendor-product-form", "vendor-promotion-form"].includes(form.id)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!form.reportValidity()) return;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) {
      submit.disabled = true;
      submit.setAttribute("aria-busy", "true");
    }
    const submission = form.id === "vendor-store-form"
      ? submitStoreForm(form)
      : form.id === "vendor-product-form"
        ? submitProductForm(form)
        : submitPromotionForm(form);
    Promise.resolve(submission)
      .catch(function (error) {
        console.error("Could not save vendor dashboard content:", error);
        showEditorError(form, error.message || "JOVAN could not save these changes. Please try again.");
      })
      .finally(function () {
        if (submit && submit.isConnected) {
          submit.disabled = false;
          submit.removeAttribute("aria-busy");
        }
      });
  }, true);

  document.addEventListener("change", function (event) {
    const input = event.target instanceof HTMLInputElement && event.target.type === "file" ? event.target : null;
    if (!input || !input.closest(".jovan-editor-form") || !input.files || !input.files[0]) return;
    const preview = input.closest("label").querySelector('[data-preview-for="' + input.name + '"]');
    if (!preview) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(input.files[0].type) || input.files[0].size > 8 * 1024 * 1024) {
      input.value = "";
      preview.textContent = "Choose a JPG, PNG, or WebP image smaller than 8 MB.";
      return;
    }
    const image = document.createElement("img");
    image.className = "jovan-image-preview";
    image.alt = "Selected image preview";
    image.src = URL.createObjectURL(input.files[0]);
    preview.replaceChildren(image);
  }, true);
}());
