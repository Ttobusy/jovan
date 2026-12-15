/* =========================================================
   JOVAN — routing, interactions and rendering
   ========================================================= */

const appRoot = document.getElementById("app");
const modalRoot = document.getElementById("modal-root");
const toastRoot = document.getElementById("toast-root");

let authPending = false;
let routeTimer = null;

/* ---------- routing & rendering ---------- */

function getRoute() {
  const raw = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  return NAV_ITEMS.some((item) => item.id === raw) ? raw : "overview";
}

function render() {
  if (!appState.session) {
    appRoot.innerHTML = loginView();
    modalRoot.innerHTML = "";
    document.body.classList.remove("modal-open");
    document.title = "JOVAN — Vendor Commerce";
    return;
  }
  if (typeof window.JOVAN_VENDOR_RENDER_GATE === "function" && window.JOVAN_VENDOR_RENDER_GATE()) return;

  const route = getRoute();
  const nav = NAV_ITEMS.find((item) => item.id === route) || NAV_ITEMS[0];
  appRoot.innerHTML = appShell(route);
  document.title = nav.label + " · JOVAN";
  if (uiState.notificationsOpen) renderNotifications();
  renderModal();
  requestAnimationFrame(() => {
    setupCashflowCharts();
  });
}

function navigate(route) {
  const validRoute = NAV_ITEMS.some((item) => item.id === route) ? route : "overview";
  uiState.modal = null;
  renderModal();
  closeNotifications();
  document.body.classList.remove("sidebar-open");
  const menuTrigger = document.querySelector('[data-action="toggle-sidebar"]');
  if (menuTrigger) {
    menuTrigger.setAttribute("aria-expanded", "false");
    menuTrigger.setAttribute("aria-label", "Open dashboard navigation");
  }
  if (getRoute() === validRoute) {
    render();
  } else {
    window.location.hash = "#/" + validRoute;
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleHashChange() {
  uiState.modal = null;
  renderModal();
  closeNotifications();
  document.body.classList.remove("sidebar-open");
  const menuTrigger = document.querySelector('[data-action="toggle-sidebar"]');
  if (menuTrigger) {
    menuTrigger.setAttribute("aria-expanded", "false");
    menuTrigger.setAttribute("aria-label", "Open dashboard navigation");
  }
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ---------- modal & notification layers ---------- */

function openModal(type, data = {}) {
  closeNotifications();
  document.body.classList.remove("sidebar-open");
  if (type === "search") uiState.searchQuery = "";
  uiState.modal = { type, ...data };
  renderModal();
}

function closeModal() {
  uiState.modal = null;
  renderModal();
}

function renderModal() {
  const modal = uiState.modal;
  modalRoot.innerHTML = modal ? modalView(modal) : "";
  document.body.classList.toggle("modal-open", Boolean(modal));
  if (!modal) return;

  requestAnimationFrame(() => {
    const dialog = modalRoot.querySelector(".modal");
    if (!dialog) return;
    let target = dialog;
    if (modal.type === "search") target = dialog.querySelector("#command-search") || dialog;
    if (modal.type === "request") target = dialog.querySelector("#request-merchant") || dialog;
    if (modal.type === "budget") target = dialog.querySelector("#budget-amount") || dialog;
    if (modal.type === "category") target = dialog.querySelector("#category-amount") || dialog;
    if (modal.type === "vendor-new") target = dialog.querySelector("#vendor-name") || dialog;
    if (modal.type === "sale") target = dialog.querySelector("#sale-customer") || dialog;
    if (modal.type === "product-new") target = dialog.querySelector("#product-name") || dialog;
    if (modal.type === "promotion-new") target = dialog.querySelector("#promo-title") || dialog;
    if (modal.type === "broadcast-new") target = dialog.querySelector("#broadcast-title") || dialog;
    if (modal.type === "profile") target = dialog.querySelector("#profile-name") || dialog;
    if (modal.type === "password") target = dialog.querySelector("#password-current") || dialog;
    if (modal.type === "review") target = dialog.querySelector("#review-reply") || dialog;
    if (target && typeof target.focus === "function") {
      target.focus({ preventScroll: true });
      if (target.tagName === "INPUT" && typeof target.select === "function" && modal.type !== "search") target.select();
    }
  });
}

function renderNotifications() {
  const root = document.getElementById("notification-root");
  const trigger = document.querySelector('[data-action="open-notifications"]');
  if (trigger) trigger.setAttribute("aria-expanded", String(uiState.notificationsOpen));
  if (!root) return;
  root.innerHTML = uiState.notificationsOpen ? notificationsMarkup() : "";
}

function openNotifications() {
  if (!appState.session) return;
  uiState.notificationsOpen = true;
  renderNotifications();
}

function closeNotifications() {
  if (!uiState.notificationsOpen) return;
  uiState.notificationsOpen = false;
  renderNotifications();
}

function toggleNotifications() {
  if (uiState.notificationsOpen) closeNotifications();
  else openNotifications();
}

/* ---------- toasts ---------- */

function showToast(title, message) {
  if (!toastRoot) return;
  while (toastRoot.children.length > 3) {
    toastRoot.removeChild(toastRoot.firstElementChild);
  }
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.innerHTML = `
    <span class="toast-icon">${icon("check")}</span>
    <span class="toast-copy"><strong>${esc(title)}</strong><span>${esc(message)}</span></span>
  `;
  toastRoot.appendChild(toast);
  window.setTimeout(() => {
    toast.classList.add("leaving");
    window.setTimeout(() => toast.remove(), 260);
  }, 3800);
}

/* ---------- authentication ---------- */

function setLoginError(message) {
  const error = document.getElementById("login-error");
  if (!error) return;
  const text = error.querySelector("span");
  if (text) text.textContent = message;
  error.classList.add("visible");
  const password = document.getElementById("login-password");
  const email = document.getElementById("login-email");
  if (password) password.classList.add("invalid");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) email.classList.add("invalid");
}

function clearLoginError() {
  const error = document.getElementById("login-error");
  if (error) error.classList.remove("visible");
  document.querySelectorAll("#login-form input").forEach((input) => input.classList.remove("invalid"));
}

function setButtonLoading(button, label) {
  if (!button) return;
  button.disabled = true;
  button.classList.add("loading");
  const labelElement = button.querySelector(".btn-label");
  if (labelElement) labelElement.textContent = label;
}

function completeLogin(email, remember, demo) {
  const session = demo ? {
    name: "Maya Chen",
    email: "maya@jovan.co",
    business: "JOVAN",
    role: "Marketplace lead",
    plan: "Business"
  } : {
    name: nameFromEmail(email) || "Workspace owner",
    email: email,
    business: companyFromEmail(email),
    role: "Workspace owner",
    plan: "Business"
  };

  appState.session = session;
  persistSession(session, remember);
  authPending = false;
  uiState.modal = null;
  uiState.notificationsOpen = false;
  document.body.classList.remove("modal-open", "sidebar-open");
  try {
    window.history.replaceState(null, "", "#/overview");
  } catch (error) {
    /* hash still works if history is restricted */
  }
  render();
  window.scrollTo(0, 0);
  showToast("Welcome back", currentCompany() + " is ready when you are.");
}

function handleLoginSubmit(form) {
  if (authPending) return;
  const email = (form.elements.namedItem("email").value || "").trim();
  const password = form.elements.namedItem("password").value || "";
  const remember = Boolean(form.elements.namedItem("remember").checked);

  clearLoginError();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setLoginError("Please enter a valid business email address.");
    const emailInput = document.getElementById("login-email");
    if (emailInput) emailInput.focus();
    return;
  }
  if (password.length < 4) {
    setLoginError("Your password needs at least 4 characters for this demo.");
    const passwordInput = document.getElementById("login-password");
    if (passwordInput) passwordInput.focus();
    return;
  }

  // Check if onboarding has been completed (stored in localStorage)
  const onboardingCompleted = localStorage.getItem("jovan.onboardingCompleted");
  if (!onboardingCompleted) {
    // First login - show onboarding modal before dashboard
    openModal("vendor-onboarding", { firstLogin: true });
    return;
  }

  authPending = true;
  const button = document.getElementById("login-submit");
  setButtonLoading(button, "Opening workspace…");
  window.setTimeout(() => completeLogin(email, remember, false), 650);
}

function handleOnboardingSubmit(form) {
  const name = (form.elements.namedItem("name").value || "").trim();
  const category = form.elements.namedItem("category").value;
  const paystackName = (form.elements.namedItem("paystackName").value || "").trim();

  if (!name || !category || !paystackName) {
    showToast("Incomplete onboarding", "Please fill in all fields: store name, category, and Paystack business name.");
    return;
  }

  // Store onboarding completion in localStorage
  localStorage.setItem("jovan.onboardingCompleted", "true");
  localStorage.setItem("jovan.onboardName", name);
  localStorage.setItem("jovan.onboardCategory", category);
  localStorage.setItem("jovan.onboardPaystackName", paystackName);

  // Show success and close modal
  uiState.modal = null;
  closeModal();
  showToast("Onboarding complete", "Your store " + name + " is now ready. You can access the dashboard.");

  // Render to update UI
  render();
}

function handleDemoLogin(button) {
  if (authPending) return;
  authPending = true;
  if (button) {
    button.disabled = true;
    button.textContent = "Opening the demo workspace…";
  }
  window.setTimeout(() => completeLogin("maya@jovan.co", true, true), 280);
}

function handleLogout() {
  if (typeof window.JOVAN_VENDOR_SIGNOUT === "function") {
    Promise.resolve(window.JOVAN_VENDOR_SIGNOUT()).catch((error) => {
      console.error("Could not sign out of JOVAN:", error);
      showToast("Sign-out failed", "Your secure session could not be ended. Contact support.");
    });
    return;
  }
  appState.session = null;
  removeStoredSession();
  authPending = false;
  uiState.modal = null;
  uiState.notificationsOpen = false;
  document.body.classList.remove("modal-open", "sidebar-open");
  try {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
  } catch (error) {
    /* no-op */
  }
  render();
  window.scrollTo(0, 0);
  showToast("Signed out", "Your workspace will be right here when you return.");
}

/* ---------- transaction actions ---------- */

function decideTransaction(id, decision) {
  const tx = appState.transactions.find((item) => item.id === id);
  if (!tx || tx.status !== "pending") return;
  const amount = Number(tx.amount || 0);
  tx.status = decision;
  tx.reviewedAt = new Date().toISOString();
  tx.reviewedBy = currentUserName();

  if (decision === "approved") {
    appState.money.availableBalance -= amount;
    if (!Object.prototype.hasOwnProperty.call(appState.money.categorySpend, tx.category)) {
      appState.money.categorySpend[tx.category] = 0;
    }
    appState.money.categorySpend[tx.category] += amount;
    const card = appState.cards[0];
    if (card && String(tx.account || "").includes(card.last4)) card.spent += amount;
  }

  if (uiState.modal && uiState.modal.type === "transaction" && uiState.modal.id === id) {
    uiState.modal = null;
  }

  persistWorkspaceData();
  render();

  if (decision === "approved") {
    showToast("Request approved", tx.merchant + " · " + formatCurrency(amount, 2) + " moved into spending.");
  } else {
    showToast("Request declined", tx.merchant + " · " + formatCurrency(amount, 2) + " will not be charged.");
  }
}

function handleRequestSubmit(form) {
  const merchant = (form.elements.namedItem("merchant").value || "").trim();
  const rawAmount = form.elements.namedItem("amount").value;
  const amount = Number(rawAmount);
  const category = form.elements.namedItem("category").value;
  const note = (form.elements.namedItem("note").value || "").trim();
  const error = document.getElementById("request-error");

  if (!merchant || merchant.length < 2) {
    showFormError(error, "Add a vendor or short purpose so your reviewer has context.");
    document.getElementById("request-merchant")?.focus();
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    showFormError(error, "Enter an amount greater than zero.");
    document.getElementById("request-amount")?.focus();
    return;
  }
  if (!CATEGORY_ORDER.includes(category)) {
    showFormError(error, "Choose a valid spending category.");
    return;
  }

  const tx = {
    id: makeTransactionId(),
    merchant,
    category,
    amount: Math.round(amount * 100) / 100,
    requester: currentUserName(),
    createdAt: new Date().toISOString(),
    status: "pending",
    account: "Team card •••• " + ((appState.cards[0] && appState.cards[0].last4) || "4821"),
    note: note || "No note was added to this request."
  };

  appState.transactions.unshift(tx);
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Request submitted", tx.merchant + " · " + formatCurrency(tx.amount, 2) + " is waiting for approval.");
}

function showFormError(element, message) {
  if (!element) return;
  const text = element.querySelector("span");
  if (text) text.textContent = message;
  element.classList.add("visible");
}

function handleBudgetSubmit(form) {
  const budget = Number(form.elements.namedItem("budget").value);
  const error = document.getElementById("budget-error");
  if (!Number.isFinite(budget) || budget <= 0) {
    showFormError(error, "Enter a monthly budget greater than zero.");
    return;
  }
  appState.money.monthlyBudget = Math.round(budget);
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Budget updated", "Your monthly budget is now " + formatCurrency(budget, 0) + ".");
}

function handleCategorySubmit(form) {
  const category = form.elements.namedItem("category").value;
  const limit = Number(form.elements.namedItem("limit").value);
  const error = document.getElementById("category-error");
  if (!CATEGORY_ORDER.includes(category)) return;
  if (!Number.isFinite(limit) || limit < 0) {
    showFormError(error, "Enter a category limit of zero or more.");
    return;
  }
  appState.money.categoryBudgets[category] = Math.round(limit);
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Category limit saved", category + " now has a " + formatCurrency(limit, 0) + " monthly limit.");
}

function handleVendorSubmit(form) {
  const name = (form.elements.namedItem("name").value || "").trim();
  const owner = (form.elements.namedItem("owner").value || "").trim();
  const category = form.elements.namedItem("category").value;
  const product = (form.elements.namedItem("product").value || "").trim();
  const price = Number(form.elements.namedItem("price").value);
  const catalogSize = Number(form.elements.namedItem("products").value);
  const error = document.getElementById("vendor-error");

  if (name.length < 2) {
    showFormError(error, "Add a storefront name with at least two characters.");
    document.getElementById("vendor-name")?.focus();
    return;
  }
  if (owner.length < 2) {
    showFormError(error, "Add the vendor or owner name so the team knows who to contact.");
    document.getElementById("vendor-owner")?.focus();
    return;
  }
  if (!VENDOR_CATEGORIES.includes(category)) {
    showFormError(error, "Choose a valid storefront category.");
    return;
  }
  if (product && (!Number.isFinite(price) || price < 0)) {
    showFormError(error, "Enter a valid price for the first product.");
    document.getElementById("vendor-price")?.focus();
    return;
  }
  if (appState.vendors.some((vendor) => vendor.name.toLowerCase() === name.toLowerCase())) {
    showFormError(error, "A storefront with that name is already in the marketplace.");
    document.getElementById("vendor-name")?.focus();
    return;
  }

  const idBase = slugify(name);
  let id = idBase;
  let suffix = 2;
  while (appState.vendors.some((vendor) => vendor.id === id)) {
    id = idBase + "-" + suffix;
    suffix += 1;
  }

  const topProducts = product ? [{ name: product, price: Math.round(Number.isFinite(price) ? price : 0) }] : [];
  const products = Number.isFinite(catalogSize) && catalogSize >= 0 ? Math.round(catalogSize) : topProducts.length;

  appState.vendors.unshift({
    id,
    name,
    owner,
    category,
    handle: id + ".jovan.store",
    status: "onboarding",
    products,
    sales: 0,
    orders: 0,
    payoutDue: 0,
    accent: VENDOR_ACCENTS[appState.vendors.length % VENDOR_ACCENTS.length],
    tags: [category],
    topProducts
  });

  persistWorkspaceData();
  uiState.vendorFilter = "all";
  navigate("vendors");
  showToast("Storefront created", name + " is in onboarding. Review it before it goes live.");
}

/* ---------- people & workspace ---------- */

function toggleMember(id) {
  const member = appState.team.find((person) => person.id === id);
  if (!member) return;
  const wasAway = member.status === "out";
  if (wasAway) {
    member.status = member.location === "Remote" ? "remote" : "in";
    member.checkinAt = new Date().toISOString();
    member.checkedOutAt = null;
  } else {
    member.status = "out";
    member.checkinAt = null;
    member.checkedOutAt = new Date().toISOString();
  }
  persistWorkspaceData();
  render();
  if (wasAway) {
    showToast("Checked in", member.name + " is now " + statusInfo(member).label.toLowerCase() + ".");
  } else {
    showToast("Checked out", member.name + " has wrapped up for now.");
  }
}

function toggleRule(id) {
  const rule = appState.rules.find((item) => item.id === id);
  if (!rule) return;
  rule.enabled = !rule.enabled;
  persistWorkspaceData();
  render();
  showToast("Approval rule updated", rule.title + " is now " + (rule.enabled ? "on" : "off") + ".");
}

function toggleCard(id) {
  const card = appState.cards.find((item) => item.id === id);
  if (!card) return;
  card.frozen = !card.frozen;
  persistWorkspaceData();
  render();
  showToast(card.frozen ? "Card frozen" : "Card unfrozen", card.name + " card •••• " + card.last4 + " is " + (card.frozen ? "temporarily paused" : "ready to use") + ".");
}

function toggleVendorStatus(id) {
  const vendor = vendorById(id);
  if (!vendor) return;
  const previous = vendor.status;
  vendor.status = previous === "live" ? "paused" : "live";
  persistWorkspaceData();
  render();
  if (previous === "live") {
    showToast("Storefront paused", vendor.name + " is hidden from the marketplace until you reactivate it.");
  } else if (previous === "paused") {
    showToast("Storefront reactivated", vendor.name + " is live on JOVAN again.");
  } else {
    showToast("Storefront approved", vendor.name + " is now live with " + vendor.products + " products on display.");
  }
}

function resetDemoData() {
  const fresh = createSeedData();
  appState.transactions = fresh.transactions;
  appState.vendors = fresh.vendors;
  appState.team = fresh.team;
  appState.money = fresh.money;
  appState.rules = fresh.rules;
  appState.cards = fresh.cards;
  appState.customers = fresh.customers;
  appState.catalog = fresh.catalog;
  appState.payments = fresh.payments;
  appState.orders = fresh.orders;
  appState.enquiries = fresh.enquiries;
  appState.transfers = fresh.transfers;
  appState.promotions = fresh.promotions;
  appState.broadcasts = fresh.broadcasts;
  appState.reviews = fresh.reviews;
  appState.aiDrafts = fresh.aiDrafts;
  appState.productChecks = fresh.productChecks;
  appState.paystack = fresh.paystack;
  appState.profile = fresh.profile;
  appState.payoutAccount = fresh.payoutAccount;
  appState.security = fresh.security;
  uiState.modal = null;
  uiState.txSearch = "";
  uiState.txStatus = "all";
  uiState.txCategory = "all";
  uiState.vendorFilter = "all";
  uiState.teamFilter = "all";
  uiState.commerceTab = "payments";
  uiState.paymentFilter = "all";
  uiState.customerSearch = "";
  uiState.orderFilter = "all";
  uiState.productFilter = "all";
  uiState.marketingTab = "promotions";
  uiState.notificationsOpen = false;
  persistWorkspaceData();
  render();
  showToast("Demo reset", "Payments, customers, payouts, storefronts and settings are back to their starting point.");
}

/* ---------- Paystack commerce actions ---------- */

function syncPaystack() {
  const integration = appState.paystack;
  if (!integration || !integration.connected) {
    showToast("Paystack not connected", "Open the integration panel to reconnect before syncing.");
    return;
  }
  const liveVendorIds = liveVendors().map((vendor) => vendor.id);
  const products = appState.catalog.filter((product) => liveVendorIds.includes(product.vendorId));
  const product = products[Math.floor(Math.random() * products.length)];
  const customer = appState.customers[Math.floor(Math.random() * appState.customers.length)];
  if (!product || !customer) {
    showToast("Nothing to sync", "Add a live product and a customer before syncing Paystack.");
    return;
  }
  const qty = Math.random() > 0.7 ? 2 : 1;
  const amount = Number(product.price) * qty;
  const fee = paystackFee(amount);
  const paymentId = makeCommerceId("PS", appState.payments);
  const reference = paystackReference();
  const orderId = makeCommerceId("ORD", appState.orders);
  const now = new Date().toISOString();
  const channel = ["Card", "Bank transfer", "USSD"][Math.floor(Math.random() * 3)];
  const payment = {
    id: paymentId,
    reference,
    customerId: customer.id,
    customer: customer.name,
    email: customer.email,
    vendorId: product.vendorId,
    storefront: product.vendor,
    items: [{ name: product.name, qty, price: Number(product.price) }],
    amount,
    channel,
    status: "success",
    paidAt: now,
    fee,
    net: amount - fee,
    settledAt: now,
    orderId
  };
  appState.payments.unshift(payment);
  appState.orders.unshift({
    id: orderId,
    paymentId,
    customerId: customer.id,
    customer: customer.name,
    vendorId: product.vendorId,
    vendor: product.vendor,
    items: product.name + (qty > 1 ? " ×" + qty : ""),
    amount,
    placedAt: now,
    status: "processing",
    address: "Customer address on file",
    city: customer.city || "Lagos",
    courier: "JOVAN Rider",
    tracking: "JVR-" + Math.floor(1000 + Math.random() * 8999),
    eta: "Today, 6:00 PM"
  });
  product.sold30d = Number(product.sold30d || 0) + qty;
  product.stock = Math.max(0, Number(product.stock || 0) - qty);
  const vendor = vendorById(product.vendorId);
  if (vendor) {
    vendor.sales = Number(vendor.sales || 0) + amount;
    vendor.payoutDue = Number(vendor.payoutDue || 0) + (amount - fee);
    vendor.orders = Number(vendor.orders || 0) + 1;
  }
  integration.lastSyncAt = now;
  integration.lastEvent = "charge.success · " + paymentId;
  uiState.commerceTab = "payments";
  persistWorkspaceData();
  render();
  showToast("Paystack synced", formatCurrency(amount, 2) + " from " + customer.name + " for " + product.name + ".");
}

function handleSaleSubmit(form) {
  const customerName = (form.elements.namedItem("customer").value || "").trim();
  const email = (form.elements.namedItem("email").value || "").trim();
  const productId = form.elements.namedItem("product").value;
  const qty = Number(form.elements.namedItem("qty").value);
  const amount = Number(form.elements.namedItem("amount").value);
  const channel = form.elements.namedItem("channel").value;
  const status = form.elements.namedItem("status").value;
  const error = document.getElementById("sale-error");
  const product = appState.catalog.find((entry) => entry.id === productId);

  if (customerName.length < 2) {
    showFormError(error, "Add the customer's name.");
    document.getElementById("sale-customer")?.focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showFormError(error, "Add a valid customer email.");
    document.getElementById("sale-email")?.focus();
    return;
  }
  if (!product) {
    showFormError(error, "Choose a product from the catalog.");
    return;
  }
  if (!Number.isFinite(qty) || qty < 1) {
    showFormError(error, "Quantity must be at least one.");
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    showFormError(error, "Enter an amount greater than zero.");
    return;
  }

  const now = new Date().toISOString();
  const customer = appState.customers.find((entry) => entry.email.toLowerCase() === email.toLowerCase())
    || appState.customers.find((entry) => entry.name.toLowerCase() === customerName.toLowerCase());
  let customerId = customer ? customer.id : "";
  if (!customer) {
    customerId = makeCommerceId("CUS", appState.customers);
    appState.customers.unshift({
      id: customerId,
      name: customerName,
      email,
      phone: "",
      city: "Lagos",
      joinedAt: now,
      verified: false,
      follows: [product.vendorId],
      wishlist: []
    });
  }

  const paymentId = makeCommerceId("PS", appState.payments);
  const reference = paystackReference();
  const orderId = status === "success" ? makeCommerceId("ORD", appState.orders) : null;
  const fee = paystackFee(amount);
  appState.payments.unshift({
    id: paymentId,
    reference,
    customerId,
    customer: customerName,
    email,
    vendorId: product.vendorId,
    storefront: product.vendor,
    items: [{ name: product.name, qty, price: Number(product.price) }],
    amount,
    channel,
    status,
    paidAt: now,
    fee,
    net: amount - fee,
    settledAt: status === "success" ? now : null,
    orderId
  });

  if (status === "success") {
    appState.orders.unshift({
      id: orderId,
      paymentId,
      customerId,
      customer: customerName,
      vendorId: product.vendorId,
      vendor: product.vendor,
      items: product.name + (qty > 1 ? " ×" + qty : ""),
      amount,
      placedAt: now,
      status: "processing",
      address: "Customer address on file",
      city: customer ? customer.city : "Lagos",
      courier: "JOVAN Rider",
      tracking: "JVR-" + Math.floor(1000 + Math.random() * 8999),
      eta: "Today, 6:00 PM"
    });
    product.sold30d = Number(product.sold30d || 0) + qty;
    product.stock = Math.max(0, Number(product.stock || 0) - qty);
    const vendor = vendorById(product.vendorId);
    if (vendor) {
      vendor.sales = Number(vendor.sales || 0) + amount;
      vendor.payoutDue = Number(vendor.payoutDue || 0) + (amount - fee);
      vendor.orders = Number(vendor.orders || 0) + 1;
    }
  }

  appState.paystack.lastSyncAt = now;
  appState.paystack.lastEvent = (status === "success" ? "charge.success · " : "charge.pending · ") + paymentId;
  uiState.commerceTab = "payments";
  uiState.paymentFilter = "all";
  persistWorkspaceData();
  uiState.modal = null;
  if (getRoute() !== "commerce") navigate("commerce");
  else render();
  showToast(status === "success" ? "Payment recorded" : "Payment pending", formatCurrency(amount, 2) + " · " + customerName + " · " + reference + ".");
}

function advanceTransfer(id) {
  const transfer = appState.transfers.find((entry) => entry.id === id);
  if (!transfer) return;
  if (transfer.status === "pending") {
    transfer.status = "review";
    showToast("Transfer in review", transfer.vendor + " · " + formatCurrency(transfer.amount, 0) + " is being checked.");
  } else if (transfer.status === "review") {
    transfer.status = "ready";
    transfer.approvedAt = new Date().toISOString();
    showToast("Ready for payment", "Bank details are now unlocked for " + String(transfer.vendor).replace(/\.+$/, "") + ".");
  } else if (transfer.status === "ready") {
    transfer.status = "paid";
    transfer.paidAt = new Date().toISOString();
    const vendor = vendorById(transfer.vendorId);
    if (vendor) vendor.payoutDue = Math.max(0, Number(vendor.payoutDue || 0) - Number(transfer.amount || 0));
    showToast("Transfer paid", formatCurrency(transfer.amount, 0) + " sent to " + String(transfer.vendor).replace(/\.+$/, "") + ".");
  }
  persistWorkspaceData();
  render();
}

function advanceOrderDelivery(id) {
  const order = appState.orders.find((entry) => entry.id === id);
  if (!order) return;
  const progression = { processing: "packed", packed: "shipped", shipped: "delivered" };
  const next = progression[order.status];
  if (!next) return;
  order.status = next;
  if (next === "delivered") order.eta = "Delivered just now";
  else if (next === "shipped") order.eta = "In transit · arriving soon";
  else order.eta = "Ready for dispatch";
  persistWorkspaceData();
  render();
  showToast(next === "delivered" ? "Order delivered" : "Delivery updated", order.id + " · " + order.customer + " is now " + orderStatusInfo(next).label.toLowerCase() + ".");
}

function resolveEnquiry(id) {
  const enquiry = appState.enquiries.find((entry) => entry.id === id);
  if (!enquiry) return;
  enquiry.status = "replied";
  persistWorkspaceData();
  render();
  showToast("Enquiry answered", enquiry.customer + " has been marked as replied.");
}

/* ---------- products ---------- */

function handleProductSubmit(form) {
  const name = (form.elements.namedItem("name").value || "").trim();
  const vendorId = form.elements.namedItem("vendor").value;
  const price = Number(form.elements.namedItem("price").value);
  const cost = Number(form.elements.namedItem("cost").value);
  const stock = Number(form.elements.namedItem("stock").value);
  const category = form.elements.namedItem("category").value;
  const error = document.getElementById("product-error");
  const vendor = vendorById(vendorId);

  if (name.length < 2) {
    showFormError(error, "Add a product name.");
    document.getElementById("product-name")?.focus();
    return;
  }
  if (!vendor) {
    showFormError(error, "Choose a valid storefront.");
    return;
  }
  if (!Number.isFinite(price) || price <= 0) {
    showFormError(error, "Selling price must be greater than zero.");
    return;
  }
  if (!Number.isFinite(cost) || cost < 0) {
    showFormError(error, "Unit cost must be zero or more.");
    return;
  }

  let idBase = slugify(name);
  let id = "p-" + idBase;
  let suffix = 2;
  while (appState.catalog.some((product) => product.id === id)) {
    id = "p-" + idBase + "-" + suffix;
    suffix += 1;
  }
  appState.catalog.unshift({
    id,
    name,
    vendorId,
    vendor: vendor.name,
    category,
    price: Math.round(price),
    cost: Math.round(cost),
    sold30d: 0,
    stock: Number.isFinite(stock) && stock >= 0 ? Math.round(stock) : 0,
    returns: 0,
    checkedAt: new Date().toISOString()
  });
  persistWorkspaceData();
  uiState.modal = null;
  uiState.productFilter = "all";
  if (getRoute() !== "products") navigate("products");
  else render();
  showToast("Product added", name + " is now in the catalog with margin monitoring on.");
}

function removeProduct(id) {
  const product = appState.catalog.find((entry) => entry.id === id);
  if (!product) return;
  appState.catalog = appState.catalog.filter((entry) => entry.id !== id);
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Product removed", product.name + " is out of the catalog. Past payments and orders stay in the ledger.");
}

function runProductCheck() {
  const now = new Date().toISOString();
  appState.catalog.forEach((product) => {
    product.checkedAt = now;
  });
  const alerts = appState.catalog.filter((product) => productMargin(product) < 15);
  appState.productChecks.unshift({
    id: makeCommerceId("CHK", appState.productChecks),
    checkedAt: now,
    checkedBy: currentUserName(),
    products: appState.catalog.length,
    alerts: alerts.length,
    note: alerts.length
      ? alerts.slice(0, 3).map((product) => product.name).join(", ") + " " + plural(alerts.length, "is", "are") + " below the 15% margin floor."
      : "All products are above the 15% net margin floor."
  });
  persistWorkspaceData();
  render();
  showToast("Profitability check complete", alerts.length
    ? alerts.length + " " + plural(alerts.length, "product needs", "products need") + " a price or cost review."
    : "Every product is making money after cost and Paystack fees.");
}

/* ---------- marketing ---------- */

function handlePromotionSubmit(form) {
  const title = (form.elements.namedItem("title").value || "").trim();
  const code = (form.elements.namedItem("code").value || "").trim().toUpperCase();
  const discount = Number(form.elements.namedItem("discount").value);
  const scope = form.elements.namedItem("scope").value;
  const vendor = form.elements.namedItem("vendor").value;
  const start = form.elements.namedItem("start").value;
  const end = form.elements.namedItem("end").value;
  const isPublic = Boolean(form.elements.namedItem("public").checked);
  const error = document.getElementById("promotion-error");

  if (title.length < 2) {
    showFormError(error, "Add a promotion name.");
    return;
  }
  if (!/^[A-Z0-9-]{3,18}$/.test(code)) {
    showFormError(error, "Promo code must be 3–18 letters, numbers or dashes.");
    document.getElementById("promo-code")?.focus();
    return;
  }
  if (!Number.isFinite(discount) || discount < 1 || discount > 90) {
    showFormError(error, "Discount must be between 1% and 90%.");
    return;
  }
  if (!start || !end || new Date(end) <= new Date(start)) {
    showFormError(error, "Choose an end date after the start date.");
    return;
  }
  if (appState.promotions.some((promotion) => promotion.code === code)) {
    showFormError(error, "That promo code already exists.");
    document.getElementById("promo-code")?.focus();
    return;
  }

  const isFuture = new Date(start) > new Date();
  appState.promotions.unshift({
    id: makeCommerceId("promo", appState.promotions),
    title,
    code,
    discount: Math.round(discount),
    scope,
    vendor: scope === "Marketplace" ? "All storefronts" : vendor,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(end + "T23:59:00").toISOString(),
    status: isPublic ? (isFuture ? "scheduled" : "live") : "draft",
    public: isPublic,
    redemptions: 0,
    revenue: 0,
    channel: "JOVAN website"
  });
  persistWorkspaceData();
  uiState.modal = null;
  uiState.marketingTab = "promotions";
  if (getRoute() !== "marketing") navigate("marketing");
  else render();
  showToast("Promotion created", title + " · " + code + (isPublic ? " is queued for the JOVAN website." : " is saved as a private draft."));
}

function togglePromotion(id) {
  const promotion = appState.promotions.find((entry) => entry.id === id);
  if (!promotion) return;
  promotion.public = !promotion.public;
  if (promotion.public) promotion.status = "live";
  else if (promotion.status === "live") promotion.status = "draft";
  persistWorkspaceData();
  render();
  showToast(promotion.public ? "Promotion published" : "Promotion unpublished", promotion.title + (promotion.public ? " now appears on the JOVAN website." : " is hidden from the public website."));
}

function handleBroadcastSubmit(form) {
  const title = (form.elements.namedItem("title").value || "").trim();
  const message = (form.elements.namedItem("message").value || "").trim();
  const audience = form.elements.namedItem("audience").value;
  const channel = form.elements.namedItem("channel").value;
  const error = document.getElementById("broadcast-error");
  if (title.length < 2) {
    showFormError(error, "Add a subject for the broadcast.");
    return;
  }
  if (message.length < 5) {
    showFormError(error, "Write a message to send.");
    return;
  }
  const audienceRecipients = audience === "Wishlist savers" ? 642 : audience.includes("followers") ? 1840 : 2840;
  appState.broadcasts.unshift({
    id: makeCommerceId("BC", appState.broadcasts),
    title,
    message,
    audience,
    channel,
    status: "sent",
    recipients: audienceRecipients,
    opens: 0,
    sentAt: new Date().toISOString()
  });
  persistWorkspaceData();
  uiState.modal = null;
  uiState.marketingTab = "broadcasts";
  if (getRoute() !== "marketing") navigate("marketing");
  else render();
  showToast("Broadcast sent", title + " reached " + formatNumber(audienceRecipients) + " customers.");
}

function approveReview(id) {
  const review = appState.reviews.find((entry) => entry.id === id);
  if (!review) return;
  review.status = "published";
  persistWorkspaceData();
  render();
  showToast("Review verified", review.customer + "'s review is now published.");
}

function handleReviewReply(form) {
  const id = form.elements.namedItem("reviewId").value;
  const reply = (form.elements.namedItem("reply").value || "").trim();
  const error = document.getElementById("review-error");
  if (reply.length < 2) {
    showFormError(error, "Write a reply before saving.");
    return;
  }
  const review = appState.reviews.find((entry) => entry.id === id);
  if (!review) return;
  review.reply = reply;
  if (review.status === "pending") review.status = "published";
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Reply saved", "The storefront reply is visible with the review.");
}

function verifyVendor(id) {
  const vendor = vendorById(id);
  if (!vendor) return;
  vendor.verified = true;
  persistWorkspaceData();
  render();
  showToast("Storefront verified", vendor.name + " has passed JOVAN verification.");
}

function approveAiDraft(id) {
  const draft = appState.aiDrafts.find((entry) => entry.id === id);
  if (!draft) return;
  draft.status = "approved";
  draft.completeness = 100;
  draft.note = "Reviewed and approved by " + currentUserName() + ".";
  persistWorkspaceData();
  render();
  showToast("AI store approved", draft.store + " is cleared for the JOVAN marketplace.");
}

/* ---------- account & security ---------- */

function handleProfileSubmit(form) {
  const name = (form.elements.namedItem("name").value || "").trim();
  const email = (form.elements.namedItem("email").value || "").trim();
  const phone = (form.elements.namedItem("phone").value || "").trim();
  const address = (form.elements.namedItem("address").value || "").trim();
  const bio = (form.elements.namedItem("bio").value || "").trim();
  const error = document.getElementById("profile-error");
  if (name.length < 2) {
    showFormError(error, "Add your full name.");
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showFormError(error, "Add a valid email address.");
    return;
  }
  appState.profile = { ...appState.profile, name, email, phone, address, bio };
  if (appState.session) {
    appState.session.name = name;
    appState.session.email = email;
    persistSession(appState.session, true);
  }
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Profile saved", "Your workspace details are up to date.");
}

function handlePasswordSubmit(form) {
  const current = form.elements.namedItem("current").value || "";
  const next = form.elements.namedItem("next").value || "";
  const confirm = form.elements.namedItem("confirm").value || "";
  const error = document.getElementById("password-error");
  if (current.length < 4) {
    showFormError(error, "Enter your current password.");
    return;
  }
  if (next.length < 6) {
    showFormError(error, "Your new password needs at least 6 characters.");
    return;
  }
  if (next !== confirm) {
    showFormError(error, "The new passwords do not match.");
    return;
  }
  appState.security.lastPasswordChangeAt = new Date().toISOString();
  persistWorkspaceData();
  uiState.modal = null;
  render();
  showToast("Password updated", "Your new password is active for this demo workspace.");
}

function toggleSecuritySetting(key) {
  if (!["twoFactor", "loginAlerts", "payoutApproval"].includes(key)) return;
  appState.security[key] = !appState.security[key];
  persistWorkspaceData();
  render();
  const labels = { twoFactor: "Two-factor authentication", loginAlerts: "Login alerts", payoutApproval: "Payout approval" };
  showToast("Security updated", labels[key] + " is now " + (appState.security[key] ? "on" : "off") + ".");
}

function logoutOtherSessions() {
  appState.security.sessions = appState.security.sessions.filter((session) => session.current);
  persistWorkspaceData();
  render();
  showToast("Other sessions signed out", "Only this device remains signed in.");
}

/* ---------- commerce exports ---------- */

function exportPaymentsCsv() {
  const rows = [
    ["JOVAN PAYSTACK PAYMENTS (NGN)"],
    ["Generated", formatDateTime(new Date().toISOString())],
    [],
    ["Reference", "Date/time", "Customer", "Email", "Storefront", "Channel", "Amount (NGN)", "Fee (NGN)", "Net (NGN)", "Status", "Order"],
    ...sortedPayments().map((payment) => [
      payment.reference,
      formatDateTime(payment.paidAt),
      payment.customer,
      payment.email,
      payment.storefront,
      payment.channel,
      Number(payment.amount).toFixed(2),
      Number(payment.fee).toFixed(2),
      Number(payment.net).toFixed(2),
      paymentStatusInfo(payment.status).label,
      payment.orderId || ""
    ])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-paystack-payments-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Payments exported", "Every Paystack payment and fee is ready in your downloads.");
}

function exportCustomersCsv() {
  const rows = [
    ["JOVAN CUSTOMERS (NGN)"],
    [],
    ["Customer", "Email", "Phone", "City", "Joined", "Orders", "Lifetime spend (NGN)", "Wishlist", "Following", "Verified"],
    ...appState.customers.map((customer) => [
      customer.name,
      customer.email,
      customer.phone,
      customer.city,
      formatDateTime(customer.joinedAt),
      String(customerOrderCount(customer.id)),
      customerSpend(customer.id).toFixed(2),
      (customer.wishlist || []).join("; "),
      (customer.follows || []).join("; "),
      customer.verified ? "Yes" : "No"
    ])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-customers-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Customers exported", "The customer directory has been downloaded.");
}

function exportProductsCsv() {
  const rows = [
    ["JOVAN PRODUCT PROFITABILITY (NGN)"],
    [],
    ["Product", "Storefront", "Category", "Price", "Unit cost", "Paystack fee", "Net profit/unit", "Margin %", "Sold 30d", "Stock", "Returns", "Health"],
    ...sortedCatalog().map((product) => [
      product.name,
      product.vendor,
      product.category,
      Number(product.price).toFixed(2),
      Number(product.cost).toFixed(2),
      paystackFee(product.price).toFixed(2),
      productProfit(product).toFixed(2),
      productMargin(product).toFixed(1),
      String(product.sold30d),
      String(product.stock),
      String(product.returns),
      productHealthInfo(product).label
    ])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-products-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Products exported", "Every product margin is ready in your downloads.");
}

function copyWebhookUrl() {
  const url = appState.paystack.webhookUrl;
  const fallback = () => {
    const area = document.createElement("textarea");
    area.value = url;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try { document.execCommand("copy"); } catch (error) { /* no-op */ }
    area.remove();
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).catch(fallback);
  } else {
    fallback();
  }
  showToast("Webhook copied", url);
}

function openPayouts() {
  uiState.commerceTab = "transfers";
  uiState.modal = null;
  if (getRoute() !== "commerce") navigate("commerce");
  else render();
}

/* ---------- downloads ---------- */

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType || "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function exportTransactionsCsv() {
  const rows = [
    ["ID", "Merchant", "Category", "Requested by", "Date", "Amount", "Status", "Account", "Note"],
    ...sortedTransactions().map((tx) => [
      tx.id,
      tx.merchant,
      tx.category,
      tx.requester,
      new Date(tx.createdAt).toLocaleString("en-US"),
      Number(tx.amount).toFixed(2),
      tx.status,
      tx.account || "",
      tx.note || ""
    ])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-transactions-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Export ready", "Your transaction ledger has been downloaded.");
}

function exportVendorsCsv() {
  const rows = [
    ["Storefront", "Owner", "Category", "Storefront URL", "Status", "Products", "Monthly sales", "Orders", "Payout due", "Top products"],
    ...appState.vendors.map((vendor) => [
      vendor.name,
      vendor.owner,
      vendor.category,
      vendor.handle,
      vendorStatusInfo(vendor.status).label,
      String(vendor.products),
      Number(vendor.sales || 0).toFixed(2),
      String(vendor.orders || 0),
      Number(vendor.payoutDue || 0).toFixed(2),
      (vendor.topProducts || []).map((product) => product.name).join("; ")
    ])
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-storefronts-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Storefronts exported", "Every vendor shop is ready in your downloads.");
}

function exportAnalyticsReport() {
  const range = CASHFLOW[uiState.analyticsRange] ? uiState.analyticsRange : "30D";
  const dataset = CASHFLOW[range];
  const inflow = dataset.inflow.reduce((sum, value) => sum + value, 0);
  const outflow = dataset.outflow.reduce((sum, value) => sum + value, 0);
  const pending = pendingTransactions();
  const approved = approvedTransactions();
  const declined = declinedTransactions();
  const decided = approved.length + declined.length;
  const approvalRate = decided ? Math.round((approved.length / decided) * 100) : 100;
  const spent = monthlySpent();
  const budget = Number(appState.money.monthlyBudget || 0);
  const categories = CATEGORY_ORDER
    .map((name) => ({ name, amount: Number(appState.money.categorySpend[name] || 0) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const vendors = Object.values(approved.reduce((groups, tx) => {
    if (!groups[tx.merchant]) groups[tx.merchant] = { name: tx.merchant, amount: 0 };
    groups[tx.merchant].amount += Number(tx.amount || 0);
    return groups;
  }, {})).sort((a, b) => b.amount - a.amount).slice(0, 5);

  const rows = [
    ["JOVAN ANALYTICS REPORT"],
    ["Workspace", currentCompany()],
    ["Prepared for", currentUserName()],
    ["Generated", formatDateFull()],
    ["Cash flow range", range === "30D" ? "Last 30 days" : range],
    [],
    ["CASH FLOW", "Amount"],
    ["Revenue in", inflow.toFixed(2)],
    ["Payouts out", outflow.toFixed(2)],
    ["Net cash flow", (inflow - outflow).toFixed(2)],
    ["Net margin", Math.round(((inflow - outflow) / Math.max(1, inflow)) * 100) + "%"],
    [],
    ["SPENDING", "Amount"],
    ["Monthly budget", budget.toFixed(2)],
    ["Spent this month", spent.toFixed(2)],
    ["Budget remaining", (budget - spent).toFixed(2)],
    ["Budget used", Math.round((spent / Math.max(1, budget)) * 100) + "%"],
    ["Pending requests", String(pending.length)],
    ["Pending value", pendingTotal().toFixed(2)],
    ["Approval rate", approvalRate + "%"],
    [],
    ["SPEND BY CATEGORY", "Amount"],
    ...categories.map((entry) => [entry.name, entry.amount.toFixed(2)]),
    [],
    ["VENDOR STOREFRONTS", "Status", "Products", "Monthly sales", "Payout due"],
    ...appState.vendors.map((vendor) => [
      vendor.name,
      vendorStatusInfo(vendor.status).label,
      String(vendor.products),
      Number(vendor.sales || 0).toFixed(2),
      Number(vendor.payoutDue || 0).toFixed(2)
    ]),
    [],
    ["TOP PAYEES", "Approved spend"],
    ...vendors.map((vendor) => [vendor.name, vendor.amount.toFixed(2)]),
    [],
    ["TEAM", "Status"],
    ...appState.team.map((member) => [member.name, member.status === "out" ? "Away" : "Checked in"]),
    [],
    ["Generated by JOVAN · Demo workspace"]
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  triggerDownload("jovan-analytics-" + new Date().toISOString().slice(0, 10) + ".csv", csv, "text/csv;charset=utf-8");
  showToast("Report ready", "Your JOVAN analytics summary has been downloaded.");
}

function downloadReceipt(id) {
  const tx = appState.transactions.find((item) => item.id === id);
  if (!tx) return;
  const receipt = [
    "JOVAN — DEMO RECEIPT",
    "====================",
    "",
    "Request:      " + tx.id,
    "Merchant:     " + tx.merchant,
    "Requested by: " + tx.requester,
    "Category:     " + tx.category,
    "Amount:       " + formatCurrency(tx.amount, 2),
    "Status:       " + tx.status.toUpperCase(),
    "Date:         " + new Date(tx.createdAt).toLocaleString("en-US"),
    "Card:         " + (tx.account || "Team card"),
    "",
    "Note:",
    tx.note || "No note provided.",
    "",
    "This receipt is part of the JOVAN demo workspace.",
    "No real payment was made."
  ].join("\n");
  triggerDownload("jovan-receipt-" + tx.id + ".txt", receipt);
  showToast("Receipt downloaded", tx.id + " is ready in your downloads.");
}

function downloadWorkspaceData() {
  const payload = {
    exportedAt: new Date().toISOString(),
    workspace: currentCompany(),
    session: appState.session ? { name: appState.session.name, email: appState.session.email, role: appState.session.role } : null,
    money: appState.money,
    transactions: appState.transactions,
    vendors: appState.vendors,
    team: appState.team,
    customers: appState.customers,
    catalog: appState.catalog,
    payments: appState.payments,
    orders: appState.orders,
    enquiries: appState.enquiries,
    transfers: appState.transfers,
    promotions: appState.promotions,
    broadcasts: appState.broadcasts,
    reviews: appState.reviews,
    aiDrafts: appState.aiDrafts,
    productChecks: appState.productChecks,
    paystack: appState.paystack,
    profile: appState.profile,
    payoutAccount: appState.payoutAccount,
    security: appState.security,
    rules: appState.rules,
    cards: appState.cards
  };
  triggerDownload("jovan-workspace-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(payload, null, 2), "application/json");
  showToast("Workspace exported", "A JSON snapshot of your demo workspace has been downloaded.");
}

/* ---------- search commands ---------- */

function executeSearchCommand(command) {
  if (command === "new-request") {
    openModal("request");
  } else if (command === "vendor") {
    openModal("vendor-new");
  } else if (command === "kiosk") {
    openModal("kiosk");
  } else if (command === "export") {
    closeModal();
    exportTransactionsCsv();
  } else if (command === "budget") {
    openModal("budget");
  }
}

/* ---------- event delegation ---------- */

function handleAction(action, data, element, event) {
  switch (action) {
    case "toggle-password": {
      const input = document.getElementById("login-password");
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      element.innerHTML = icon(show ? "eyeOff" : "eye");
      element.setAttribute("aria-label", show ? "Hide password" : "Show password");
      input.focus();
      return;
    }
    case "demo-login":
      handleDemoLogin(element);
      return;
    case "logout":
      handleLogout();
      return;
    case "toggle-sidebar": {
      const open = !document.body.classList.contains("sidebar-open");
      document.body.classList.toggle("sidebar-open", open);
      element.setAttribute("aria-expanded", String(open));
      element.setAttribute("aria-label", open ? "Close dashboard navigation" : "Open dashboard navigation");
      if (open) {
        const firstItem = document.querySelector(".sidebar .nav-item");
        if (firstItem) firstItem.focus();
      }
      return;
    }
    case "close-sidebar": {
      document.body.classList.remove("sidebar-open");
      const trigger = document.querySelector('[data-action="toggle-sidebar"]');
      if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-label", "Open dashboard navigation");
        trigger.focus();
      }
      return;
    }
    case "open-request":
      openModal("request");
      return;
    case "open-kiosk":
      openModal("kiosk");
      return;
    case "open-budget":
      openModal("budget");
      return;
    case "open-workspace":
      openModal("workspace");
      return;
    case "open-account":
      openModal("account");
      return;
    case "open-help":
      openModal("help");
      return;
    case "open-reset":
      openModal("reset");
      return;
    case "open-search":
      openModal("search");
      return;
    case "close-modal":
      closeModal();
      return;
    case "open-notifications":
      toggleNotifications();
      return;
    case "close-notifications":
      closeNotifications();
      return;
    case "view-tx":
      openModal("transaction", { id: data.id });
      return;
    case "view-vendor":
      openModal("vendor", { id: data.id });
      return;
    case "open-vendor":
      openModal("vendor-new");
      return;
    case "export-vendors":
      exportVendorsCsv();
      return;
    case "toggle-vendor":
      toggleVendorStatus(data.id);
      return;
    case "set-vendor-filter":
      uiState.vendorFilter = data.filter || "all";
      render();
      return;
    case "approve-tx":
      decideTransaction(data.id, "approved");
      return;
    case "decline-tx":
      decideTransaction(data.id, "declined");
      return;
    case "toggle-member":
      toggleMember(data.id);
      return;
    case "toggle-rule":
      toggleRule(data.id);
      return;
    case "toggle-card":
      toggleCard(data.id);
      return;
    case "edit-category":
      openModal("category", { category: data.category });
      return;
    case "review-pending":
      uiState.txSearch = "";
      uiState.txStatus = "pending";
      uiState.txCategory = "all";
      navigate("transactions");
      return;
    case "set-team-filter":
      uiState.teamFilter = data.filter || "all";
      render();
      return;
    case "set-chart-range":
      if (data.context === "analytics") uiState.analyticsRange = data.range;
      else uiState.cashflowRange = data.range;
      render();
      return;
    case "export-csv":
      exportTransactionsCsv();
      return;
    case "export-report":
      exportAnalyticsReport();
      return;
    case "download-receipt":
      downloadReceipt(data.id);
      return;
    case "download-data":
      downloadWorkspaceData();
      return;
    case "reset-demo":
      resetDemoData();
      return;
    case "modal-go":
      closeNotifications();
      closeModal();
      navigate(data.target);
      return;
    case "search-command":
      executeSearchCommand(data.command);
      return;
    case "search-route":
      navigate(data.route);
      return;
    case "search-vendor":
      closeModal();
      openModal("vendor", { id: data.id });
      return;
    case "search-tx":
      openModal("transaction", { id: data.id });
      return;
    case "search-customer":
      openModal("customer", { id: data.id });
      return;
    case "search-product":
      openModal("product", { id: data.id });
      return;
    case "notif-tx":
      closeNotifications();
      openModal("transaction", { id: data.id });
      return;
    case "notif-vendor":
      closeNotifications();
      openModal("vendor", { id: data.id });
      return;
    case "notif-route":
      closeNotifications();
      navigate(data.routeTarget || "overview");
      return;
    case "open-sale":
      openModal("sale");
      return;
    case "open-paystack":
      openModal("paystack");
      return;
    case "sync-paystack":
      syncPaystack();
      return;
    case "copy-webhook":
      copyWebhookUrl();
      return;
    case "set-commerce-tab":
      uiState.commerceTab = data.tab || "payments";
      render();
      return;
    case "set-payment-filter":
      uiState.paymentFilter = data.filter || "all";
      render();
      return;
    case "set-order-filter":
      uiState.orderFilter = data.filter || "all";
      render();
      return;
    case "set-product-filter":
      uiState.productFilter = data.filter || "all";
      render();
      return;
    case "set-marketing-tab":
      uiState.marketingTab = data.tab || "promotions";
      render();
      return;
    case "view-payment":
      openModal("payment", { id: data.id });
      return;
    case "view-customer":
      openModal("customer", { id: data.id });
      return;
    case "view-order":
      openModal("order", { id: data.id });
      return;
    case "view-transfer":
      openModal("transfer", { id: data.id });
      return;
    case "view-product":
      openModal("product", { id: data.id });
      return;
    case "open-product":
      openModal("product-new");
      return;
    case "confirm-delete-product":
      openModal("product-delete", { id: data.id });
      return;
    case "delete-product":
      removeProduct(data.id);
      return;
    case "open-promotion":
      openModal("promotion-new");
      return;
    case "open-broadcast":
      openModal("broadcast-new");
      return;
    case "open-review":
      openModal("review", { id: data.id });
      return;
    case "open-profile":
      openModal("profile");
      return;
    case "open-security":
      openModal("security");
      return;
    case "open-password":
      openModal("password");
      return;
    case "open-payout-account":
      openModal("payout-account");
      return;
    case "open-payouts":
      openPayouts();
      return;
    case "view-ai":
      openModal("ai", { id: data.id });
      return;
    case "advance-transfer":
      advanceTransfer(data.id);
      return;
    case "advance-delivery":
      advanceOrderDelivery(data.id);
      return;
    case "resolve-enquiry":
      resolveEnquiry(data.id);
      return;
    case "run-product-check":
      runProductCheck();
      return;
    case "toggle-promo":
      togglePromotion(data.id);
      return;
    case "approve-review":
      approveReview(data.id);
      return;
    case "verify-vendor":
      verifyVendor(data.id);
      return;
    case "approve-ai":
      approveAiDraft(data.id);
      return;
    case "toggle-security":
      toggleSecuritySetting(data.key);
      return;
    case "logout-others":
      logoutOtherSessions();
      return;
    case "export-payments":
      exportPaymentsCsv();
      return;
    case "export-customers":
      exportCustomersCsv();
      return;
    case "export-products":
      exportProductsCsv();
      return;
    case "complete-onboarding": {
      localStorage.setItem("jovan.onboardingCompleted", "true");
      localStorage.setItem("jovan.onboardName", data.name || "Store");
      uiState.modal = null;
      closeModal();
      showToast("Onboarding complete", "Your store is now ready. You can access the dashboard.");
      render();
      return;
    }
    default:
      return;
  }
}

document.addEventListener("click", (event) => {
  const actionElement = event.target.closest("[data-action]");
  if (actionElement) {
    event.preventDefault();
    handleAction(actionElement.getAttribute("data-action"), actionElement.dataset, actionElement, event);
    return;
  }
  const routeElement = event.target.closest("[data-route]");
  if (routeElement) {
    event.preventDefault();
    navigate(routeElement.getAttribute("data-route"));
  }
});

document.addEventListener("input", (event) => {
  const target = event.target;

  if (target.id === "login-email" || target.id === "login-password") {
    clearLoginError();
  }

  if (target.id === "tx-search-input") {
    uiState.txSearch = target.value;
    updateTransactionResults();
  }

  if (target.id === "command-search") {
    uiState.searchQuery = target.value;
    const results = document.getElementById("search-results");
    if (results) results.innerHTML = searchResultsMarkup(uiState.searchQuery);
  }

  if (target.id === "customer-search") {
    uiState.customerSearch = target.value;
    updateCustomerResults();
  }

  if (target.id === "sale-product" || target.id === "sale-qty") {
    const productSelect = document.getElementById("sale-product");
    const qtyInput = document.getElementById("sale-qty");
    const amountInput = document.getElementById("sale-amount");
    const selected = productSelect && productSelect.selectedOptions[0];
    if (amountInput && selected) {
      const price = Number(selected.dataset.price || 0);
      const qty = Math.max(1, Number(qtyInput && qtyInput.value) || 1);
      amountInput.value = String(price * qty);
    }
  }

  if (target.closest("#request-form") || target.closest("#budget-form") || target.closest("#category-form") || target.closest("#vendor-form") || target.closest("#sale-form") || target.closest("#product-form") || target.closest("#promotion-form") || target.closest("#broadcast-form") || target.closest("#profile-form") || target.closest("#password-form") || target.closest("#review-reply-form")) {
    target.classList.remove("invalid");
    const error = target.closest(".modal")?.querySelector(".form-error.visible");
    if (error) error.classList.remove("visible");
  }
});

document.addEventListener("change", (event) => {
  const target = event.target;
  if (target.matches("[data-filter]")) {
    if (target.dataset.filter === "status") uiState.txStatus = target.value;
    if (target.dataset.filter === "category") uiState.txCategory = target.value;
    updateTransactionResults();
  }
});

document.addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const formId = form.getAttribute("id");
  if (formId === "login-form") handleLoginSubmit(form);
  if (formId === "request-form") handleRequestSubmit(form);
  if (formId === "budget-form") handleBudgetSubmit(form);
  if (formId === "category-form") handleCategorySubmit(form);
  if (formId === "vendor-form") handleVendorSubmit(form);
  if (formId === "sale-form") handleSaleSubmit(form);
  if (formId === "product-form") handleProductSubmit(form);
  if (formId === "promotion-form") handlePromotionSubmit(form);
  if (formId === "broadcast-form") handleBroadcastSubmit(form);
  if (formId === "review-reply-form") handleReviewReply(form);
  if (formId === "profile-form") handleProfileSubmit(form);
  if (formId === "password-form") handlePasswordSubmit(form);
  if (formId === "onboarding-form") handleOnboardingSubmit(form);
});

document.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();

  if ((event.metaKey || event.ctrlKey) && key === "k") {
    event.preventDefault();
    if (appState.session) openModal("search");
    return;
  }

  if (event.key === "Escape") {
    if (uiState.modal) {
      closeModal();
      return;
    }
    if (uiState.notificationsOpen) {
      closeNotifications();
      return;
    }
    if (document.body.classList.contains("sidebar-open")) {
      document.body.classList.remove("sidebar-open");
      const trigger = document.querySelector('[data-action="toggle-sidebar"]');
      if (trigger) {
        trigger.setAttribute("aria-expanded", "false");
        trigger.setAttribute("aria-label", "Open dashboard navigation");
        trigger.focus();
      }
    }
    return;
  }

  if (event.key === "Enter" && uiState.modal && uiState.modal.type === "search" && event.target.id === "command-search") {
    const firstResult = document.querySelector("#search-results .search-result");
    if (firstResult) {
      event.preventDefault();
      firstResult.click();
    }
  }
});

window.addEventListener("hashchange", handleHashChange);

/* ---------- boot ---------- */

if (typeof window.JOVAN_VENDOR_BOOTSTRAP === "function") {
  appRoot.innerHTML = '<main class="login-shell" role="status"><section class="login-main"><div class="login-panel"><p class="login-kicker">JOVAN vendor workspace</p><h1>Loading your store.</h1><p class="login-subtitle">Connecting your secure account and current store data.</p></div></section></main>';
  Promise.resolve(window.JOVAN_VENDOR_BOOTSTRAP()).then(() => {
    if (!window.JOVAN_VENDOR_AUTH_REDIRECTED) {
      render();
      if (typeof window.JOVAN_VENDOR_START_TOUR === "function") window.JOVAN_VENDOR_START_TOUR();
    }
  }).catch((error) => {
    console.error("Could not open the JOVAN vendor workspace:", error);
    appRoot.innerHTML = '<main class="login-shell" role="alert"><section class="login-main"><div class="login-panel"><p class="login-kicker">JOVAN vendor workspace</p><h1>We could not load your workspace.</h1><p class="login-subtitle">' + esc(error && error.message || "Check your connection and account, then open the dashboard again.") + '</p><a class="btn btn-primary" href="../../support.html">Contact support</a></div></section></main>';
  });
} else {
  render();
}
