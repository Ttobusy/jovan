/* =========================================================
   JOVAN — modals, command search and notifications
   ========================================================= */

function modalShell({ kicker, title, description, body, wide = false }) {
  return `
    <div class="modal-layer">
      <div class="modal-backdrop" data-action="close-modal"></div>
      <div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
        <div class="modal-head">
          <div>
            ${kicker ? `<div class="modal-kicker">${esc(kicker)}</div>` : ""}
            <h2 id="modal-title">${esc(title)}</h2>
            ${description ? `<p>${description}</p>` : ""}
          </div>
          <button class="modal-close" type="button" data-action="close-modal" aria-label="Close dialog">${icon("x")}</button>
        </div>
        <div class="modal-body">${body}</div>
      </div>
    </div>
  `;
}

function modalView(modal) {
  if (!modal) return "";
  if (modal.type === "request") return requestModal();
  if (modal.type === "transaction") return transactionDetailModal(modal.id);
  if (modal.type === "vendor") return vendorDetailModal(modal.id);
  if (modal.type === "vendor-new") return newVendorModal();
  if (modal.type === "budget") return budgetModal();
  if (modal.type === "category") return categoryBudgetModal(modal.category);
  if (modal.type === "account") return accountModal();
  if (modal.type === "workspace") return workspaceModal();
  if (modal.type === "help") return helpModal();
  if (modal.type === "kiosk") return kioskModal();
  if (modal.type === "reset") return resetModal();
  if (modal.type === "search") return searchModal();
  if (modal.type === "sale") return recordSaleModal();
  if (modal.type === "payment") return paymentDetailModal(modal.id);
  if (modal.type === "customer") return customerDetailModal(modal.id);
  if (modal.type === "order") return orderDetailModal(modal.id);
  if (modal.type === "transfer") return transferDetailModal(modal.id);
  if (modal.type === "product") return productDetailModal(modal.id);
  if (modal.type === "product-delete") return productDeleteModal(modal.id);
  if (modal.type === "product-new") return productNewModal();
  if (modal.type === "promotion-new") return promotionNewModal();
  if (modal.type === "broadcast-new") return broadcastNewModal();
  if (modal.type === "review") return reviewDetailModal(modal.id);
  if (modal.type === "profile") return profileModal();
  if (modal.type === "security") return securityModal();
  if (modal.type === "password") return passwordModal();
  if (modal.type === "paystack") return paystackModal();
  if (modal.type === "payout-account") return payoutAccountModal();
  if (modal.type === "vendor-onboarding") return vendorOnboardingModal();
  if (modal.type === "ai") return aiDetailModal(modal.id);
  return "";
}

/* ---------- create request ---------- */

function requestModal() {
  const categories = CATEGORY_ORDER.map((category) => `<option value="${esc(category)}"${category === "Platform" ? " selected" : ""}>${esc(category)}</option>`).join("");
  return modalShell({
    kicker: "New spend request",
    title: "What needs approving?",
    description: "Requests above " + esc(formatCurrency(appState.money.approvalThreshold, 0)) + " need a second approval before they clear.",
    body: `
      <form class="modal-form" id="request-form" novalidate>
        <div class="field">
          <label for="request-merchant">Vendor or purpose</label>
          <input class="text-input" id="request-merchant" name="merchant" type="text" maxlength="80" placeholder="e.g. Figma, client lunch, studio supplies" autocomplete="off" required />
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="request-amount">Amount</label>
            <div class="amount-input input-shell" style="display:flex">
              <span>₦</span>
              <input class="no-icon" id="request-amount" name="amount" type="number" min="0.01" step="0.01" placeholder="0.00" inputmode="decimal" required />
            </div>
          </div>
          <div class="field">
            <label for="request-category">Category</label>
            <select class="select" id="request-category" name="category">${categories}</select>
          </div>
        </div>

        <div class="field">
          <label for="request-note">Note <span style="color:var(--faint);font-weight:500">(optional)</span></label>
          <textarea class="text-input" id="request-note" name="note" maxlength="240" placeholder="Add context for the reviewer…"></textarea>
        </div>

        <div class="helper-callout">
          ${icon("shield")}
          <span>This request will be visible to everyone in ${esc(currentCompany())}. You can review or add a receipt before it is approved.</span>
        </div>

        <div class="form-error" id="request-error" role="alert">${icon("alert")}<span></span></div>

        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${icon("send")} Submit request</button>
        </div>
      </form>
    `,
    wide: true
  });
}

