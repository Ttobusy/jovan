/* =========================================================
   JOVAN — Paystack commerce, products, marketing, AI Studio
   and payout-aware account pages
   ========================================================= */

/* ---------- shared commerce pieces ---------- */

function commerceTabsMarkup(active) {
  const tabs = [
    { id: "payments", label: "Payments", count: appState.payments.length },
    { id: "customers", label: "Customers", count: appState.customers.length },
    { id: "orders", label: "Orders & enquiries", count: appState.orders.length },
    { id: "deliveries", label: "Deliveries", count: appState.orders.filter((order) => order.status !== "delivered" && order.status !== "cancelled").length },
    { id: "transfers", label: "Payouts", count: pendingTransfers().length + readyTransfers().length }
  ];
  return `
    <div class="commerce-tabs" role="tablist" aria-label="Commerce sections">
      ${tabs.map((tab) => `
        <button type="button" role="tab" aria-selected="${active === tab.id}" class="${active === tab.id ? "active" : ""}" data-action="set-commerce-tab" data-tab="${tab.id}">
          ${esc(tab.label)}
          <span>${formatNumber(tab.count)}</span>
        </button>
      `).join("")}
    </div>
  `;
}

function paystackStripMarkup() {
  const integration = appState.paystack;
  return `
    <section class="paystack-strip">
      <span class="paystack-logo" aria-hidden="true">P</span>
      <div class="paystack-copy">
        <div class="paystack-title-row">
          <strong>Paystack is linked</strong>
          <span class="status approved">${integration.connected === false ? "Not linked" : "Monitoring only"}</span>
          <span class="paystack-currency">${esc(integration.mode || "Live")} · NGN · Nigeria</span>
        </div>
        <p>Customer payments settle in your Paystack account, never in JOVAN. A Paystack account is required. Last sync <span class="nowrap">${esc(formatRelativeTime(integration.lastSyncAt))}</span> · ${esc(integration.lastEvent || "charge.success")}</p>
      </div>
      <button class="btn btn-secondary btn-sm" type="button" data-action="open-paystack">${icon("settings")} Integration</button>
      <button class="btn btn-soft btn-sm" type="button" data-action="sync-paystack">${icon("refresh")} Sync now</button>
    </section>
  `;
}

function paymentTableRowsMarkup(payments) {
  if (!payments.length) {
    return `<tr><td colspan="8">${emptyStateMarkup("No payments here", "Try another status or record a test Paystack payment.", "creditCard")}</td></tr>`;
  }
  return payments.map((payment) => {
    const info = paymentStatusInfo(payment.status);
    return `
      <tr class="clickable" data-action="view-payment" data-id="${esc(payment.id)}">
        <td>
          <div class="payment-ref">
            <span class="paystack-mini">P</span>
            <div><strong>${esc(payment.reference)}</strong><span>${esc(payment.channel)}</span></div>
          </div>
        </td>
        <td>
          <div class="commerce-person">
            ${avatarMarkup(payment.customer, "sm")}
            <div><strong>${esc(payment.customer)}</strong><span>${esc(payment.email)}</span></div>
          </div>
        </td>
        <td><span class="storefront-pill">${esc(payment.storefront)}</span></td>
        <td class="hide-mobile cell-muted">${esc(formatDateTime(payment.paidAt))}</td>
        <td class="num amount">${esc(formatCurrency(payment.amount, 2))}</td>
        <td class="num hide-mobile cell-muted">${esc(formatCurrency(payment.fee, 2))}</td>
        <td><span class="status ${info.className}">${esc(info.label)}</span></td>
        <td class="hide-mobile">
          <div class="row-actions"><button class="row-action" type="button" data-action="view-payment" data-id="${esc(payment.id)}" aria-label="View payment">${icon("arrowRight")}</button></div>
        </td>
      </tr>
    `;
  }).join("");
}

function paymentsTabMarkup() {
  const payments = paymentsByStatus(uiState.paymentFilter);
  const filters = [
    { id: "all", label: "All" },
    { id: "success", label: "Paid" },
    { id: "pending", label: "Pending" },
    { id: "failed", label: "Failed" },
    { id: "abandoned", label: "Abandoned" }
  ];
  return `
    <div class="commerce-summary-strip">
      <span><strong>${formatNumber(successfulPayments().length)}</strong> settled payments</span>
      <span><strong>${esc(formatCurrency(paymentFeeTotal(), 0))}</strong> Paystack fees</span>
      <span><strong>${formatNumber(appState.payments.filter((payment) => payment.status === "pending").length)}</strong> awaiting confirmation</span>
      <span class="all-naira">${icon("info")} Every amount is tracked in Naira</span>
    </div>
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Paystack payments</h2><span class="count-chip">${payments.length}</span></div>
          <p class="panel-sub">Every charge, date, time and fee — reconciled in one ledger</p>
        </div>
        <div class="segmented" role="group" aria-label="Payment status">
          ${filters.map((filter) => `<button type="button" class="${uiState.paymentFilter === filter.id ? "active" : ""}" data-action="set-payment-filter" data-filter="${filter.id}" aria-pressed="${uiState.paymentFilter === filter.id}">${filter.label}</button>`).join("")}
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table full-table" aria-label="Paystack payments">
          <thead>
            <tr>
              <th scope="col">Payment</th>
              <th scope="col">Customer</th>
              <th scope="col">Storefront</th>
              <th scope="col" class="hide-mobile">Date &amp; time</th>
              <th scope="col" class="num">Amount</th>
              <th scope="col" class="num hide-mobile">Fee</th>
              <th scope="col">Status</th>
              <th scope="col" class="hide-mobile"><span class="sr-only">Open</span></th>
            </tr>
          </thead>
          <tbody>${paymentTableRowsMarkup(payments)}</tbody>
        </table>
      </div>
      <div class="table-note">
        ${icon("shield")}
        <span>Paystack fee is modelled at 1.5% + ₦100, capped at ₦2,000. Net settlement updates the seller payout balance.</span>
      </div>
    </section>
  `;
}

function customerCardMarkup(customer) {
  const purchases = customerPurchases(customer.id);
  const products = purchases.flatMap((payment) => payment.items || []).map((item) => item.name);
  const uniqueProducts = [...new Set(products)].slice(0, 3);
  const last = customerLastActivity(customer.id);
  return `
    <button class="customer-card" type="button" data-action="view-customer" data-id="${esc(customer.id)}">
      <div class="customer-card-top">
        ${avatarMarkup(customer.name, "lg")}
        <div class="customer-card-id">
          <strong>${esc(customer.name)}</strong>
          <span>${esc(customer.email)}</span>
          <span class="customer-location">${icon("mapPin")} ${esc(customer.city)}${customer.verified ? " · Verified" : ""}</span>
        </div>
        ${customer.verified ? `<span class="verify-dot" title="Verified customer">${icon("check")}</span>` : ""}
      </div>
      <div class="customer-stats">
        <div><span>Lifetime spend</span><strong>${esc(formatCurrency(customerSpend(customer.id), 0))}</strong></div>
        <div><span>Orders</span><strong>${formatNumber(customerOrderCount(customer.id))}</strong></div>
      </div>
      <div class="customer-products">
        ${uniqueProducts.length ? uniqueProducts.map((name) => `<span>${esc(name)}</span>`).join("") : `<span class="muted-chip">No purchases yet</span>`}
      </div>
      <div class="customer-foot">
        <span>${icon("clock")} ${last ? esc(formatRelativeTime(last)) : "No orders yet"}</span>
        <span>${formatNumber((customer.wishlist || []).length)} wishlist ${plural((customer.wishlist || []).length, "item")}</span>
      </div>
    </button>
  `;
}

function customersGridMarkup(customers) {
  if (!customers.length) return emptyStateMarkup("No customers found", "Try a different name, email or city.", "users");
  return customers.map(customerCardMarkup).join("");
}

function customersTabMarkup() {
  const customers = filteredCustomers();
  return `
    <div class="commerce-summary-strip">
      <span><strong>${formatNumber(appState.customers.length)}</strong> total customers</span>
      <span><strong>${formatNumber(repeatCustomers().length)}</strong> repeat buyers</span>
      <span><strong>${esc(formatCurrency(customers.reduce((sum, customer) => sum + customerSpend(customer.id), 0), 0))}</strong> lifetime purchases</span>
      <button class="strip-link" type="button" data-action="open-broadcast">${icon("megaphone")} Broadcast to customers</button>
    </div>
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Customer directory</h2><span class="count-chip" id="customer-result-count">${customers.length}</span></div>
          <p class="panel-sub">The people buying from JOVAN storefronts and what they purchased</p>
        </div>
        <div class="input-search commerce-search">
          ${icon("search")}
          <input type="search" id="customer-search" value="${esc(uiState.customerSearch)}" placeholder="Search name, email or city…" aria-label="Search customers" />
        </div>
      </div>
      <div class="customer-grid" id="customer-grid">${customersGridMarkup(customers)}</div>
    </section>
  `;
}

function updateCustomerResults() {
  const grid = document.getElementById("customer-grid");
  const count = document.getElementById("customer-result-count");
  if (grid) grid.innerHTML = customersGridMarkup(filteredCustomers());
  if (count) count.textContent = String(filteredCustomers().length);
}

function orderRowsMarkup(orders) {
  if (!orders.length) return `<tr><td colspan="7">${emptyStateMarkup("No orders here", "Try another order status.", "package")}</td></tr>`;
  return orders.map((order) => {
    const info = orderStatusInfo(order.status);
    return `
      <tr class="clickable" data-action="view-order" data-id="${esc(order.id)}">
        <td><div class="order-id"><strong>${esc(order.id)}</strong><span>${esc(order.paymentId || "No payment")}</span></div></td>
        <td>${esc(order.customer)}</td>
        <td class="hide-mobile">${esc(order.vendor)}</td>
        <td class="hide-mobile cell-muted">${esc(order.items)}</td>
        <td class="num amount">${esc(formatCurrency(order.amount, 0))}</td>
        <td class="hide-mobile cell-muted">${esc(formatDateTime(order.placedAt))}</td>
        <td><span class="status ${info.className}">${esc(info.label)}</span></td>
      </tr>
    `;
  }).join("");
}