/* ---------- transaction detail ---------- */

function transactionDetailModal(id) {
  const tx = appState.transactions.find((item) => item.id === id);
  if (!tx) {
    return modalShell({
      kicker: "Transactions",
      title: "Request not found",
      body: `<p class="muted-copy">This request may have been removed from the demo workspace.</p><div class="modal-actions"><button class="btn btn-primary" data-action="close-modal" type="button">Close</button></div>`
    });
  }
  const isPending = tx.status === "pending";

  return modalShell({
    kicker: statusClassForTransaction(tx.status) + " request · " + tx.id,
    title: "Transaction details",
    body: `
      <div class="tx-detail-top">
        ${merchantMarkup(tx)}
        <div class="tx-detail-merchant">
          <strong>${esc(tx.merchant)}</strong>
          <span>${esc(tx.category)} · ${esc(formatShortDate(tx.createdAt, true))}</span>
        </div>
        <div class="tx-detail-amount">${esc(formatCurrency(tx.amount, 2))}</div>
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Status</span>${transactionStatusChip(tx.status)}</div>
        <div class="detail-item"><span>Requested by</span><strong>${esc(tx.requester)}</strong></div>
        <div class="detail-item"><span>Category</span><strong>${esc(tx.category)}</strong></div>
        <div class="detail-item"><span>Card</span><strong>${esc(tx.account || "Team card")}</strong></div>
        <div class="detail-item"><span>Submitted</span><strong>${esc(formatShortDate(tx.createdAt, true))}</strong></div>
        <div class="detail-item"><span>Approval route</span><strong>${Number(tx.amount) > appState.money.approvalThreshold ? "Second approval required" : "Standard review"}</strong></div>
      </div>

      <div class="detail-note">
        <span>Note from ${esc(tx.requester)}</span>
        <p>${esc(tx.note || "No note was added to this request.")}</p>
      </div>

      <div class="receipt-box">
        ${icon("receipt")}
        <div class="receipt-box-copy">
          <strong>Receipt available</strong>
          <span>jovan-receipt-${esc(tx.id)}.txt</span>
        </div>
        <button type="button" data-action="download-receipt" data-id="${esc(tx.id)}">Download</button>
      </div>

      <div class="detail-actions">
        ${isPending ? `
          <button class="btn btn-danger" type="button" data-action="decline-tx" data-id="${esc(tx.id)}">${icon("x")} Decline</button>
          <button class="btn btn-primary" type="button" data-action="approve-tx" data-id="${esc(tx.id)}">${icon("check")} Approve request</button>
        ` : `
          <button class="btn btn-secondary" type="button" data-action="close-modal">${icon("x")} Close</button>
          <button class="btn btn-primary" type="button" data-action="modal-go" data-target="transactions">${icon("transactions")} All transactions</button>
        `}
      </div>
    `,
    wide: true
  });
}

/* ---------- vendors ---------- */

function vendorDetailModal(id) {
  const vendor = vendorById(id);
  if (!vendor) {
    return modalShell({
      kicker: "Storefronts",
      title: "Vendor not found",
      body: `<p class="muted-copy">This storefront may have been removed from the demo workspace.</p><div class="modal-actions"><button class="btn btn-primary" data-action="close-modal" type="button">Close</button></div>`
    });
  }
  const info = vendorStatusInfo(vendor.status);
  const accent = vendor.accent || "#e5e1d9";
  const products = vendor.topProducts || [];
  const actionLabel = vendor.status === "live" ? "Pause storefront" : vendor.status === "paused" ? "Reactivate storefront" : "Approve & go live";
  return modalShell({
    kicker: "Storefront · " + vendor.category,
    title: vendor.name,
    body: `
      <div class="vendor-detail-head" style="--store-accent:${esc(accent)}">
        <span class="vendor-detail-logo" style="background:${esc(accent)}">${esc(initials(vendor.name))}</span>
        <div class="vendor-detail-copy">
          <strong>${esc(vendor.handle)}</strong>
          <span>Owned by ${esc(vendor.owner)} · ${formatNumber(vendor.products)} ${plural(Number(vendor.products), "product")} on display</span>
        </div>
        <span class="status ${info.className}">${esc(info.label)}</span>
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Monthly sales</span><strong>${esc(formatCurrency(vendor.sales, 0))}</strong></div>
        <div class="detail-item"><span>Orders this month</span><strong>${formatNumber(vendor.orders)}</strong></div>
        <div class="detail-item"><span>Payout due</span><strong>${esc(formatCurrency(vendor.payoutDue, 0))}</strong></div>
        <div class="detail-item"><span>Storefront URL</span><strong>${esc(vendor.handle)}</strong></div>
      </div>

      <div class="vendor-products-block">
        <div class="vendor-products-head">
          <span>Products on display</span>
          <span>${formatNumber(vendor.products)} in catalog</span>
        </div>
        ${products.length ? `
          <div class="vendor-products-list">
            ${products.map((product, index) => `
              <div class="vendor-product-row">
                <span class="vendor-product-thumb" style="background:${esc(accent)}">${esc(initials(product.name))}</span>
                <div class="vendor-product-copy">
                  <strong>${esc(product.name)}</strong>
                  <span>${index === 0 ? "Best seller · " : ""}Ready to ship</span>
                </div>
                <span class="vendor-product-price">${esc(formatCurrency(product.price, 0))}</span>
              </div>
            `).join("")}
          </div>
        ` : `<p class="muted-copy">No products have been added yet. This vendor can build the catalog before launch.</p>`}
      </div>

      <div class="storefront-tags vendor-detail-tags">
        ${(vendor.tags || []).map((tag) => `<span>${esc(tag)}</span>`).join("")}
      </div>

      <div class="helper-callout">
        ${icon("storefront")}
        <span>Shoppers see this storefront on the JOVAN marketplace — a focused shop page with the vendor's products, story and checkout.</span>
      </div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        <button class="btn btn-primary" type="button" data-action="toggle-vendor" data-id="${esc(vendor.id)}">${icon(vendor.status === "paused" ? "eye" : "check")} ${actionLabel}</button>
      </div>
    `,
    wide: true
  });
}

function newVendorModal() {
  const categories = VENDOR_CATEGORIES.map((category) => `<option value="${esc(category)}">${esc(category)}</option>`).join("");
  return modalShell({
    kicker: "New storefront",
    title: "Add a vendor to JOVAN",
    description: "Set up a shop page, add the first product, and invite the seller to finish their storefront.",
    body: `
      <form class="modal-form" id="vendor-form" novalidate>
        <div class="field">
          <label for="vendor-name">Storefront name</label>
          <input class="text-input" id="vendor-name" name="name" type="text" maxlength="60" placeholder="e.g. Field & Form" autocomplete="off" required />
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="vendor-owner">Vendor / owner</label>
            <input class="text-input" id="vendor-owner" name="owner" type="text" maxlength="60" placeholder="e.g. Lena Ortiz" autocomplete="off" required />
          </div>
          <div class="field">
            <label for="vendor-category">Category</label>
            <select class="select" id="vendor-category" name="category">${categories}</select>
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="vendor-product">First product <span style="color:var(--faint);font-weight:500">(optional)</span></label>
            <input class="text-input" id="vendor-product" name="product" type="text" maxlength="60" placeholder="e.g. Cedar Serving Board" autocomplete="off" />
          </div>
          <div class="field">
            <label for="vendor-price">Price</label>
            <div class="amount-input input-shell" style="display:flex">
              <span>₦</span>
              <input class="no-icon" id="vendor-price" name="price" type="number" min="0" step="1" placeholder="0" inputmode="decimal" />
            </div>
          </div>
        </div>

        <div class="field">
          <label for="vendor-products">Starting catalog size</label>
          <input class="text-input" id="vendor-products" name="products" type="number" min="0" max="500" step="1" value="12" />
          <span class="field-hint">You can add more products to the storefront later.</span>
        </div>

        <div class="helper-callout">
          ${icon("info")}
          <span>New storefronts start in onboarding. They stay hidden from shoppers until you review and approve them.</span>
        </div>

        <div class="form-error" id="vendor-error" role="alert">${icon("alert")}<span></span></div>

        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${icon("storefront")} Create storefront</button>
        </div>
      </form>
    `,
    wide: true
  });
}