function ordersTabMarkup() {
  const orders = filteredOrders();
  const filters = [
    { id: "all", label: "All" },
    { id: "processing", label: "Processing" },
    { id: "packed", label: "Packed" },
    { id: "shipped", label: "In transit" },
    { id: "delivered", label: "Delivered" }
  ];
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Orders</h2><span class="count-chip">${orders.length}</span></div>
          <p class="panel-sub">Purchases paid through JOVAN, from confirmation to delivery</p>
        </div>
        <div class="segmented" role="group" aria-label="Order status">
          ${filters.map((filter) => `<button type="button" class="${uiState.orderFilter === filter.id ? "active" : ""}" data-action="set-order-filter" data-filter="${filter.id}" aria-pressed="${uiState.orderFilter === filter.id}">${filter.label}</button>`).join("")}
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table full-table" aria-label="Orders">
          <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col" class="hide-mobile">Storefront</th><th scope="col" class="hide-mobile">Items</th><th scope="col" class="num">Amount</th><th scope="col" class="hide-mobile">Placed</th><th scope="col">Status</th></tr></thead>
          <tbody>${orderRowsMarkup(orders)}</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Order enquiries</h2><span class="count-chip warn">${openEnquiries().length} open</span></div>
          <p class="panel-sub">Questions from customers before and after checkout</p>
        </div>
        <button class="link-action" type="button" data-action="open-broadcast">Send an update ${icon("arrowRight")}</button>
      </div>
      <div class="enquiry-list">
        ${appState.enquiries.length ? [...appState.enquiries].sort(byNewest("createdAt")).map((enquiry) => `
          <div class="enquiry-row">
            <span class="enquiry-mark">${icon("inbox")}</span>
            <div class="enquiry-copy">
              <div class="enquiry-title"><strong>${esc(enquiry.subject)}</strong><span class="status ${enquiry.status === "open" ? "pending" : "approved"}">${esc(titleCase(enquiry.status))}</span></div>
              <p>${esc(enquiry.message)}</p>
              <span>${esc(enquiry.customer)} → ${esc(enquiry.vendor)} · ${esc(formatRelativeTime(enquiry.createdAt))}</span>
            </div>
            <button class="btn btn-soft btn-sm" type="button" data-action="resolve-enquiry" data-id="${esc(enquiry.id)}"${enquiry.status !== "open" ? " disabled" : ""}>${enquiry.status === "open" ? "Mark answered" : "Answered"}</button>
          </div>
        `).join("") : emptyStateMarkup("No enquiries", "Customer questions will land here.", "inbox")}
      </div>
    </section>
  `;
}

const DELIVERY_COLUMNS = [
  { id: "processing", label: "Processing", hint: "Preparing your order" },
  { id: "packed", label: "Packed", hint: "Ready for pickup" },
  { id: "shipped", label: "In transit", hint: "On the way" },
  { id: "delivered", label: "Delivered", hint: "Complete" }
];

function deliveryActionLabel(status) {
  if (status === "processing") return "Mark packed";
  if (status === "packed") return "Hand to courier";
  if (status === "shipped") return "Mark delivered";
  return "Delivered";
}

function deliveriesTabMarkup() {
  const orders = sortedOrders().filter((order) => order.status !== "cancelled");
  return `
    <div class="delivery-banner">
      <div>
        <div class="delivery-banner-kicker">Fulfilment board</div>
        <h2>Every parcel, <span>accounted for.</span></h2>
        <p>Move an order through processing, packing and delivery. Customers see the update on their order page.</p>
      </div>
      <div class="delivery-banner-stats">
        <div><strong>${orders.filter((order) => order.status === "shipped").length}</strong><span>in transit</span></div>
        <div><strong>${orders.filter((order) => order.status === "delivered").length}</strong><span>delivered</span></div>
        <div><strong>${orders.filter((order) => order.status === "processing" || order.status === "packed").length}</strong><span>to dispatch</span></div>
      </div>
    </div>

    <div class="delivery-board">
      ${DELIVERY_COLUMNS.map((column) => {
        const columnOrders = orders.filter((order) => order.status === column.id);
        return `
          <section class="delivery-column">
            <div class="delivery-column-head">
              <div><strong>${esc(column.label)}</strong><span>${esc(column.hint)}</span></div>
              <span class="count-chip">${columnOrders.length}</span>
            </div>
            <div class="delivery-cards">
              ${columnOrders.length ? columnOrders.map((order) => `
                <article class="delivery-card">
                  <div class="delivery-card-top">
                    <strong>${esc(order.id)}</strong>
                    <span>${esc(formatCurrency(order.amount, 0))}</span>
                  </div>
                  <p>${esc(order.customer)}</p>
                  <span class="delivery-vendor">${esc(order.vendor)}</span>
                  <div class="delivery-meta"><span>${icon("mapPin")} ${esc(order.city)}</span><span>${icon("clock")} ${esc(order.eta)}</span></div>
                  <div class="delivery-card-foot">
                    <button class="link-action" type="button" data-action="view-order" data-id="${esc(order.id)}">Details ${icon("arrowRight")}</button>
                    ${column.id !== "delivered" ? `<button class="btn btn-soft btn-xs" type="button" data-action="advance-delivery" data-id="${esc(order.id)}">${deliveryActionLabel(order.status)}</button>` : `<span class="delivered-mark">${icon("check")} Delivered</span>`}
                  </div>
                </article>
              `).join("") : `<div class="delivery-empty">No orders in this stage</div>`}
            </div>
          </section>
        `;
      }).join("")}
    </div>
  `;
}

function transferRowMarkup(transfer) {
  const info = transferStatusInfo(transfer.status);
  return `
    <button class="transfer-row" type="button" data-action="view-transfer" data-id="${esc(transfer.id)}">
      <span class="transfer-mark">${esc(initials(transfer.vendor))}</span>
      <span class="transfer-copy">
        <strong>${esc(transfer.vendor)}</strong>
        <span>${esc(transfer.id)} · requested ${esc(formatRelativeTime(transfer.requestedAt))}</span>
        <span class="bank-mini">${icon("lock")} ${esc(transfer.bankName)} · ${maskAccount(transfer.accountNumber)}</span>
      </span>
      <span class="transfer-amount">${esc(formatCurrency(transfer.amount, 0))}<span class="status ${info.className}">${esc(info.label)}</span></span>
      <span class="transfer-open">${icon("arrowRight")}</span>
    </button>
  `;
}

function transfersTabMarkup() {
  const pending = appState.transfers.filter((transfer) => transfer.status === "pending" || transfer.status === "review");
  const ready = readyTransfers();
  const paid = appState.transfers.filter((transfer) => transfer.status === "paid");
  const account = appState.payoutAccount;
  return `
    <div class="payout-grid">
      <section class="payout-account-card">
        <div class="payout-account-head">
          <span class="payout-account-icon">${icon("building")}</span>
          <div><strong>Payout account</strong><span>${esc(currentCompany())} settlement profile</span></div>
          <span class="status approved">${account.verified ? "Verified" : "Review"}</span>
        </div>
        <div class="payout-account-body">
          <div><span>Bank</span><strong>${esc(account.bankName)}</strong></div>
          <div><span>Account</span><strong>${esc(maskAccount(account.accountNumber))}</strong></div>
          <div><span>Settlement</span><strong>${esc(account.settlement)}</strong></div>
        </div>
        <div class="payout-lock-note">${icon("lock")} Full bank details stay hidden until a payout is ready. Finance unlocks them inside the payment review.</div>
        <button class="btn btn-secondary btn-sm" type="button" data-action="open-payout-account">${icon("shield")} View payout policy</button>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title-row"><h2 class="panel-title">Transfer queue</h2><span class="count-chip">${pending.length + ready.length}</span></div>
            <p class="panel-sub">Review, approve and pay seller balances in Naira</p>
          </div>
          <span class="count-chip">${esc(formatCurrency(transferAmountByStatus("pending") + transferAmountByStatus("review") + transferAmountByStatus("ready"), 0))}</span>
        </div>
        <div class="transfer-list">
          ${pending.length + ready.length ? [...pending, ...ready].map(transferRowMarkup).join("") : emptyStateMarkup("No transfers waiting", "Seller payouts will appear here when vendors request them.", "wallet")}
        </div>
        <div class="payout-steps">
          <span>${icon("clock")} Requested</span><i></i><span>${icon("eye")} Reviewed</span><i></i><span>${icon("checkCircle")} Ready</span><i></i><span>${icon("wallet")} Paid</span>
        </div>
      </section>
    </div>

    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Paid this week</h2><span class="count-chip">${paid.length}</span></div>
          <p class="panel-sub">Completed seller transfers with their payment references</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table full-table">
          <thead><tr><th scope="col">Vendor</th><th scope="col">Transfer</th><th scope="col" class="hide-mobile">Bank</th><th scope="col" class="num">Amount</th><th scope="col">Paid</th></tr></thead>
          <tbody>
            ${paid.length ? paid.map((transfer) => `
              <tr class="clickable" data-action="view-transfer" data-id="${esc(transfer.id)}">
                <td>${esc(transfer.vendor)}</td>
                <td class="cell-muted">${esc(transfer.reference)}</td>
                <td class="hide-mobile">${esc(transfer.bankName)} · ${maskAccount(transfer.accountNumber)}</td>
                <td class="num amount">${esc(formatCurrency(transfer.amount, 0))}</td>
                <td>${esc(formatDateTime(transfer.paidAt))}</td>
              </tr>
            `).join("") : `<tr><td colspan="5">${emptyStateMarkup("No transfers paid yet", "Paid seller transfers will be listed here.", "wallet")}</td></tr>`}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function commercePage() {
  const tab = uiState.commerceTab || "payments";
  const body = tab === "customers" ? customersTabMarkup()
    : tab === "orders" ? ordersTabMarkup()
    : tab === "deliveries" ? deliveriesTabMarkup()
    : tab === "transfers" ? transfersTabMarkup()
    : paymentsTabMarkup();

  return `
    <div class="page" id="page-commerce">
      ${pageHeaderMarkup({
        eyebrow: "Paystack commerce · NGN",
        title: "Commerce that <em>settles in Naira.</em>",
        subtitle: "Accept payments, know every customer, fulfil orders and release seller payouts — all from one vendor-only workspace.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="export-payments">${icon("download")} Export payments</button>
          <button class="btn btn-soft" type="button" data-action="sync-paystack">${icon("refresh")} Sync Paystack</button>
          <button class="btn btn-primary" type="button" data-action="open-sale">${icon("plus")} Record sale</button>
        `
      })}

      <div class="page-metrics">
        ${metricCardMarkup({ label: "Collected via Paystack", value: esc(formatCurrency(paymentVolume(), 0)), foot: `<span class="up">${successfulPayments().length} settled payments</span> <span>· all in NGN</span>`, iconName: "creditCard" })}
        ${metricCardMarkup({ label: "Net after fees", value: esc(formatCurrency(paymentNetVolume(), 0)), foot: `<span>${esc(formatCurrency(paymentFeeTotal(), 0))} in Paystack fees</span>`, iconName: "wallet" })}
        ${metricCardMarkup({ label: "Pending transfers", value: esc(formatCurrency(transferAmountByStatus("pending") + transferAmountByStatus("review") + transferAmountByStatus("ready"), 0)), foot: `<span class="up">${pendingTransfers().length} in review</span> <span>· ${readyTransfers().length} ready to pay</span>`, iconName: "clock" })}
        ${metricCardMarkup({ label: "Customers", value: formatNumber(appState.customers.length), foot: `<span class="up">${repeatCustomers().length} repeat buyers</span> <span>· ${openEnquiries().length} open enquiries</span>`, iconName: "users" })}
      </div>

      <div class="dashboard-banner">
        <div class="banner-icon">${icon("dashboard")}</div>
        <div class="banner-content">
          <strong>JOVAN Vendor Dashboard</strong>
          <p>Tracks Paystack transactions in Naira · Monitors product profitability after fees · Manages vendor payouts · Shows customer orders & enquiries · Flags thin-margin products for review. Your money stays in Paystack; JOVAN reconciles the data.</p>
        </div>
      </div>

      ${paystackStripMarkup()}
      ${commerceTabsMarkup(tab)}
      <div class="commerce-tab-body">${body}</div>
    </div>
  `;
}

/* ---------- products & profitability ---------- */

function productRowsMarkup(products) {
  if (!products.length) return `<tr><td colspan="8">${emptyStateMarkup("No products here", "Try another profitability filter.", "package")}</td></tr>`;
  return products.map((product) => {
    const health = productHealthInfo(product);
    const margin = productMargin(product);
    return `
      <tr class="clickable" data-action="view-product" data-id="${esc(product.id)}">
        <td>
          <div class="product-name-cell">
            <span class="product-thumb">${esc(initials(product.name))}</span>
            <div><strong>${esc(product.name)}</strong><span>${esc(product.vendor)}</span></div>
          </div>
        </td>
        <td class="num">${esc(formatCurrency(product.price, 0))}</td>
        <td class="num hide-mobile cell-muted">${esc(formatCurrency(product.cost, 0))}</td>
        <td class="num hide-mobile amount">${esc(formatCurrency(productProfit(product), 0))}</td>
        <td class="num"><strong class="${margin < 15 ? "margin-risk" : "margin-good"}">${formatNumber(margin, 1)}%</strong></td>
        <td class="num hide-mobile">${formatNumber(product.sold30d)}</td>
        <td class="hide-mobile"><span class="stock-pill${product.stock <= 10 ? " low" : ""}">${formatNumber(product.stock)} left</span></td>
        <td><span class="status ${health.className}">${esc(health.label)}</span></td>
      </tr>
    `;
  }).join("");
}

function checkHistoryMarkup() {
  const checks = [...appState.productChecks].sort(byNewest("checkedAt")).slice(0, 4);
  return checks.map((check) => `
    <div class="check-row">
      <span class="check-dot${check.alerts ? " warn" : ""}">${icon(check.alerts ? "alert" : "check")}</span>
      <div class="check-copy">
        <strong>${esc(check.checkedBy)}</strong>
        <span>${esc(formatDateTime(check.checkedAt))} · ${check.products} products</span>
        <p>${esc(check.note)}</p>
      </div>
      <span class="check-alert-count">${check.alerts ? check.alerts + " flags" : "Clear"}</span>
    </div>
  `).join("");
}

function productsPage() {
  const products = filteredCatalog();
  const risk = sortedCatalog().filter((product) => productMargin(product) < 15).slice(0, 4);
  const filters = [
    { id: "all", label: "All products" },
    { id: "healthy", label: "Healthy" },
    { id: "watch", label: "Watch" },
    { id: "risk", label: "At risk" }
  ];
  return `
    <div class="page" id="page-products">
      ${pageHeaderMarkup({
        eyebrow: "Catalog & profitability",
        title: "Know what <em>actually pays.</em>",
        subtitle: "Steady product-level checks show the true margin after cost and Paystack fees, so the catalog keeps making money.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="export-products">${icon("download")} Export products</button>
          <button class="btn btn-soft" type="button" data-action="run-product-check">${icon("refresh")} Run check</button>
          <button class="btn btn-primary" type="button" data-action="open-product">${icon("plus")} Add product</button>
        `
      })}

      <div class="page-metrics">
        ${metricCardMarkup({ label: "Catalog revenue · 30d", value: esc(formatCurrency(catalogRevenue(), 0)), foot: `<span>${formatNumber(catalogUnits())} units sold</span> <span>across ${appState.catalog.length} products</span>`, iconName: "chart" })}
        ${metricCardMarkup({ label: "Net product profit", value: esc(formatCurrency(catalogProfit(), 0)), foot: `<span class="up">After cost &amp; fees</span> <span>this month</span>`, iconName: "wallet" })}
        ${metricCardMarkup({ label: "Margin alerts", value: formatNumber(catalogRiskCount()), foot: `<span class="${catalogRiskCount() ? "warn-text" : "up"}">${catalogRiskCount() ? "Below the 15% floor" : "All products healthy"}</span>`, iconName: "alert" })}
        ${metricCardMarkup({ label: "Latest check", value: latestProductCheck() ? esc(formatRelativeTime(latestProductCheck().checkedAt)) : "—", foot: `<span>${latestProductCheck() ? latestProductCheck().products : 0} products scanned</span> <span>· ${latestProductCheck() ? latestProductCheck().alerts : 0} flags</span>`, iconName: "shield" })}
      </div>

      <section class="check-banner">
        <span class="check-banner-icon">${icon("shield")}</span>
        <div>
          <strong>Steady profitability checks are on</strong>
          <p>JOVAN recalculates net margin after unit cost and Paystack fees before flagging products that need a price or cost change.</p>
        </div>
        <span class="check-banner-meta">${latestProductCheck() ? "Last run " + esc(formatRelativeTime(latestProductCheck().checkedAt)) : "Not run yet"}</span>
        <button class="btn btn-primary btn-sm" type="button" data-action="run-product-check">${icon("refresh")} Run check</button>
      </section>

      <div class="product-layout">
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Product profitability</h2><span class="count-chip">${products.length}</span></div>
              <p class="panel-sub">Unlimited products · open a row to remove it</p>
            </div>
            <div class="segmented" role="group" aria-label="Product health filter">
              ${filters.map((filter) => `<button type="button" class="${uiState.productFilter === filter.id ? "active" : ""}" data-action="set-product-filter" data-filter="${filter.id}" aria-pressed="${uiState.productFilter === filter.id}">${filter.label}</button>`).join("")}
            </div>
          </div>
          <div class="table-wrap">
            <table class="data-table full-table" aria-label="Product profitability">
              <thead><tr><th scope="col">Product</th><th scope="col" class="num">Price</th><th scope="col" class="num hide-mobile">Cost</th><th scope="col" class="num hide-mobile">Net profit</th><th scope="col" class="num">Margin</th><th scope="col" class="num hide-mobile">Sold · 30d</th><th scope="col" class="hide-mobile">Stock</th><th scope="col">Health</th></tr></thead>
              <tbody>${productRowsMarkup(products)}</tbody>
            </table>
          </div>
        </section>

        <div class="side-stack">
          <section class="panel">
            <div class="panel-head">
              <div><div class="panel-title-row"><h2 class="panel-title">Check history</h2></div><p class="panel-sub">Every steady check, logged</p></div>
              <span class="count-chip">${appState.productChecks.length}</span>
            </div>
            <div class="check-list">${checkHistoryMarkup()}</div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div><div class="panel-title-row"><h2 class="panel-title">Margin watch</h2><span class="count-chip warn">${risk.length}</span></div><p class="panel-sub">Products below the 15% floor</p></div>
            </div>
            ${risk.length ? `<div class="risk-list">${risk.map((product) => `
              <button class="risk-row" type="button" data-action="view-product" data-id="${esc(product.id)}">
                <span class="risk-thumb">${esc(initials(product.name))}</span>
                <span class="risk-copy"><strong>${esc(product.name)}</strong><span>${esc(product.vendor)} · ${esc(formatCurrency(product.cost, 0))} cost</span></span>
                <span class="risk-margin">${formatNumber(productMargin(product), 1)}%</span>
              </button>
            `).join("")}</div>` : emptyStateMarkup("Margins are clear", "Every product is above the 15% floor.", "checkCircle")}
          </section>
        </div>
      </div>
    </div>
  `;
}

/* ---------- marketing ---------- */

function marketingTabsMarkup(active) {
  const tabs = [
    { id: "promotions", label: "Promotions", count: appState.promotions.filter((promotion) => promotion.status === "live" || promotion.status === "scheduled").length },
    { id: "broadcasts", label: "Broadcasts", count: appState.broadcasts.length },
    { id: "reviews", label: "Reviews", count: appState.reviews.filter((review) => review.status === "pending").length },
    { id: "audience", label: "Audience & verification", count: vendorFollowersTotal() > 0 ? verifiedVendors().length : 0 }
  ];
  return `
    <div class="commerce-tabs" role="tablist" aria-label="Marketing sections">
      ${tabs.map((tab) => `<button type="button" role="tab" aria-selected="${active === tab.id}" class="${active === tab.id ? "active" : ""}" data-action="set-marketing-tab" data-tab="${tab.id}">${esc(tab.label)}<span>${formatNumber(tab.count)}</span></button>`).join("")}
    </div>
  `;
}

function promotionCardMarkup(promotion) {
  const info = promotionStatusInfo(promotion.status);
  return `
    <article class="promo-card${promotion.public ? " is-public" : ""}">
      <div class="promo-card-top">
        <span class="promo-code">${esc(promotion.code)}</span>
        <span class="status ${info.className}">${esc(info.label)}</span>
      </div>
      <div class="promo-discount">${formatNumber(promotion.discount)}%<span>off</span></div>
      <h3>${esc(promotion.title)}</h3>
      <p>${esc(promotion.vendor)} · ${esc(promotion.scope)}</p>
      <div class="promo-stats">
        <div><span>Redemptions</span><strong>${formatNumber(promotion.redemptions)}</strong></div>
        <div><span>Revenue</span><strong>${esc(formatCompactCurrency(promotion.revenue))}</strong></div>
      </div>
      <div class="promo-foot">
        <span class="website-chip${promotion.public ? " on" : ""}">${icon(promotion.public ? "eye" : "eyeOff")} ${promotion.public ? "On JOVAN website" : "Not public"}</span>
        <button class="link-action" type="button" data-action="toggle-promo" data-id="${esc(promotion.id)}">${promotion.public ? "Unpublish" : "Publish"} ${icon("arrowRight")}</button>
      </div>
    </article>
  `;
}

function promotionsTabMarkup() {
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Promotions</h2><span class="count-chip">${appState.promotions.length}</span></div>
          <p class="panel-sub">Promo codes that can appear on the public JOVAN website</p>
        </div>
        <div class="panel-head-actions">
          <a class="btn btn-soft btn-sm" href="https://jovanon.vercel.app" target="_blank" rel="noopener">${icon("external")} View public website</a>
          <button class="btn btn-primary btn-sm" type="button" data-action="open-promotion">${icon("plus")} New promotion</button>
        </div>
      </div>
      <div class="promo-grid">${appState.promotions.map(promotionCardMarkup).join("")}</div>
    </section>
  `;
}

function broadcastsTabMarkup() {
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Broadcasts</h2><span class="count-chip">${appState.broadcasts.length}</span></div>
          <p class="panel-sub">Updates sent to customers, followers and wishlist savers</p>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-action="open-broadcast">${icon("send")} New broadcast</button>
      </div>
      <div class="broadcast-list">
        ${appState.broadcasts.map((broadcast) => {
          const sent = broadcast.status === "sent";
          return `
            <div class="broadcast-row">
              <span class="broadcast-icon">${icon(sent ? "send" : "clock")}</span>
              <div class="broadcast-copy">
                <div class="broadcast-title-row"><strong>${esc(broadcast.title)}</strong><span class="status ${sent ? "approved" : broadcast.status === "scheduled" ? "review" : "off"}">${esc(titleCase(broadcast.status))}</span></div>
                <p>${esc(broadcast.message)}</p>
                <span>${esc(broadcast.audience)} · ${esc(broadcast.channel)} · ${sent ? esc(formatDateTime(broadcast.sentAt)) : broadcast.scheduledFor ? "Scheduled " + esc(formatDateTime(broadcast.scheduledFor)) : "Draft"}</span>
              </div>
              <div class="broadcast-stats"><strong>${formatNumber(broadcast.recipients)}</strong><span>recipients</span><strong>${formatNumber(broadcast.opens)}</strong><span>opens</span></div>
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function reviewStars(rating) {
  return `<span class="review-stars" aria-label="${rating} out of 5 stars">${Array.from({ length: 5 }, (_, index) => `<i class="${index < rating ? "on" : ""}">★</i>`).join("")}</span>`;
}

function reviewsTabMarkup() {
  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Customer reviews</h2><span class="count-chip warn">${appState.reviews.filter((review) => review.status === "pending").length} to verify</span></div>
          <p class="panel-sub">Verified purchase reviews from the storefronts</p>
        </div>
        <span class="rating-summary">${reviewStars(Math.round(averageRating()))}<strong>${formatNumber(averageRating(), 1)}</strong> average</span>
      </div>
      <div class="review-list">
        ${appState.reviews.map((review) => {
          const info = reviewStatusInfo(review.status);
          return `
            <article class="review-row">
              <div class="review-head">
                ${avatarMarkup(review.customer, "md")}
                <div class="review-id"><strong>${esc(review.customer)}</strong><span>${esc(review.product)} · ${esc(review.vendor)}</span></div>
                ${reviewStars(review.rating)}
                <span class="status ${info.className}">${esc(info.label)}</span>
              </div>
              <p>${esc(review.text)}</p>
              ${review.reply ? `<div class="review-reply">${icon("storefront")} <span>${esc(review.reply)}</span></div>` : ""}
              <div class="review-foot">
                <span>${esc(formatRelativeTime(review.createdAt))}</span>
                <div class="review-actions">
                  ${review.status === "pending" ? `<button class="btn btn-soft btn-xs" type="button" data-action="approve-review" data-id="${esc(review.id)}">${icon("check")} Verify review</button>` : ""}
                  <button class="link-action" type="button" data-action="open-review" data-id="${esc(review.id)}">Reply ${icon("arrowRight")}</button>
                </div>
              </div>
            </article>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function audienceTabMarkup() {
  const vendors = [...appState.vendors].sort((a, b) => Number(b.followers || 0) - Number(a.followers || 0));
  const unverified = appState.vendors.filter((vendor) => !vendor.verified && vendor.status === "live");
  return `
    <div class="audience-grid">
      <section class="panel">
        <div class="panel-head">
          <div><div class="panel-title-row"><h2 class="panel-title">Website following</h2></div><p class="panel-sub">Customers following storefronts on JOVAN</p></div>
          <span class="count-chip">${formatNumber(vendorFollowersTotal())}</span>
        </div>
        <div class="audience-list">
          ${vendors.map((vendor) => `
            <div class="audience-row">
              <span class="audience-mark" style="background:${esc(vendor.accent)}">${esc(initials(vendor.name))}</span>
              <div class="audience-copy"><strong>${esc(vendor.name)}</strong><span>${formatNumber(vendor.followers || 0)} followers · ${formatNumber(vendor.wishlistSaves || 0)} wishlist saves</span></div>
              <span class="growth-pill${Number(vendor.followGrowth) < 0 ? " down" : ""}">${Number(vendor.followGrowth) >= 0 ? "+" : ""}${formatNumber(vendor.followGrowth || 0, 1)}%</span>
            </div>
          `).join("")}
        </div>
        <div class="table-note">${icon("eye")} <span>Customers can follow a storefront from the public website. Followers receive broadcasts and store updates.</span></div>
      </section>

      <div class="side-stack">
        <section class="panel">
          <div class="panel-head">
            <div><div class="panel-title-row"><h2 class="panel-title">Wishlist signals</h2></div><p class="panel-sub">What shoppers are saving</p></div>
            <span class="count-chip">${formatNumber(wishlistTotal())}</span>
          </div>
          <div class="wishlist-stats">
            <div><strong>${formatNumber(wishlistTotal())}</strong><span>wishlist saves</span></div>
            <div><strong>${formatNumber(appState.customers.filter((customer) => (customer.wishlist || []).length).length)}</strong><span>shoppers saving</span></div>
          </div>
          <div class="wishlist-list">
            ${appState.customers.filter((customer) => (customer.wishlist || []).length).slice(0, 5).map((customer) => `
              <button class="wishlist-row" type="button" data-action="view-customer" data-id="${esc(customer.id)}">
                <span>${esc(customer.name)}</span>
                <span>${esc((customer.wishlist || []).slice(0, 2).join(" · "))}</span>
              </button>
            `).join("")}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div><div class="panel-title-row"><h2 class="panel-title">Verification queue</h2><span class="count-chip warn">${unverified.length}</span></div><p class="panel-sub">Live storefronts still to verify</p></div>
          </div>
          ${unverified.length ? `<div class="verify-list">${unverified.map((vendor) => `
            <div class="verify-row">
              <span class="audience-mark" style="background:${esc(vendor.accent)}">${esc(initials(vendor.name))}</span>
              <div class="audience-copy"><strong>${esc(vendor.name)}</strong><span>${esc(vendor.owner)} · ${esc(vendor.category)}</span></div>
              <button class="btn btn-soft btn-xs" type="button" data-action="verify-vendor" data-id="${esc(vendor.id)}">Verify</button>
            </div>
          `).join("")}</div>` : emptyStateMarkup("All live stores verified", "Every live storefront has passed JOVAN verification.", "shield")}
        </section>
      </div>
    </div>
  `;
}

function marketingPage() {
  const tab = uiState.marketingTab || "promotions";
  const body = tab === "broadcasts" ? broadcastsTabMarkup()
    : tab === "reviews" ? reviewsTabMarkup()
    : tab === "audience" ? audienceTabMarkup()
    : promotionsTabMarkup();
  return `
    <div class="page" id="page-marketing">
      ${pageHeaderMarkup({
        eyebrow: "Growth & trust",
        title: "Promote, broadcast, <em>earn trust.</em>",
        subtitle: "Put promotions on the JOVAN website, send broadcasts to followers and keep every review and storefront verified.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="open-broadcast">${icon("send")} Broadcast</button>
          <button class="btn btn-primary" type="button" data-action="open-promotion">${icon("plus")} New promotion</button>
        `
      })}
      <div class="page-metrics">
        ${metricCardMarkup({ label: "Live promotions", value: formatNumber(publicPromotions().length), foot: `<span class="up">Visible on the JOVAN website</span>`, iconName: "megaphone" })}
        ${metricCardMarkup({ label: "Promo revenue", value: esc(formatCurrency(promotionRevenue(), 0)), foot: `<span>${formatNumber(promotionRedemptions())} redemptions</span> <span>all time</span>`, iconName: "chart" })}
        ${metricCardMarkup({ label: "Website followers", value: formatNumber(vendorFollowersTotal()), foot: `<span class="up">${formatNumber(wishlistTotal())} wishlist saves</span> <span>across stores</span>`, iconName: "users" })}
        ${metricCardMarkup({ label: "Average rating", value: formatNumber(averageRating(), 1) + " ★", foot: `<span>${appState.reviews.length} reviews</span> <span>· ${appState.reviews.filter((review) => review.status === "pending").length} to verify</span>`, iconName: "sparkles" })}
      </div>
      ${marketingTabsMarkup(tab)}
      <div class="commerce-tab-body">${body}</div>
    </div>
  `;
}

/* ---------- AI Studio ---------- */

function aiStatusInfo(status) {
  if (status === "approved") return { label: "Approved", className: "approved" };
  if (status === "needs-review") return { label: "Needs review", className: "pending" };
  return { label: "Monitoring", className: "review" };
}

function aiCardMarkup(draft) {
  const info = aiStatusInfo(draft.status);
  return `
    <article class="ai-card">
      <div class="ai-card-preview">
        <span class="ai-glow"></span>
        <span class="ai-brand">${esc(initials(draft.store))}</span>
        <span class="ai-status status ${info.className}">${esc(info.label)}</span>
        <span class="ai-completeness"><i style="width:${Math.min(100, Number(draft.completeness))}%"></i></span>
      </div>
      <div class="ai-card-body">
        <div class="ai-card-title"><h3>${esc(draft.store)}</h3><span>${formatNumber(draft.completeness)}%</span></div>
        <p class="ai-owner">${esc(draft.owner)} · ${esc(draft.category)}</p>
        <p class="ai-prompt">“${esc(draft.prompt)}”</p>
        <div class="ai-meta"><span>${formatNumber(draft.products)} products</span><span>Created ${esc(formatRelativeTime(draft.createdAt))}</span></div>
        <div class="ai-card-foot">
          <button class="link-action" type="button" data-action="view-ai" data-id="${esc(draft.id)}">Review brief ${icon("arrowRight")}</button>
          ${draft.status === "needs-review" ? `<button class="btn btn-primary btn-xs" type="button" data-action="approve-ai" data-id="${esc(draft.id)}">Approve store</button>` : draft.status === "approved" ? `<span class="verified-inline">${icon("checkCircle")} Verified</span>` : `<span class="monitoring-inline">${icon("eye")} Monitoring</span>`}
        </div>
      </div>
    </article>
  `;
}

const AI_STUDIO_URL = "https://jovanon.vercel.app/ai-studio.html";

function aistudioPage() {
  const monitoring = appState.aiDrafts.filter((draft) => draft.status === "monitoring").length;
  const pending = appState.aiDrafts.filter((draft) => draft.status === "needs-review").length;
  const approved = appState.aiDrafts.filter((draft) => draft.status === "approved").length;
  const completeness = appState.aiDrafts.length ? appState.aiDrafts.reduce((sum, draft) => sum + Number(draft.completeness || 0), 0) / appState.aiDrafts.length : 0;
  return `
    <div class="page" id="page-aistudio">
      ${pageHeaderMarkup({
        eyebrow: "JOVAN AI Studio",
        title: "Stores created by AI, <em>watched by you.</em>",
        subtitle: "Customers can shape a storefront in AI Studio. JOVAN receives the draft, checks completeness and approves what goes live.",
        actions: `<a class="btn btn-primary" href="${AI_STUDIO_URL}" target="_blank" rel="noopener">${icon("external")} Open AI Studio</a>`
      })}
      <div class="page-metrics">
        ${metricCardMarkup({ label: "Drafts in monitoring", value: formatNumber(monitoring), foot: `<span>Being shaped by customers</span>`, iconName: "eye" })}
        ${metricCardMarkup({ label: "Waiting on JOVAN", value: formatNumber(pending), foot: `<span class="up">${pending ? "Review before launch" : "Queue is clear"}</span>`, iconName: "clock" })}
        ${metricCardMarkup({ label: "Approved stores", value: formatNumber(approved), foot: `<span>Cleared for the marketplace</span>`, iconName: "checkCircle" })}
        ${metricCardMarkup({ label: "Avg. completeness", value: formatNumber(completeness, 0) + "%", foot: `<span>${appState.aiDrafts.length} AI store drafts</span>`, iconName: "sparkles" })}
      </div>

      <section class="ai-banner">
        <span class="ai-banner-mark">${icon("sparkles")}</span>
        <div class="ai-banner-copy">
          <strong>From a prompt to a storefront</strong>
          <p>Customers describe the business they want in AI Studio. Every draft is linked here automatically, with catalog, verification and payout readiness tracked by JOVAN.</p>
        </div>
        <a class="btn btn-soft btn-sm" href="${AI_STUDIO_URL}" target="_blank" rel="noopener">${icon("external")} Create in AI Studio</a>
      </section>

      <section class="panel">
        <div class="panel-head">
          <div><div class="panel-title-row"><h2 class="panel-title">Monitored AI storefronts</h2><span class="count-chip">${appState.aiDrafts.length}</span></div><p class="panel-sub">Drafts created by customers in the public AI Studio</p></div>
          <span class="count-chip">${pending} need review</span>
        </div>
        <div class="ai-grid">${appState.aiDrafts.map(aiCardMarkup).join("")}</div>
      </section>
    </div>
  `;
}

/* ---------- account ---------- */

function accountPage() {
  const profile = appState.profile;
  const account = appState.payoutAccount;
  const security = appState.security;
  const enabledCount = [security.twoFactor, security.loginAlerts, security.payoutApproval].filter(Boolean).length;
  return `
    <div class="page" id="page-account">
      ${pageHeaderMarkup({
        eyebrow: "Profile, payouts & security",
        title: "Your details, <em>kept private.</em>",
        subtitle: "A vendor-only account view. Customers never see this workspace, and full bank details only appear when a payout is ready to pay.",
        actions: `<button class="btn btn-secondary" type="button" data-action="open-profile">${icon("pencil")} Edit profile</button>`
      })}

      <div class="account-layout">
        <section class="profile-card">
          <div class="profile-card-top">
            ${avatarMarkup(profile.name, "xl")}
            <div class="profile-card-id">
              <span class="profile-role-chip">${icon("shield")} Vendor-only access</span>
              <h2>${esc(profile.name)}</h2>
              <p>${esc(profile.role)} · ${esc(profile.business)}</p>
              <span class="profile-email">${esc(profile.email)}</span>
            </div>
          </div>
          <div class="profile-detail-grid">
            <div><span>Phone</span><strong>${esc(profile.phone)}</strong></div>
            <div><span>Business address</span><strong>${esc(profile.address)}</strong></div>
            <div><span>Workspace</span><strong>${esc(currentCompany())}</strong></div>
            <div><span>Member since</span><strong>2024</strong></div>
          </div>
          <p class="profile-bio">${esc(profile.bio)}</p>
          <div class="profile-badges">
            <span>${icon("checkCircle")} Business verified</span>
            <span>${icon("checkCircle")} Email verified</span>
            <span>${icon("checkCircle")} Payout account verified</span>
          </div>
          <div class="profile-card-foot">
            <button class="btn btn-secondary btn-sm" type="button" data-action="open-profile">${icon("pencil")} Edit profile</button>
            <button class="btn btn-soft btn-sm" type="button" data-action="open-security">${icon("shield")} Security settings</button>
          </div>
        </section>

        <div class="account-side">
          <section class="panel">
            <div class="panel-head">
              <div><div class="panel-title-row"><h2 class="panel-title">Payout account</h2><span class="status approved">${account.verified ? "Verified" : "Review"}</span></div><p class="panel-sub">Used only for seller transfers</p></div>
            </div>
            <div class="bank-card">
              <div class="bank-card-top">
                <span class="bank-card-icon">${icon("building")}</span>
                <span>${esc(account.bankName)}</span>
                <span class="bank-card-lock">${icon("lock")} Locked</span>
              </div>
              <strong class="bank-card-number">${esc(payoutAccountMasked())}</strong>
              <div class="bank-card-bottom"><span>${esc(account.accountName)}</span><span>${esc(account.settlement)}</span></div>
            </div>
            <p class="bank-privacy-note">${icon("shield")} Account details are revealed only inside a payout review once a transfer is ready for payment.</p>
            <div class="account-side-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-action="open-payout-account">${icon("info")} Payout policy</button>
              <button class="btn btn-soft btn-sm" type="button" data-action="open-payouts">${icon("wallet")} Payouts</button>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div><div class="panel-title-row"><h2 class="panel-title">Security</h2><span class="count-chip">${enabledCount} on</span></div><p class="panel-sub">Keep the workspace vendor-only</p></div>
            </div>
            <div class="security-list">
              <div class="security-row"><span>${icon("lock")} Two-factor authentication</span><span class="security-state ${security.twoFactor ? "on" : ""}">${security.twoFactor ? "On" : "Off"}</span></div>
              <div class="security-row"><span>${icon("bell")} Login alerts</span><span class="security-state ${security.loginAlerts ? "on" : ""}">${security.loginAlerts ? "On" : "Off"}</span></div>
              <div class="security-row"><span>${icon("wallet")} Payout approval</span><span class="security-state ${security.payoutApproval ? "on" : ""}">${security.payoutApproval ? "On" : "Off"}</span></div>
              <div class="security-row"><span>${icon("clock")} Password changed</span><span>${esc(formatRelativeTime(security.lastPasswordChangeAt))}</span></div>
            </div>
            <div class="account-side-actions">
              <button class="btn btn-secondary btn-sm" type="button" data-action="open-security">${icon("shield")} Manage security</button>
              <button class="btn btn-soft btn-sm" type="button" data-action="open-password">${icon("lock")} Change password</button>
            </div>
          </section>

          <section class="panel access-panel">
            <div class="access-icon">${icon("eyeOff")}</div>
            <div><strong>Customers cannot see this dashboard</strong><p>Shoppers use the public JOVAN website for storefronts, checkout, following and wishlists. This workspace is restricted to the vendor team.</p></div>
          </section>
        </div>
      </div>
    </div>
  `;
}

/* =========================================================
   Commerce modals
   ========================================================= */

function recordSaleModal() {
  const products = sortedCatalog().filter((product) => {
    const vendor = vendorById(product.vendorId);
    return vendor && vendor.status !== "paused";
  });
  const first = products[0];
  return modalShell({
    kicker: "Paystack · Naira checkout",
    title: "Record a sale",
    description: "Use this when a payment is taken outside the storefront. A Paystack reference, customer record and order are created together.",
    body: `
      <form class="modal-form" id="sale-form" novalidate>
        <div class="form-grid">
          <div class="field">
            <label for="sale-customer">Customer name</label>
            <input class="text-input" id="sale-customer" name="customer" type="text" maxlength="70" placeholder="e.g. Amaka Eze" autocomplete="off" required />
          </div>
          <div class="field">
            <label for="sale-email">Customer email</label>
            <input class="text-input" id="sale-email" name="email" type="email" maxlength="90" placeholder="customer@email.com" autocomplete="off" required />
          </div>
        </div>

        <div class="field">
          <label for="sale-product">Product</label>
          <select class="select" id="sale-product" name="product" data-sale-price="${first ? first.price : 0}">
            ${products.map((product) => `<option value="${esc(product.id)}" data-price="${Number(product.price)}">${esc(product.name)} · ${esc(product.vendor)} · ${esc(formatCurrency(product.price, 0))}</option>`).join("")}
          </select>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="sale-qty">Quantity</label>
            <input class="text-input" id="sale-qty" name="qty" type="number" min="1" max="20" step="1" value="1" required />
          </div>
          <div class="field">
            <label for="sale-amount">Amount</label>
            <div class="amount-input input-shell" style="display:flex">
              <span>₦</span>
              <input class="no-icon" id="sale-amount" name="amount" type="number" min="1" step="0.01" value="${first ? first.price : 0}" required />
            </div>
          </div>
        </div>

        <div class="form-grid">
          <div class="field">
            <label for="sale-channel">Paystack channel</label>
            <select class="select" id="sale-channel" name="channel">
              <option>Card</option>
              <option>Bank transfer</option>
              <option>USSD</option>
            </select>
          </div>
          <div class="field">
            <label for="sale-status">Payment status</label>
            <select class="select" id="sale-status" name="status">
              <option value="success">Paid successfully</option>
              <option value="pending">Pending confirmation</option>
            </select>
          </div>
        </div>

        <div class="helper-callout">
          ${icon("creditCard")}
          <span>Amounts are in Naira. Paystack fees are calculated automatically and the seller's payout balance updates when the payment settles.</span>
        </div>

        <div class="form-error" id="sale-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          <button class="btn btn-primary" type="submit">${icon("creditCard")} Record payment</button>
        </div>
      </form>
    `,
    wide: true
  });
}

function paymentDetailModal(id) {
  const payment = appState.payments.find((entry) => entry.id === id);
  if (!payment) return modalShell({ kicker: "Payments", title: "Payment not found", body: `<p class="muted-copy">This payment is no longer in the workspace.</p>` });
  const info = paymentStatusInfo(payment.status);
  const order = appState.orders.find((entry) => entry.id === payment.orderId);
  return modalShell({
    kicker: "Paystack payment · " + payment.reference,
    title: payment.customer,
    body: `
      <div class="payment-detail-head">
        ${avatarMarkup(payment.customer, "lg")}
        <div class="payment-detail-copy">
          <strong>${esc(payment.reference)}</strong>
          <span>${esc(payment.email)} · ${esc(payment.channel)}</span>
        </div>
        <div class="payment-detail-amount">${esc(formatCurrency(payment.amount, 2))}<span class="status ${info.className}">${esc(info.label)}</span></div>
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Date &amp; time</span><strong>${esc(formatDateTime(payment.paidAt))}</strong></div>
        <div class="detail-item"><span>Storefront</span><strong>${esc(payment.storefront)}</strong></div>
        <div class="detail-item"><span>Paystack fee</span><strong>${esc(formatCurrency(payment.fee, 2))}</strong></div>
        <div class="detail-item"><span>Net settlement</span><strong>${esc(formatCurrency(payment.net, 2))}</strong></div>
        <div class="detail-item"><span>Channel</span><strong>${esc(payment.channel)}</strong></div>
        <div class="detail-item"><span>Reference</span><strong class="mono">${esc(payment.reference)}</strong></div>
      </div>

      <div class="detail-note">
        <span>Items paid for</span>
        <div class="payment-items">
          ${(payment.items || []).map((item) => `<div><span>${esc(item.name)} ×${item.qty}</span><strong>${esc(formatCurrency(Number(item.price) * Number(item.qty), 0))}</strong></div>`).join("")}
        </div>
        <div class="payment-total"><span>Total</span><strong>${esc(formatCurrency(payment.amount, 2))}</strong></div>
      </div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        ${order ? `<button class="btn btn-primary" type="button" data-action="view-order" data-id="${esc(order.id)}">${icon("package")} View order</button>` : ""}
      </div>
    `,
    wide: true
  });
}

function customerDetailModal(id) {
  const customer = customerById(id);
  if (!customer) return modalShell({ kicker: "Customers", title: "Customer not found", body: `<p class="muted-copy">This customer is no longer in the workspace.</p>` });
  const purchases = customerPurchases(customer.id);
  const follows = (customer.follows || []).map((vendorId) => vendorById(vendorId)).filter(Boolean);
  return modalShell({
    kicker: "Customer profile · " + customer.city,
    title: customer.name,
    body: `
      <div class="account-avatar">
        ${avatarMarkup(customer.name, "xl")}
        <div class="account-avatar-copy">
          <strong>${esc(customer.name)}</strong>
          <span>${esc(customer.email)} · ${esc(customer.phone)}</span>
          <span>${esc(customer.city)} · Joined ${esc(formatDateTime(customer.joinedAt))}</span>
        </div>
        <span class="status ${customer.verified ? "approved" : "pending"}">${customer.verified ? "Verified" : "Unverified"}</span>
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Lifetime spend</span><strong>${esc(formatCurrency(customerSpend(customer.id), 0))}</strong></div>
        <div class="detail-item"><span>Orders</span><strong>${formatNumber(customerOrderCount(customer.id))}</strong></div>
        <div class="detail-item"><span>Paystack purchases</span><strong>${formatNumber(purchases.length)}</strong></div>
        <div class="detail-item"><span>Wishlist</span><strong>${formatNumber((customer.wishlist || []).length)} saved</strong></div>
        <div class="detail-item"><span>Following</span><strong>${formatNumber(follows.length)} storefronts</strong></div>
        <div class="detail-item"><span>Last purchase</span><strong>${esc(customerLastActivity(customer.id) ? formatRelativeTime(customerLastActivity(customer.id)) : "—")}</strong></div>
      </div>

      <div class="vendor-products-block">
        <div class="vendor-products-head"><span>Products purchased</span><span>${purchases.length} payments</span></div>
        ${purchases.length ? `<div class="purchase-list">${purchases.map((payment) => `
          <button class="purchase-row" type="button" data-action="view-payment" data-id="${esc(payment.id)}">
            <span class="purchase-mark">${esc(initials(payment.storefront))}</span>
            <span class="purchase-copy"><strong>${esc(paymentItemsLabel(payment))}</strong><span>${esc(payment.storefront)} · ${esc(formatDateTime(payment.paidAt))}</span></span>
            <span class="purchase-amount">${esc(formatCurrency(payment.amount, 0))}</span>
          </button>
        `).join("")}</div>` : `<p class="muted-copy">No successful purchases yet.</p>`}
      </div>

      <div class="detail-note">
        <span>Wishlist</span>
        <div class="wishlist-chips">${(customer.wishlist || []).length ? customer.wishlist.map((item) => `<span>${esc(item)}</span>`).join("") : `<span class="muted-chip">Nothing saved yet</span>`}</div>
      </div>

      <div class="storefront-tags vendor-detail-tags">
        ${follows.map((vendor) => `<span>${esc(vendor.name)}</span>`).join("")}
      </div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
      </div>
    `,
    wide: true
  });
}

function orderDetailModal(id) {
  const order = appState.orders.find((entry) => entry.id === id);
  if (!order) return modalShell({ kicker: "Orders", title: "Order not found", body: `<p class="muted-copy">This order is no longer in the workspace.</p>` });
  const info = orderStatusInfo(order.status);
  const steps = ["processing", "packed", "shipped", "delivered"];
  const current = steps.indexOf(order.status);
  const payment = appState.payments.find((entry) => entry.id === order.paymentId);
  return modalShell({
    kicker: "Order · " + order.id,
    title: order.customer,
    body: `
      <div class="order-detail-head">
        <span class="order-detail-mark">${icon("package")}</span>
        <div><strong>${esc(order.vendor)}</strong><span>${esc(order.items)}</span></div>
        <div class="payment-detail-amount">${esc(formatCurrency(order.amount, 0))}<span class="status ${info.className}">${esc(info.label)}</span></div>
      </div>

      <div class="order-timeline">
        ${steps.map((step, index) => `<div class="order-step${index <= current ? " done" : ""}${index === current ? " current" : ""}"><span>${index <= current ? icon("check") : index + 1}</span><strong>${esc(titleCase(step))}</strong></div>`).join("")}
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Placed</span><strong>${esc(formatDateTime(order.placedAt))}</strong></div>
        <div class="detail-item"><span>Payment</span><strong>${payment ? esc(payment.reference) : "No payment"}</strong></div>
        <div class="detail-item"><span>Courier</span><strong>${esc(order.courier)}</strong></div>
        <div class="detail-item"><span>Tracking</span><strong class="mono">${esc(order.tracking)}</strong></div>
        <div class="detail-item"><span>Delivery address</span><strong>${esc(order.address)}, ${esc(order.city)}</strong></div>
        <div class="detail-item"><span>Estimated arrival</span><strong>${esc(order.eta)}</strong></div>
      </div>

      <div class="helper-callout">${icon("info")}<span>Delivery updates are visible to the customer on their order page. Mark an order delivered only after the courier confirms hand-off.</span></div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        ${payment ? `<button class="btn btn-soft" type="button" data-action="view-payment" data-id="${esc(payment.id)}">${icon("creditCard")} Payment</button>` : ""}
        ${order.status !== "delivered" && order.status !== "cancelled" ? `<button class="btn btn-primary" type="button" data-action="advance-delivery" data-id="${esc(order.id)}">${icon("arrowRight")} ${deliveryActionLabel(order.status)}</button>` : ""}
      </div>
    `,
    wide: true
  });
}

function transferDetailModal(id) {
  const transfer = appState.transfers.find((entry) => entry.id === id);
  if (!transfer) return modalShell({ kicker: "Payouts", title: "Transfer not found", body: `<p class="muted-copy">This transfer is no longer in the workspace.</p>` });
  const info = transferStatusInfo(transfer.status);
  const reveal = transfer.status === "ready";
  const stages = ["pending", "review", "ready", "paid"];
  const currentStage = stages.indexOf(transfer.status);
  const actionLabel = transfer.status === "pending" ? "Start review" : transfer.status === "review" ? "Approve for payment" : transfer.status === "ready" ? "Mark as paid" : "Close";
  return modalShell({
    kicker: "Seller payout · " + transfer.id,
    title: transfer.vendor,
    body: `
      <div class="transfer-detail-head">
        <span class="transfer-detail-mark">${esc(initials(transfer.vendor))}</span>
        <div><strong>${esc(transfer.reference)}</strong><span>${esc(transfer.note)}</span></div>
        <div class="payment-detail-amount">${esc(formatCurrency(transfer.amount, 0))}<span class="status ${info.className}">${esc(info.label)}</span></div>
      </div>

      <div class="transfer-stages">
        ${["Requested", "In review", "Ready to pay", "Paid"].map((label, index) => `<div class="transfer-stage${index <= currentStage ? " done" : ""}${index === currentStage ? " current" : ""}"><span>${index <= currentStage ? icon("check") : index + 1}</span><strong>${label}</strong></div>`).join("")}
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Requested</span><strong>${esc(formatDateTime(transfer.requestedAt))}</strong></div>
        <div class="detail-item"><span>Payout reference</span><strong class="mono">${esc(transfer.reference)}</strong></div>
        <div class="detail-item"><span>Vendor</span><strong>${esc(transfer.vendor)}</strong></div>
        <div class="detail-item"><span>Amount</span><strong>${esc(formatCurrency(transfer.amount, 0))}</strong></div>
      </div>

      ${transferBankMarkup(transfer, reveal)}

      <div class="helper-callout ${reveal ? "success-callout" : ""}">
        ${icon(reveal ? "checkCircle" : "shield")}
        <span>${reveal ? "This transfer is approved and ready. Bank details are available only for this payment run." : transfer.status === "paid" ? "This transfer has been paid. Bank details are hidden again now the payment run is complete." : "Bank details remain hidden until a reviewer approves this transfer for payment."}</span>
      </div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">${transfer.status === "paid" ? "Close" : "Cancel"}</button>
        ${transfer.status !== "paid" ? `<button class="btn btn-primary" type="button" data-action="advance-transfer" data-id="${esc(transfer.id)}">${icon(transfer.status === "ready" ? "wallet" : transfer.status === "review" ? "check" : "eye")} ${actionLabel}</button>` : ""}
      </div>
    `,
    wide: true
  });
}

function productDetailModal(id) {
  const product = appState.catalog.find((entry) => entry.id === id);
  if (!product) return modalShell({ kicker: "Products", title: "Product not found", body: `<p class="muted-copy">This product is no longer in the catalog.</p>` });
  const health = productHealthInfo(product);
  const margin = productMargin(product);
  return modalShell({
    kicker: "Product · " + product.vendor,
    title: product.name,
    body: `
      <div class="product-detail-head">
        <span class="product-detail-mark">${esc(initials(product.name))}</span>
        <div><strong>${esc(product.vendor)}</strong><span>${esc(product.category)} · ${formatNumber(product.stock)} in stock</span></div>
        <span class="status ${health.className}">${esc(health.label)}</span>
      </div>

      <div class="detail-grid">
        <div class="detail-item"><span>Selling price</span><strong>${esc(formatCurrency(product.price, 0))}</strong></div>
        <div class="detail-item"><span>Unit cost</span><strong>${esc(formatCurrency(product.cost, 0))}</strong></div>
        <div class="detail-item"><span>Paystack fee</span><strong>${esc(formatCurrency(paystackFee(product.price), 2))}</strong></div>
        <div class="detail-item"><span>Net profit / unit</span><strong>${esc(formatCurrency(productProfit(product), 0))}</strong></div>
        <div class="detail-item"><span>Net margin</span><strong class="${margin < 15 ? "margin-risk" : "margin-good"}">${formatNumber(margin, 1)}%</strong></div>
        <div class="detail-item"><span>Sold · 30 days</span><strong>${formatNumber(product.sold30d)} units</strong></div>
        <div class="detail-item"><span>30-day revenue</span><strong>${esc(formatCurrency(Number(product.sold30d) * Number(product.price), 0))}</strong></div>
        <div class="detail-item"><span>Returns</span><strong>${formatNumber(product.returns)}</strong></div>
      </div>

      <div class="margin-bar-block">
        <div class="margin-bar-labels"><span>Margin health</span><strong>${formatNumber(margin, 1)}% after cost &amp; fees</strong></div>
        <div class="progress-track"><div class="progress-fill ${margin < 15 ? "over" : margin < 30 ? "warn" : ""}" style="width:${Math.max(2, Math.min(100, margin))}%"></div></div>
        <span class="field-hint">${margin < 15 ? `Below JOVAN's 15% floor — you're losing money after Paystack fees (1.5% + ₦100, capped at ₦2,000).` : `Above the 15% floor — healthy margin.`}</span>
        ${margin < 15 ? `<div class="helper-callout" style="margin-top: 6px;"><strong>How to fix:</strong> <ul style="margin: 4px 0 0; padding-left: 16px;"><li>Increase selling price</li><li>Reduce unit cost</li><li>Reduce Paystack fees by shifting to lower-fee payment channels</li></ul></div>` : ''}

      <div class="detail-actions">
        <button class="btn btn-danger" type="button" data-action="confirm-delete-product" data-id="${esc(product.id)}">${icon("x")} Remove</button>
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        <button class="btn btn-primary" type="button" data-action="run-product-check">${icon("refresh")} Run profitability check</button>
      </div>
    `,
    wide: true
  });
}

function productDeleteModal(id) {
  const product = appState.catalog.find((entry) => entry.id === id);
  if (!product) return modalShell({ kicker: "Products", title: "Product not found", body: `<p class="muted-copy">This product is no longer in the catalog.</p>` });
  return modalShell({
    kicker: "Remove product",
    title: "Remove " + product.name + "?",
    description: "This removes the product from your JOVAN catalog and stops its profitability checks.",
    body: `
      <div class="detail-grid">
        <div class="detail-item"><span>Storefront</span><strong>${esc(product.vendor)}</strong></div>
        <div class="detail-item"><span>Price</span><strong>${esc(formatCurrency(product.price, 0))}</strong></div>
        <div class="detail-item"><span>Stock</span><strong>${formatNumber(product.stock)} units</strong></div>
        <div class="detail-item"><span>Net margin</span><strong>${formatNumber(productMargin(product), 1)}%</strong></div>
      </div>
      <div class="helper-callout">${icon("info")}<span>Past Paystack payments, customers and orders stay in the ledger. You can add the product again at any time, and there is no limit on how many products you add.</span></div>
      <div class="modal-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Keep product</button>
        <button class="btn btn-danger" type="button" data-action="delete-product" data-id="${esc(product.id)}">${icon("x")} Remove product</button>
      </div>
    `
  });
}

function productNewModal() {
  const vendors = liveVendors();
  return modalShell({
    kicker: "Catalog",
    title: "Add a product",
    description: "Add as many products as you sell — there is no catalog limit. Set the price and unit cost so JOVAN can keep a steady margin check on each one.",
    body: `
      <form class="modal-form" id="product-form" novalidate>
        <div class="form-grid">
          <div class="field"><label for="product-name">Product name</label><input class="text-input" id="product-name" name="name" type="text" maxlength="70" placeholder="e.g. Cedar Serving Board" required /></div>
          <div class="field"><label for="product-vendor">Storefront</label><select class="select" id="product-vendor" name="vendor">${vendors.map((vendor) => `<option value="${esc(vendor.id)}">${esc(vendor.name)}</option>`).join("")}</select></div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="product-price">Selling price</label><div class="amount-input input-shell" style="display:flex"><span>₦</span><input class="no-icon" id="product-price" name="price" type="number" min="1" step="1" placeholder="0" required /></div></div>
          <div class="field"><label for="product-cost">Unit cost</label><div class="amount-input input-shell" style="display:flex"><span>₦</span><input class="no-icon" id="product-cost" name="cost" type="number" min="0" step="1" placeholder="0" required /></div></div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="product-stock">Stock</label><input class="text-input" id="product-stock" name="stock" type="number" min="0" step="1" value="12" /></div>
          <div class="field"><label for="product-category">Category</label><select class="select" id="product-category" name="category">${VENDOR_CATEGORIES.map((category) => `<option value="${esc(category)}">${esc(category)}</option>`).join("")}</select></div>
        </div>
        <div class="helper-callout">${icon("shield")}<span>Add as many products as you need. Products below a 15% net margin are automatically flagged in the profitability check.</span></div>
        <div class="form-error" id="product-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${icon("plus")} Add product</button></div>
      </form>
    `,
    wide: true
  });
}

/* ---------- marketing modals ---------- */

function promotionNewModal() {
  const future = new Date();
  future.setDate(future.getDate() + 7);
  const later = new Date();
  later.setDate(later.getDate() + 21);
  const dateValue = (date) => date.toISOString().slice(0, 10);
  return modalShell({
    kicker: "Marketing",
    title: "Create a promotion",
    description: "Publish a promo to the JOVAN website or save it as a private draft first.",
    body: `
      <form class="modal-form" id="promotion-form" novalidate>
        <div class="form-grid">
          <div class="field"><label for="promo-title">Promotion name</label><input class="text-input" id="promo-title" name="title" type="text" maxlength="60" placeholder="e.g. Golden Hour" required /></div>
          <div class="field"><label for="promo-code">Promo code</label><input class="text-input" id="promo-code" name="code" type="text" maxlength="18" placeholder="GOLDEN15" required /></div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="promo-discount">Discount %</label><input class="text-input" id="promo-discount" name="discount" type="number" min="1" max="90" step="1" value="10" required /></div>
          <div class="field"><label for="promo-scope">Applies to</label><select class="select" id="promo-scope" name="scope"><option value="Marketplace">All storefronts</option><option value="Storefront">One storefront</option></select></div>
        </div>
        <div class="field"><label for="promo-vendor">Storefront <span style="color:var(--faint);font-weight:500">(for a single-store promotion)</span></label><select class="select" id="promo-vendor" name="vendor"><option value="All storefronts">All storefronts</option>${liveVendors().map((vendor) => `<option value="${esc(vendor.name)}">${esc(vendor.name)}</option>`).join("")}</select></div>
        <div class="form-grid">
          <div class="field"><label for="promo-start">Starts</label><input class="text-input" id="promo-start" name="start" type="date" value="${dateValue(future)}" required /></div>
          <div class="field"><label for="promo-end">Ends</label><input class="text-input" id="promo-end" name="end" type="date" value="${dateValue(later)}" required /></div>
        </div>
        <label class="checkbox-label promo-public-toggle"><input type="checkbox" id="promo-public" name="public" checked /> Display this promotion on the public JOVAN website</label>
        <div class="helper-callout">${icon("megaphone")}<span>Public promotions appear on the JOVAN website with the code, storefront and end date. You can unpublish at any time.</span></div>
        <div class="form-error" id="promotion-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${icon("megaphone")} Create promotion</button></div>
      </form>
    `,
    wide: true
  });
}

function broadcastNewModal() {
  return modalShell({
    kicker: "Broadcasts",
    title: "Send a customer update",
    description: "Reach all customers, a storefront's followers or everyone with a wishlist.",
    body: `
      <form class="modal-form" id="broadcast-form" novalidate>
        <div class="field"><label for="broadcast-title">Subject</label><input class="text-input" id="broadcast-title" name="title" type="text" maxlength="70" placeholder="e.g. December drop is live" required /></div>
        <div class="field"><label for="broadcast-message">Message</label><textarea class="text-input" id="broadcast-message" name="message" maxlength="280" placeholder="Write the update customers will receive…" required></textarea></div>
        <div class="form-grid">
          <div class="field"><label for="broadcast-audience">Audience</label><select class="select" id="broadcast-audience" name="audience"><option>All customers</option><option>Wishlist savers</option><option>Aster & Co. followers</option><option>Selene Studio followers</option></select></div>
          <div class="field"><label for="broadcast-channel">Channel</label><select class="select" id="broadcast-channel" name="channel"><option>Email + in-app</option><option>Email</option><option>In-app</option></select></div>
        </div>
        <div class="helper-callout">${icon("send")}<span>Broadcasts are delivered immediately. Customers can opt out from any email.</span></div>
        <div class="form-error" id="broadcast-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${icon("send")} Send broadcast</button></div>
      </form>
    `,
    wide: true
  });
}

function reviewDetailModal(id) {
  const review = appState.reviews.find((entry) => entry.id === id);
  if (!review) return modalShell({ kicker: "Reviews", title: "Review not found", body: `<p class="muted-copy">This review is no longer in the workspace.</p>` });
  const info = reviewStatusInfo(review.status);
  return modalShell({
    kicker: "Review · " + review.product,
    title: review.customer,
    body: `
      <div class="review-detail-head">
        ${avatarMarkup(review.customer, "lg")}
        <div><strong>${esc(review.product)} · ${esc(review.vendor)}</strong>${reviewStars(review.rating)}</div>
        <span class="status ${info.className}">${esc(info.label)}</span>
      </div>
      <div class="detail-note"><span>Customer review</span><p>${esc(review.text)}</p></div>
      ${review.reply ? `<div class="detail-note"><span>Storefront reply</span><p>${esc(review.reply)}</p></div>` : ""}
      <form class="modal-form" id="review-reply-form" novalidate>
        <input type="hidden" name="reviewId" value="${esc(review.id)}" />
        <div class="field"><label for="review-reply">Reply as ${esc(review.vendor)}</label><textarea class="text-input" id="review-reply" name="reply" maxlength="240" placeholder="Thank the customer or resolve the issue…">${esc(review.reply || "")}</textarea></div>
        <div class="form-error" id="review-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions">
          <button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button>
          ${review.status === "pending" ? `<button class="btn btn-soft" type="button" data-action="approve-review" data-id="${esc(review.id)}">${icon("check")} Verify review</button>` : ""}
          <button class="btn btn-primary" type="submit">${icon("send")} Save reply</button>
        </div>
      </form>
    `,
    wide: true
  });
}

/* ---------- account modals ---------- */

function profileModal() {
  const profile = appState.profile;
  return modalShell({
    kicker: "Profile",
    title: "Edit your details",
    description: "These details are visible to your JOVAN team, never to customers.",
    body: `
      <form class="modal-form" id="profile-form" novalidate>
        <div class="form-grid">
          <div class="field"><label for="profile-name">Full name</label><input class="text-input" id="profile-name" name="name" type="text" maxlength="60" value="${esc(profile.name)}" required /></div>
          <div class="field"><label for="profile-phone">Phone</label><input class="text-input" id="profile-phone" name="phone" type="tel" maxlength="30" value="${esc(profile.phone)}" required /></div>
        </div>
        <div class="field"><label for="profile-email">Email</label><input class="text-input" id="profile-email" name="email" type="email" maxlength="90" value="${esc(profile.email)}" required /></div>
        <div class="field"><label for="profile-address">Business address</label><input class="text-input" id="profile-address" name="address" type="text" maxlength="120" value="${esc(profile.address)}" /></div>
        <div class="field"><label for="profile-bio">Short bio</label><textarea class="text-input" id="profile-bio" name="bio" maxlength="180">${esc(profile.bio)}</textarea></div>
        <div class="helper-callout">${icon("shield")}<span>Bank details are handled separately and stay locked until a payout is ready to pay.</span></div>
        <div class="form-error" id="profile-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${icon("check")} Save profile</button></div>
      </form>
    `,
    wide: true
  });
}

function securityModal() {
  const security = appState.security;
  const settings = [
    { key: "twoFactor", label: "Two-factor authentication", description: "Ask for a code when this workspace is opened on a new device.", value: security.twoFactor },
    { key: "loginAlerts", label: "Login alerts", description: "Email the team whenever a new sign-in happens.", value: security.loginAlerts },
    { key: "payoutApproval", label: "Payout approval", description: "Require a reviewer before any seller bank details are unlocked.", value: security.payoutApproval }
  ];
  return modalShell({
    kicker: "Account security",
    title: "Keep the workspace vendor-only",
    body: `
      <div class="security-setting-list">
        ${settings.map((setting) => `<div class="rule-row"><div class="rule-copy"><strong>${esc(setting.label)}</strong><span>${esc(setting.description)}</span></div><button class="switch${setting.value ? " on" : ""}" type="button" role="switch" aria-checked="${setting.value}" aria-label="${esc(setting.label)}" data-action="toggle-security" data-key="${setting.key}"></button></div>`).join("")}
      </div>

      <div class="account-menu-label">Active sessions</div>
      <div class="session-list">
        ${security.sessions.map((session) => `<div class="session-row"><span class="session-icon">${icon(session.device.includes("iPhone") ? "eye" : "building")}</span><div><strong>${esc(session.device)}${session.current ? " · This device" : ""}</strong><span>${esc(session.location)} · ${esc(formatRelativeTime(session.lastActive))}</span></div>${session.current ? `<span class="status approved">Current</span>` : `<span class="status off">Active</span>`}</div>`).join("")}
      </div>
      <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="open-password">${icon("lock")} Change password</button><button class="btn btn-soft" type="button" data-action="logout-others">${icon("logout")} Sign out other sessions</button></div>
    `,
    wide: true
  });
}

function passwordModal() {
  return modalShell({
    kicker: "Account security",
    title: "Change password",
    body: `
      <form class="modal-form" id="password-form" novalidate>
        <div class="field"><label for="password-current">Current password</label><input class="text-input" id="password-current" name="current" type="password" autocomplete="current-password" placeholder="Enter current password" required /></div>
        <div class="field"><label for="password-new">New password</label><input class="text-input" id="password-new" name="next" type="password" autocomplete="new-password" minlength="6" placeholder="At least 6 characters" required /></div>
        <div class="field"><label for="password-confirm">Confirm new password</label><input class="text-input" id="password-confirm" name="confirm" type="password" autocomplete="new-password" placeholder="Repeat new password" required /></div>
        <div class="form-error" id="password-error" role="alert">${icon("alert")}<span></span></div>
        <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Cancel</button><button class="btn btn-primary" type="submit">${icon("lock")} Update password</button></div>
      </form>
    `
  });
}

function paystackModal() {
  const integration = appState.paystack;
  return modalShell({
    kicker: "Paystack integration",
    title: "Linked to Paystack. Not your money.",
    description: "JOVAN is a monitoring dashboard for your Paystack account. It never holds, receives or moves your money.",
    body: `
      <div class="integration-card">
        <span class="paystack-logo large">P</span>
        <div><strong>Paystack</strong><span>${esc(integration.business)} · ${esc(integration.mode)}</span></div>
        <span class="status approved">${integration.connected === false ? "Not linked" : "Linked &amp; synced"}</span>
      </div>
      <div class="detail-grid">
        <div class="detail-item"><span>Linked account</span><strong>${esc(integration.business)}</strong></div>
        <div class="detail-item"><span>Money held by</span><strong>Paystack · not JOVAN</strong></div>
        <div class="detail-item"><span>Connection</span><strong>API + webhook healthy</strong></div>
        <div class="detail-item"><span>Public key</span><strong class="mono">${esc(integration.publicKey)}</strong></div>
        <div class="detail-item"><span>Webhook endpoint</span><strong class="mono truncate">${esc(integration.webhookUrl)}</strong></div>
        <div class="detail-item"><span>Last event</span><strong>${esc(integration.lastEvent)}</strong></div>
        <div class="detail-item"><span>Last sync</span><strong>${esc(formatDateTime(integration.lastSyncAt))}</strong></div>
        <div class="detail-item"><span>Fees</span><strong>1.5% + ₦100 · capped at ₦2,000</strong></div>
      </div>
      <div class="helper-callout">${icon("shield")}<span><strong>Your money stays in Paystack.</strong> JOVAN is not a bank, wallet or payment processor. Card, bank transfer and USSD payments settle in your own Paystack balance, and this dashboard only reads the transactions so you can track sales, customers and fees. A linked Paystack account is required to accept payments.</span></div>
      <div class="helper-callout">${icon("lock")}<span>For safety, only the public key is shown here — secret keys never belong in a dashboard or browser. Live syncing requires a server that stores <code>PAYSTACK_SECRET_KEY</code> and verifies webhook signatures. This static demo simulates that sync so the connection can be tested safely.</span></div>
      <div class="webhook-actions">
        <a class="btn btn-soft btn-sm" href="https://paystack.com" target="_blank" rel="noopener">${icon("external")} Create a Paystack account</a>
        <a class="btn btn-soft btn-sm" href="https://dashboard.paystack.com" target="_blank" rel="noopener">${icon("external")} Open Paystack dashboard</a>
        <button class="btn btn-secondary btn-sm" type="button" data-action="copy-webhook">${icon("file")} Copy webhook URL</button>
        <button class="btn btn-primary btn-sm" type="button" data-action="sync-paystack">${icon("refresh")} Sync now</button>
      </div>
      <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Close</button></div>
    `,
    wide: true
  });
}

function payoutAccountModal() {
  const account = appState.payoutAccount;
  return modalShell({
    kicker: "Payout policy",
    title: "Bank details, visible only at payment time",
    description: "JOVAN's settlement account is kept private until finance is ready to release a seller payout.",
    body: `
      <div class="bank-card static">
        <div class="bank-card-top"><span class="bank-card-icon">${icon("building")}</span><span>${esc(account.bankName)}</span><span class="bank-card-lock">${icon("lock")} Locked</span></div>
        <strong class="bank-card-number">${esc(payoutAccountMasked())}</strong>
        <div class="bank-card-bottom"><span>${esc(account.accountName)}</span><span>Verified ${esc(formatRelativeTime(account.updatedAt))}</span></div>
      </div>
      <div class="detail-grid">
        <div class="detail-item"><span>Access</span><strong>Payout reviewer only</strong></div>
        <div class="detail-item"><span>Unlock trigger</span><strong>Transfer approved &amp; ready</strong></div>
        <div class="detail-item"><span>Settlement</span><strong>${esc(account.settlement)}</strong></div>
        <div class="detail-item"><span>Audit</span><strong>Every reveal logged</strong></div>
      </div>
      <div class="helper-callout">${icon("shield")}<span>Full account numbers are only rendered inside a transfer that is ready for payment. Before and after that moment, the account stays masked.</span></div>
      <div class="modal-actions"><button class="btn btn-secondary" type="button" data-action="close-modal">Close</button><button class="btn btn-primary" type="button" data-action="open-payouts">${icon("wallet")} Open payouts</button></div>
    `,
    wide: true
  });
}

function aiDetailModal(id) {
  const draft = appState.aiDrafts.find((entry) => entry.id === id);
  if (!draft) return modalShell({ kicker: "AI Studio", title: "Draft not found", body: `<p class="muted-copy">This AI Studio draft is no longer in the workspace.</p>` });
  const info = aiStatusInfo(draft.status);
  return modalShell({
    kicker: "AI Studio · " + draft.category,
    title: draft.store,
    body: `
      <div class="ai-detail-head">
        <span class="ai-detail-mark">${esc(initials(draft.store))}</span>
        <div><strong>${esc(draft.owner)}</strong><span>Created ${esc(formatDateTime(draft.createdAt))} · ${formatNumber(draft.products)} products</span></div>
        <span class="status ${info.className}">${esc(info.label)}</span>
      </div>

      <div class="detail-note"><span>Store brief from AI Studio</span><p>“${esc(draft.prompt)}”</p></div>

      <div class="detail-grid">
        <div class="detail-item"><span>Completeness</span><strong>${formatNumber(draft.completeness)}%</strong></div>
        <div class="detail-item"><span>Category</span><strong>${esc(draft.category)}</strong></div>
        <div class="detail-item"><span>Products</span><strong>${formatNumber(draft.products)}</strong></div>
        <div class="detail-item"><span>JOVAN note</span><strong>${esc(draft.note)}</strong></div>
      </div>

      <div class="margin-bar-block">
        <div class="margin-bar-labels"><span>Store readiness</span><strong>${formatNumber(draft.completeness)}% complete</strong></div>
        <div class="progress-track"><div class="progress-fill" style="width:${Math.min(100, Number(draft.completeness))}%"></div></div>
      </div>

      <div class="helper-callout">${icon("sparkles")}<span>AI Studio is public: customers create their own store at JOVAN. JOVAN monitors every draft here before it joins the marketplace.</span></div>

      <div class="detail-actions">
        <button class="btn btn-secondary" type="button" data-action="close-modal">Close</button>
        <a class="btn btn-soft" href="${AI_STUDIO_URL}" target="_blank" rel="noopener">${icon("external")} Open AI Studio</a>
        ${draft.status === "needs-review" ? `<button class="btn btn-primary" type="button" data-action="approve-ai" data-id="${esc(draft.id)}">${icon("check")} Approve store</button>` : ""}
      </div>
    `,
    wide: true
  });
}