/* ---------- budgets ---------- */

function budgetModal() {
  return modalShell({
    kicker: "Monthly budget",
    title: "Adjust your total budget",
    description: "A clear ceiling helps the team make faster calls without the guesswork.",
    body: `
      <form class="modal-form" id="budget-form" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="budget-amount">Monthly budget</label>
            <div class="amount-input input-shell" style="display:flex">
              <span>₦</span>
              <input class="no-icon" id="budget-amount" name="budget" type="number" min="1" step="100" value="${appState.money.monthlyBudget}" required />
            </div>
            <span class="field-hint">Currently ${esc(formatCurrency(monthlySpent(), 0))} spent this month.</span>
          </div>
          <div class="field">
            <label>Remaining today</label>
            <div class="text-input" style="display:flex;align-items:center;color:var(--forest-mid);font-weight:700">${esc(formatCurrency(Math.max(0, appState.money.monthlyBudget - monthlySpent()), 0))}</div>
          </div>
        </div>

        <div class="helper-callout">
          ${icon("info")}
          <span>A lower budget won't block spending by itself. Pair it with approval rules for extra control.</span>
        </div>

        <div class="form-error" id="budget-error" role="alert">${icon("alert")}<span></span></div>

        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${icon("check")} Save budget</button>
        </div>
      </form>
    `,
    wide: true
  });
}

function categoryBudgetModal(category) {
  if (!CATEGORY_ORDER.includes(category)) return "";
  const current = Number(appState.money.categoryBudgets[category] || 0);
  const spent = Number(appState.money.categorySpend[category] || 0);
  return modalShell({
    kicker: category + " budget",
    title: "Set a category limit",
    description: "A category limit works alongside your overall monthly budget.",
    body: `
      <form class="modal-form" id="category-form" novalidate>
        <input type="hidden" name="category" value="${esc(category)}" />
        <div class="form-grid">
          <div class="field">
            <label for="category-amount">Monthly limit</label>
            <div class="amount-input input-shell" style="display:flex">
              <span>₦</span>
              <input class="no-icon" id="category-amount" name="limit" type="number" min="0" step="50" value="${current}" required />
            </div>
          </div>
          <div class="field">
            <label>Spent so far</label>
            <div class="text-input" style="display:flex;align-items:center;font-weight:700;color:var(--ink-soft)">${esc(formatCurrency(spent, 0))}</div>
          </div>
        </div>
        <div class="helper-callout">
          ${icon("info")}
          <span>${spent > current ? "This category is already over its current limit." : esc(formatCurrency(Math.max(0, current - spent), 0)) + " remains after this limit."}</span>
        </div>
        <div class="form-error" id="category-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${icon("check")} Save limit</button>
        </div>
      </form>
    `,
    wide: true
  });
}

/* ---------- workspace & account ---------- */

function accountModal() {
  const session = appState.session || {};
  return modalShell({
    kicker: "Account",
    title: "You're in good company.",
    body: `
      <div class="account-avatar">
        ${avatarMarkup(currentUserName(), "xl")}
        <div class="account-avatar-copy">
          <strong>${esc(currentUserName())}</strong>
          <span>${esc(session.email || "maya@jovan.co")} · ${esc(session.role || "Marketplace lead")}</span>
        </div>
        ${transactionStatusChip("approved").replace("Approved", "Active")}
      </div>

      <div class="account-menu-label">Workspace</div>
      <div class="account-menu">
        <button class="account-menu-item" type="button" data-action="open-workspace">${icon("building")} ${esc(currentCompany())} workspace</button>
        <button class="account-menu-item" type="button" data-action="download-data">${icon("download")} Download my workspace data</button>
      </div>

      <div class="account-menu-label">Session</div>
      <div class="account-menu">
        <button class="account-menu-item" type="button" data-action="open-reset">${icon("refresh")} Reset demo data</button>
        <button class="account-menu-item danger" type="button" data-action="logout">${icon("logout")} Sign out</button>
      </div>
    `
  });
}

function workspaceModal() {
  return modalShell({
    kicker: "Business workspace",
    title: currentCompany(),
    description: "A lightweight, private demo workspace running entirely in your browser.",
    body: `
      <div class="account-avatar">
        <span class="workspace-avatar" style="width:42px;height:42px;font-size:14px;border-radius:12px">${esc(businessInitials(currentCompany()))}</span>
        <div class="account-avatar-copy">
          <strong>${esc(currentCompany())}</strong>
          <span>Business plan · ${appState.team.length} seats · ${appState.cards.length} team card</span>
        </div>
      </div>

        <div class="detail-grid" style="padding-top:0">
          <div class="detail-item"><span>Monthly budget</span><strong>${esc(formatCurrency(appState.money.monthlyBudget, 0))}</strong></div>
          <div class="detail-item"><span>Approval threshold</span><strong>${esc(formatCurrency(appState.money.approvalThreshold, 0))}</strong></div>
          <div class="detail-item"><span>Live storefronts</span><strong>${liveVendors().length} of ${appState.vendors.length}</strong></div>
          <div class="detail-item"><span>Payouts due</span><strong>${esc(formatCurrency(payoutsDueTotal(), 0))}</strong></div>
          <div class="detail-item"><span>Active teammates</span><strong>${checkedInTeam().length} of ${appState.team.length}</strong></div>
          <div class="detail-item"><span>Pending requests</span><strong>${pendingTransactions().length}</strong></div>
        </div>

      <div class="helper-callout">
        ${icon("shield")}
        <span>Your workspace is stored locally in this browser. No data leaves this device in the demo.</span>
      </div>

      <div class="modal-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        <button class="btn btn-primary" type="button" data-action="modal-go" data-target="spending">${icon("wallet")} Spending controls</button>
      </div>
    `
  });
}

/* ---------- help ---------- */

function helpModal() {
  return modalShell({
    kicker: "Support",
    title: "How can we help?",
    description: "A few ways to keep moving. This demo is designed to work without a support queue.",
    body: `
      <div class="help-list">
        <button class="help-link" type="button" data-action="open-request">${icon("wallet")}<span><strong>Ask about a charge</strong><span>Create a spend request and add context for your reviewer.</span></span></button>
        <a class="help-link" href="mailto:support@jovan.app?subject=JOVAN%20demo%20question">${icon("mail")}<span><strong>Email the JOVAN team</strong><span>support@jovan.app · We usually reply within one business day.</span></span></a>
        <button class="help-link" type="button" data-action="open-kiosk">${icon("userCheck")}<span><strong>Open the team check-in board</strong><span>Check people in, out, or back from a break.</span></span></button>
      </div>

      <div class="helper-callout" style="margin-top:14px">
        ${icon("keyboard")}
        <span><strong>Quick shortcut:</strong> press <kbd>Ctrl</kbd> + <kbd>K</kbd> anywhere to search the workspace, jump between pages, or start a request.</span>
      </div>
    `
  });
}

/* ---------- check-in kiosk ---------- */

function kioskModal() {
  const checkedIn = checkedInTeam();
  const onSite = onSiteTeam();
  return modalShell({
    kicker: "Live attendance",
    title: "Team check-in",
    description: formatDateFull() + " · " + checkedIn.length + " of " + appState.team.length + " checked in",
    body: `
      <div class="helper-callout">
        ${icon("clock")}
        <span><strong>${onSite.length} on site</strong> and <strong>${remoteTeam().length} remote</strong>. Tap anyone to check them in or out. Changes save instantly.</span>
      </div>

      <div class="checkin-kiosk-list">
        ${appState.team.map((member) => {
          const info = statusInfo(member);
          const isAway = member.status === "out";
          return `
            <div class="kiosk-row">
              ${avatarMarkup(member.name, "md")}
              <div class="team-row-info">
                <div class="team-row-name">${esc(member.name)}</div>
                <div class="team-row-sub"><span class="roster-status ${info.className}">${info.label}</span><span>·</span><span>${esc(member.role)}</span></div>
              </div>
              <button class="btn ${isAway ? "btn-soft" : "btn-secondary"} btn-sm" type="button" data-action="toggle-member" data-id="${esc(member.id)}">${isAway ? "Check in" : "Check out"}</button>
            </div>
          `;
        }).join("")}
      </div>

      <div class="modal-actions" style="padding-top:16px">
        <button class="btn btn-primary" type="button" data-action="close-modal">Done</button>
      </div>
    `,
    wide: true
  });
}

/* ---------- reset ---------- */

function resetModal() {
  return modalShell({
    kicker: "Reset demo",
    title: "Start fresh?",
    description: "This resets storefronts, budgets, approvals, rules and check-ins back to the original demo state. It won't sign you out.",
    body: `
      <div class="helper-callout">
        ${icon("info")}
        <span>This only affects the local demo data stored in your browser. There's no undo, but the original sample data will return.</span>
      </div>
      <div class="modal-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Keep my changes</button>
        <button class="btn btn-primary" type="button" data-action="reset-demo">${icon("refresh")} Reset demo data</button>
      </div>
    `
  });
}

/* ---------- search ---------- */

const SEARCH_COMMANDS = [
  { id: "new-request", title: "New spend request", description: "Create a request and route it for approval", iconName: "plus" },
  { id: "vendor", title: "Add a vendor", description: "Set up a new storefront and product catalog", iconName: "storefront" },
  { id: "kiosk", title: "Open team check-in", description: "Check teammates in, out or back from break", iconName: "userCheck" },
  { id: "export", title: "Export transactions", description: "Download the full ledger as a CSV", iconName: "download" },
  { id: "budget", title: "Adjust total budget", description: "Change the monthly spending ceiling", iconName: "wallet" }
];

function searchResultsMarkup(query) {
  const normalized = String(query || "").trim().toLowerCase();
  const navMatches = NAV_ITEMS.filter((item) => !normalized || (item.label + " " + item.sub).toLowerCase().includes(normalized));
  const vendorMatches = appState.vendors
    .filter((vendor) => !normalized || [vendor.name, vendor.owner, vendor.category, vendor.handle].join(" ").toLowerCase().includes(normalized))
    .slice(0, 4);
  const transactions = sortedTransactions()
    .filter((tx) => !normalized || [tx.merchant, tx.requester, tx.category, tx.id].join(" ").toLowerCase().includes(normalized))
    .slice(0, 6);
  const customerMatches = normalized ? appState.customers
    .filter((customer) => [customer.name, customer.email, customer.phone, customer.city].join(" ").toLowerCase().includes(normalized))
    .slice(0, 3) : [];
  const productMatches = normalized ? appState.catalog
    .filter((product) => [product.name, product.vendor, product.category].join(" ").toLowerCase().includes(normalized))
    .slice(0, 3) : [];
  const commandMatches = SEARCH_COMMANDS.filter((command) => !normalized || (command.title + " " + command.description).toLowerCase().includes(normalized));
  const quickCommands = normalized ? commandMatches : SEARCH_COMMANDS.slice(0, 3);
  const navigationItems = normalized ? navMatches : NAV_ITEMS.slice(0, 3);
  const recent = normalized ? transactions : transactions.filter((tx) => tx.status === "pending").slice(0, 3);

  let html = "";

  if (quickCommands.length) {
    html += `<div class="search-group-label">Quick actions</div>`;
    html += quickCommands.map((command) => `
      <button class="search-result" type="button" data-action="search-command" data-command="${command.id}">
        ${icon(command.iconName)}
        <span class="search-result-copy"><strong>${esc(command.title)}</strong><span>${esc(command.description)}</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (navigationItems.length) {
    html += `<div class="search-group-label">Go to</div>`;
    html += navigationItems.map((item) => `
      <button class="search-result" type="button" data-action="search-route" data-route="${item.id}">
        ${icon(item.icon)}
        <span class="search-result-copy"><strong>${esc(item.label)}</strong><span>${esc(item.sub)}</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (recent.length) {
    html += `<div class="search-group-label">${normalized ? "Transactions" : "Waiting for you"}</div>`;
    html += recent.map((tx) => `
      <button class="search-result" type="button" data-action="search-tx" data-id="${esc(tx.id)}">
        ${icon("receipt")}
        <span class="search-result-copy"><strong>${esc(tx.merchant)} · ${esc(formatCurrency(tx.amount, 2))}</strong><span>${esc(tx.requester)} · ${esc(tx.category)} · ${esc(tx.status)}</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (customerMatches.length) {
    html += `<div class="search-group-label">Customers</div>`;
    html += customerMatches.map((customer) => `
      <button class="search-result" type="button" data-action="search-customer" data-id="${esc(customer.id)}">
        ${icon("users")}
        <span class="search-result-copy"><strong>${esc(customer.name)}</strong><span>${esc(customer.email)} · ${formatNumber(customerOrderCount(customer.id))} orders · ${esc(formatCurrency(customerSpend(customer.id), 0))}</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (productMatches.length) {
    html += `<div class="search-group-label">Products</div>`;
    html += productMatches.map((product) => `
      <button class="search-result" type="button" data-action="search-product" data-id="${esc(product.id)}">
        ${icon("package")}
        <span class="search-result-copy"><strong>${esc(product.name)}</strong><span>${esc(product.vendor)} · ${esc(formatCurrency(product.price, 0))} · ${formatNumber(productMargin(product))}% margin</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (vendorMatches.length) {
    html += `<div class="search-group-label">Storefronts</div>`;
    html += vendorMatches.map((vendor) => `
      <button class="search-result" type="button" data-action="search-vendor" data-id="${esc(vendor.id)}">
        ${icon("storefront")}
        <span class="search-result-copy"><strong>${esc(vendor.name)}</strong><span>${esc(vendor.owner)} · ${esc(vendor.category)} · ${esc(vendorStatusInfo(vendor.status).label)}</span></span>
        ${icon("arrowRight", "arrow")}
      </button>
    `).join("");
  }

  if (!html) {
    html = `<div class="search-empty">No matches for “${esc(query)}”. Try a customer, product, vendor, transaction or page.</div>`;
  }

  return html;
}

function searchModal() {
  return `
    <div class="modal-layer">
      <div class="modal-backdrop" data-action="close-modal"></div>
      <div class="modal search-modal" role="dialog" aria-modal="true" aria-label="Search workspace" tabindex="-1">
        <div class="search-modal-head">
          ${icon("search")}
          <input type="text" id="command-search" value="${esc(uiState.searchQuery)}" placeholder="Search customers, products, vendors, payments or pages…" autocomplete="off" spellcheck="false" aria-label="Search workspace" />
          <span class="kbd">ESC</span>
        </div>
        <div class="search-results" id="search-results">${searchResultsMarkup(uiState.searchQuery)}</div>
      </div>
    </div>
  `;
}

/* ---------- notifications ---------- */

function notificationItems() {
  const items = [];
  const latest = pendingTransactions().find((tx) => tx.requester !== currentUserName()) || pendingTransactions()[0];
  if (latest) {
    items.push({
      iconName: "wallet",
      warm: true,
      title: latest.requester + " requested " + formatCurrency(latest.amount, 2),
      description: latest.merchant + " · " + latest.category,
      time: formatRelativeTime(latest.createdAt),
      action: "notif-tx",
      id: latest.id
    });
  } else {
    items.push({
      iconName: "checkCircle",
      title: "Your approval queue is clear",
      description: "Every request has a decision. Keep the momentum going.",
      time: "Now",
      action: "notif-route",
      route: "transactions"
    });
  }

  const away = appState.team.find((member) => member.status === "out");
  if (away) {
    items.push({
      iconName: "userCheck",
      title: away.name + " hasn't checked in yet",
      description: "Today's team is " + checkedInTeam().length + " of " + appState.team.length + " checked in.",
      time: "Today",
      action: "notif-route",
      route: "team"
    });
  }

  const openingVendor = appState.vendors.find((vendor) => vendor.status === "review" || vendor.status === "onboarding");
  if (openingVendor) {
    items.push({
      iconName: "storefront",
      title: openingVendor.name + " is getting ready to open",
      description: openingVendor.products + " products prepared · " + vendorStatusInfo(openingVendor.status).label.toLowerCase(),
      time: "Today",
      action: "notif-vendor",
      id: openingVendor.id
    });
  }

  const spent = monthlySpent();
  const budget = appState.money.monthlyBudget;
  const percent = budget > 0 ? Math.round((spent / budget) * 100) : 0;
  items.push({
    iconName: percent > 90 ? "alert" : "shield",
    title: percent > 90 ? "Spending is nearing the monthly limit" : "Spending is on track this month",
    description: percent + "% of " + formatCurrency(budget, 0) + " used · " + formatCurrency(Math.max(0, budget - spent), 0) + " left.",
    time: "Today",
    action: "notif-route",
    route: "spending"
  });

  return items.slice(0, 4);
}

function vendorOnboardingModal({ firstLogin = false } = {}) {
  if (firstLogin) {
    // First-time onboarding flow for the logging-in vendor
    return modalShell({
      kicker: "Welcome to JOVAN",
      title: "Complete your store setup",
      description: "Before you access the dashboard, please set up your storefront details and connect your Paystack account.",
      body: `
        <form class="modal-form" id="onboarding-form" novalidate>
          <div class="form-grid">
            <div class="field"><label for="onboard-name">Store name</label><input class="text-input" id="onboard-name" name="name" type="text" maxlength="80" placeholder="e.g. Aster & Co." required /></div>
          </div>
          <div class="form-grid">
            <div class="field"><label for="onboard-category">Category</label><select class="select" id="onboard-category" name="category">${VENDOR_CATEGORIES.map((category) => `<option value="${esc(category)}">${esc(category)}</option>`).join("")}</select></div>
          </div>
          <div class="form-grid">
            <div class="field"><label for="onboard-paystack">Paystack business name</label><input class="text-input" id="onboard-paystack" name="paystackName" type="text" maxlength="80" placeholder="e.g. Aster & Co." required /></div>
          </div>
          <div class="helper-callout">${icon("shield")}<span>Your Paystack public key will be: <code class="mono">pk_test_jovan_••••6f2a</code>. All amounts are in Naira (₦).</span></div>
          <div class="modal-actions">
            <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
            <button class="btn btn-primary" type="submit">Continue to Dashboard</button>
          </div>
        </form>
      `,
      wide: true
    });
  }

  // Resume onboarding for existing vendor in onboarding state
  const vendorsOnboarding = appState.vendors.filter((vendor) => vendor.status === "onboarding");
  if (vendorsOnboarding.length === 0) return modalShell({ kicker: "Products", title: "No onboarding in progress", body: `<p class="muted-copy">There are no vendors currently completing onboarding.</p>` });
  const vendor = vendorsOnboarding[0];
  return modalShell({
    kicker: "Onboarding · " + vendor.name,
    title: "Complete " + vendor.name + "'s store setup",
    description: "The vendor must finish setting up their storefront and Paystack integration before accessing the dashboard.",
    body: `
      <div class="detail-grid">
        <div class="detail-item"><span>Storefront</span><strong>${esc(vendor.name)}</strong></div>
        <div class="detail-item"><span>Owner</span><strong>${esc(vendor.owner)}</strong></div>
        <div class="detail-item"><span>Category</span><strong>${esc(vendor.category)}</strong></div>
        <div class="detail-item"><span>Products in catalog</span><strong>${formatNumber(vendor.products)}</strong></div>
      </div>
      <div class="helper-callout">${icon("info")}<span>Vendor is currently in ${vendorStatusInfo(vendor.status).label} state. Click "Continue" to mark onboarding as complete and access the dashboard.</span></div>
      <div class="modal-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
        <button class="btn btn-primary" type="button" data-action="complete-onboarding">Complete Onboarding</button>
      </div>
    `
  });
}

function notificationsMarkup() {
  const items = notificationItems();
  return `
    <div class="notif-backdrop" data-action="close-notifications" aria-hidden="true"></div>
    <aside class="notif-popover" role="dialog" aria-label="Notifications">
      <div class="notif-head">
        <strong>Notifications</strong>
        <span>${items.length} new updates</span>
      </div>
      <div class="notif-list">
        ${items.map((item) => `
          <button class="notif-item" type="button" data-action="${item.action}"${item.id ? ` data-id="${esc(item.id)}"` : ""}${item.route ? ` data-route-target="${esc(item.route)}"` : ""}>
            <span class="notif-icon${item.warm ? " warm" : ""}">${icon(item.iconName)}</span>
            <span class="notif-copy"><strong>${esc(item.title)}</strong><span>${esc(item.description)}</span></span>
            <span class="notif-time">${esc(item.time)}</span>
          </button>
        `).join("")}
      </div>
    </aside>
  `;
}
