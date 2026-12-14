/* =========================================================
   JOVAN — vendors, transactions, spending, team and analytics
   ========================================================= */

function pageForRoute(route) {
  if (route === "commerce") return commercePage();
  if (route === "products") return productsPage();
  if (route === "marketing") return marketingPage();
  if (route === "vendors") return vendorsPage();
  if (route === "transactions") return transactionsPage();
  if (route === "spending") return spendingPage();
  if (route === "team") return teamPage();
  if (route === "analytics") return analyticsPage();
  if (route === "aistudio") return aistudioPage();
  if (route === "account") return accountPage();
  return overviewPage();
}

function metricCardMarkup({ label, value, foot, iconName }) {
  return `
    <article class="metric-card reveal">
      <div class="metric-label">${icon(iconName || "chart")} ${label}</div>
      <div class="metric-value">${value}</div>
      <div class="metric-foot">${foot}</div>
    </article>
  `;
}

/* ---------- vendors ---------- */

function storefrontPreviewMarkup(vendor) {
  const accent = vendor.accent || "#e5e1d9";
  const products = (vendor.topProducts || []).slice(0, 3);
  const info = vendorStatusInfo(vendor.status);
  return `
    <div class="storefront-preview" style="--store-accent:${esc(accent)}">
      <div class="storefront-chrome">
        <span class="storefront-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="storefront-url">${esc(vendor.handle)}</span>
        <span class="storefront-state${vendor.status === "live" ? " is-live" : ""}">${vendor.status === "live" ? "<i></i>Live" : esc(info.label)}</span>
      </div>
      <div class="storefront-window">
        <div class="storefront-hero">
          <span class="storefront-logo" style="background:${esc(accent)}">${esc(initials(vendor.name))}</span>
          <span class="storefront-hero-copy">
            <strong>${esc(vendor.name)}</strong>
            <span>${esc(vendor.category)}</span>
          </span>
          <span class="storefront-product-count">${formatNumber(vendor.products)}<span>${plural(Number(vendor.products), "item")}</span></span>
        </div>
        <div class="storefront-shelf">
          ${products.length ? products.map((product) => `
            <div class="shelf-product">
              <span class="shelf-thumb" style="background:${esc(accent)}">${esc(initials(product.name))}</span>
              <span class="shelf-copy">
                <strong>${esc(product.name)}</strong>
                <span>${esc(formatCurrency(product.price, 0))}</span>
              </span>
            </div>
          `).join("") : `<div class="storefront-empty">${icon("package")} Products are being added</div>`}
        </div>
      </div>
    </div>
  `;
}

function storefrontCardMarkup(vendor) {
  const info = vendorStatusInfo(vendor.status);
  const actionLabel = vendor.status === "live" ? "Pause" : vendor.status === "paused" ? "Go live" : "Approve";
  return `
    <article class="storefront-card reveal">
      ${storefrontPreviewMarkup(vendor)}
      <div class="storefront-body">
        <div class="storefront-title-row">
          <div>
            <h3>${esc(vendor.name)}</h3>
            <p>by ${esc(vendor.owner)}</p>
          </div>
          <span class="status ${info.className}">${esc(info.label)}</span>
        </div>

        <div class="storefront-tags">
          ${(vendor.tags || []).slice(0, 3).map((tag) => `<span>${esc(tag)}</span>`).join("")}
        </div>

        <div class="storefront-stats">
          <div><span>Monthly sales</span><strong>${esc(formatCompactCurrency(vendor.sales))}</strong></div>
          <div><span>Orders</span><strong>${formatNumber(vendor.orders)}</strong></div>
          <div><span>Payout due</span><strong>${esc(formatCurrency(vendor.payoutDue, 0))}</strong></div>
        </div>

        <div class="storefront-actions">
          <button class="btn btn-secondary btn-sm" type="button" data-action="view-vendor" data-id="${esc(vendor.id)}">View storefront</button>
          <button class="storefront-toggle" type="button" data-action="toggle-vendor" data-id="${esc(vendor.id)}">${actionLabel}</button>
        </div>
      </div>
    </article>
  `;
}

function vendorsPage() {
  const live = liveVendors();
  const setup = appState.vendors.filter((vendor) => vendor.status === "onboarding" || vendor.status === "review");
  const paused = appState.vendors.filter((vendor) => vendor.status === "paused");
  const payouts = appState.vendors
    .filter((vendor) => Number(vendor.payoutDue || 0) > 0)
    .sort((a, b) => Number(b.payoutDue) - Number(a.payoutDue));
  const filters = [
    { id: "all", label: "All storefronts" },
    { id: "live", label: "Live" },
    { id: "setup", label: "In setup" },
    { id: "paused", label: "Paused" }
  ];
  const visible = filteredVendors();

  return `
    <div class="page" id="page-vendors">
      ${pageHeaderMarkup({
        eyebrow: "Storefronts & catalog",
        title: "Your vendors, <em>on display.</em>",
        subtitle: "Every seller shop, product and payout in one place. Launch a storefront, preview what shoppers see, and keep the marketplace moving.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="export-vendors">${icon("download")} Export storefronts</button>
          <button class="btn btn-primary" type="button" data-action="open-vendor">${icon("plus")} Add vendor</button>
        `
      })}

      <div class="page-metrics">
        ${metricCardMarkup({
          label: "Live storefronts",
          value: live.length + " <span class=\"metric-inline\">of " + appState.vendors.length + "</span>",
          foot: `<span class="up">${setup.length} in setup</span> <span>· ${paused.length} paused</span>`,
          iconName: "storefront"
        })}
        ${metricCardMarkup({
          label: "Products on display",
          value: formatNumber(liveVendorProductTotal()),
          foot: `<span>Across ${live.length} live ${plural(live.length, "storefront")}</span>`,
          iconName: "package"
        })}
        ${metricCardMarkup({
          label: "Storefront sales",
          value: esc(formatCompactCurrency(vendorSalesTotal())),
          foot: `<span class="up">This month</span> <span>across the marketplace</span>`,
          iconName: "chart"
        })}
        ${metricCardMarkup({
          label: "Payouts due",
          value: esc(formatCurrency(payoutsDueTotal(), 0)),
          foot: `<span>${payouts.length} ${plural(payouts.length, "seller")}</span> <span>· next run Friday</span>`,
          iconName: "wallet"
        })}
      </div>

      <section class="panel storefront-panel">
        <div class="panel-head">
          <div>
            <div class="panel-title-row"><h2 class="panel-title">Vendor storefronts</h2><span class="count-chip">${visible.length}</span></div>
            <p class="panel-sub">A live look at the shops and products JOVAN displays</p>
          </div>
          <div class="segmented" role="group" aria-label="Storefront filter">
            ${filters.map((filter) => `<button type="button" class="${uiState.vendorFilter === filter.id ? "active" : ""}" data-action="set-vendor-filter" data-filter="${filter.id}" aria-pressed="${uiState.vendorFilter === filter.id}">${filter.label}</button>`).join("")}
          </div>
        </div>

        ${visible.length ? `
          <div class="storefront-grid">
            ${visible.map(storefrontCardMarkup).join("")}
          </div>
        ` : emptyStateMarkup("No storefronts here", "Try another filter or add a new vendor to the marketplace.", "storefront")}
      </section>

      <div class="vendor-lower">
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Payouts this week</h2></div>
              <p class="panel-sub">Seller earnings ready for the next transfer</p>
            </div>
            <span class="count-chip">${esc(formatCurrency(payoutsDueTotal(), 0))}</span>
          </div>

          ${payouts.length ? `
            <div class="payout-list">
              ${payouts.map((vendor) => `
                <button class="payout-row" type="button" data-action="view-vendor" data-id="${esc(vendor.id)}">
                  <span class="payout-mark" style="background:${esc(vendor.accent)}">${esc(initials(vendor.name))}</span>
                  <span class="payout-copy">
                    <strong>${esc(vendor.name)}</strong>
                    <span>${esc(vendor.handle)} · Friday batch</span>
                  </span>
                  <span class="payout-amount">${esc(formatCurrency(vendor.payoutDue, 0))}</span>
                </button>
              `).join("")}
            </div>
            <div class="payout-footer">
              <span>${icon("calendar")} Transfers run every Friday</span>
              <strong>${esc(formatCurrency(payoutsDueTotal(), 0))} scheduled</strong>
            </div>
          ` : emptyStateMarkup("No payouts due", "Seller earnings will appear here as orders come in.", "wallet")}
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Opening soon</h2></div>
              <p class="panel-sub">Storefronts that still need a hand</p>
            </div>
            <span class="count-chip">${setup.length} in setup</span>
          </div>

          ${setup.length ? `
            <div class="setup-list">
              ${setup.map((vendor) => {
                const info = vendorStatusInfo(vendor.status);
                return `
                  <div class="setup-row">
                    <span class="payout-mark" style="background:${esc(vendor.accent)}">${esc(initials(vendor.name))}</span>
                    <div class="setup-copy">
                      <strong>${esc(vendor.name)}</strong>
                      <span class="status ${info.className}">${esc(info.label)}</span>
                      <span>${formatNumber(vendor.products)} ${plural(Number(vendor.products), "product")} prepared</span>
                    </div>
                    <button class="btn btn-soft btn-sm" type="button" data-action="view-vendor" data-id="${esc(vendor.id)}">Review</button>
                  </div>
                `;
              }).join("")}
            </div>
            <div class="payout-footer">
              <span>${icon("info")} New storefronts go live after a quick review</span>
            </div>
          ` : emptyStateMarkup("Everyone's open", "Every vendor storefront is live or paused — nothing waiting in setup.", "checkCircle")}
        </section>
      </div>
    </div>
  `;
}

/* ---------- transactions ---------- */

function transactionsPage() {
  const pending = pendingTransactions();
  const approved = approvedTransactions();
  const declined = declinedTransactions();
  const approvedVolume = approved.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
  const decided = approved.length + declined.length;
  const approvalRate = decided ? Math.round((approved.length / decided) * 100) : 100;

  return `
    <div class="page" id="page-transactions">
      ${pageHeaderMarkup({
        eyebrow: "Ledger & approvals",
        title: "Every transaction, <em>in one thread.</em>",
        subtitle: "Track requests from first submission to final decision. Approve, decline or dig into any charge.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="export-csv">${icon("download")} Export CSV</button>
          <button class="btn btn-primary" type="button" data-action="open-request">${icon("plus")} New request</button>
        `
      })}

      <div class="page-metrics">
        ${metricCardMarkup({
          label: "Spend this month",
          value: esc(formatCurrency(monthlySpent(), 0)),
          foot: `<span>${Math.round((monthlySpent() / appState.money.monthlyBudget) * 100)}% of</span> <span>${esc(formatCurrency(appState.money.monthlyBudget, 0))} budget</span>`,
          iconName: "wallet"
        })}
        ${metricCardMarkup({
          label: "Pending review",
          value: esc(formatCurrency(pendingTotal(), 0)),
          foot: `<span class="up">${pending.length} ${plural(pending.length, "request")}</span> <span>waiting on you</span>`,
          iconName: "clock"
        })}
        ${metricCardMarkup({
          label: "Approved volume",
          value: esc(formatCurrency(approvedVolume, 0)),
          foot: `<span>${approved.length} ${plural(approved.length, "payment")}</span> <span>cleared</span>`,
          iconName: "checkCircle"
        })}
        ${metricCardMarkup({
          label: "Approval rate",
          value: approvalRate + "%",
          foot: `<span>${decided} ${plural(decided, "decision")}</span> <span>all time</span>`,
          iconName: "shield"
        })}
      </div>

      <section class="panel">
        <div class="panel-head">
          <div>
            <div class="panel-title-row"><h2 class="panel-title">All transactions</h2></div>
            <p class="panel-sub">Search, filter and review the full history</p>
          </div>
          <button class="link-action" type="button" data-action="open-request">New request ${icon("arrowRight")}</button>
        </div>

        <div class="filter-bar">
          <div class="input-search">
            ${icon("search")}
            <input type="search" id="tx-search-input" value="${esc(uiState.txSearch)}" placeholder="Search merchant, person or ID…" aria-label="Search transactions" />
          </div>
          <select class="select" data-filter="status" aria-label="Filter by status">
            <option value="all"${uiState.txStatus === "all" ? " selected" : ""}>All statuses</option>
            <option value="pending"${uiState.txStatus === "pending" ? " selected" : ""}>Pending</option>
            <option value="approved"${uiState.txStatus === "approved" ? " selected" : ""}>Approved</option>
            <option value="declined"${uiState.txStatus === "declined" ? " selected" : ""}>Declined</option>
          </select>
          <select class="select" data-filter="category" aria-label="Filter by category">
            <option value="all"${uiState.txCategory === "all" ? " selected" : ""}>All categories</option>
            ${CATEGORY_ORDER.map((category) => `<option value="${esc(category)}"${uiState.txCategory === category ? " selected" : ""}>${esc(category)}</option>`).join("")}
          </select>
          <span class="filter-spacer"></span>
          <span class="result-count" id="tx-result-count">${filteredTransactions().length} results</span>
        </div>

        <div class="table-wrap">
          <table class="data-table full-table" aria-label="All transactions">
            <thead>
              <tr>
                <th scope="col">Merchant</th>
                <th scope="col" class="hide-mobile">Category</th>
                <th scope="col" class="hide-mobile">Requested by</th>
                <th scope="col" class="hide-mobile">Date</th>
                <th scope="col" class="num">Amount</th>
                <th scope="col" class="hide-mobile">Status</th>
                <th scope="col"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody id="tx-table-body">
              ${transactionTableRowsMarkup(filteredTransactions())}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

function transactionTableRowsMarkup(transactions) {
  if (!transactions.length) {
    return `<tr><td colspan="7">${emptyStateMarkup("No transactions found", "Try a different search or clear the filters to see more.", "search")}</td></tr>`;
  }
  return transactions.map((tx) => {
    const isPending = tx.status === "pending";
    return `
      <tr class="clickable" data-action="view-tx" data-id="${esc(tx.id)}">
        <td>
          <div class="cell-merchant">
            ${merchantMarkup(tx)}
            <div class="merchant-info">
              <strong>${esc(tx.merchant)}</strong>
              <span>${esc(tx.id)}</span>
            </div>
          </div>
        </td>
        <td class="hide-mobile"><span class="category-pill">${esc(tx.category)}</span></td>
        <td class="hide-mobile">${requesterCellMarkup(tx.requester)}</td>
        <td class="hide-mobile cell-muted">${esc(formatShortDate(tx.createdAt, true))}</td>
        <td class="num amount">${esc(formatCurrency(tx.amount, 2))}</td>
        <td class="hide-mobile">${transactionStatusChip(tx.status)}</td>
        <td>
          <div class="row-actions">
            ${isPending ? `
              <button class="row-action decline" type="button" data-action="decline-tx" data-id="${esc(tx.id)}" aria-label="Decline ${esc(tx.merchant)}">${icon("x")}</button>
              <button class="row-action approve" type="button" data-action="approve-tx" data-id="${esc(tx.id)}" aria-label="Approve ${esc(tx.merchant)}">${icon("check")}</button>
            ` : `
              <button class="row-action" type="button" data-action="view-tx" data-id="${esc(tx.id)}" aria-label="View ${esc(tx.merchant)} details">${icon("arrowRight")}</button>
            `}
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function updateTransactionResults() {
  const tbody = document.getElementById("tx-table-body");
  const count = document.getElementById("tx-result-count");
  if (tbody) tbody.innerHTML = transactionTableRowsMarkup(filteredTransactions());
  if (count) count.textContent = filteredTransactions().length + " results";
}

/* ---------- spending ---------- */

function spendingPage() {
  const spent = monthlySpent();
  const budget = appState.money.monthlyBudget;
  const remaining = Math.max(0, budget - spent);
  const usedPercent = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const pending = pendingTransactions();
  const pendingAmount = pendingTotal();
  const approved = approvedTransactions();
  const month = new Date().toLocaleDateString("en-US", { month: "long" });
  const categoryRows = CATEGORY_ORDER.map((category) => {
    const categorySpend = Number(appState.money.categorySpend[category] || 0);
    const limit = Number(appState.money.categoryBudgets[category] || 0);
    const percent = limit > 0 ? Math.round((categorySpend / limit) * 100) : 0;
    const remainingCategory = limit - categorySpend;
    const fillClass = percent > 100 ? "over" : percent >= 90 ? "warn" : "";
    return `
      <div class="budget-row">
        <span class="category-icon">${icon(categoryIcon(category))}</span>
        <div class="budget-info">
          <span class="budget-name">${esc(category)}</span>
          <span class="budget-sub">${remainingCategory >= 0 ? esc(formatCurrency(remainingCategory, 0)) + " left" : esc(formatCurrency(Math.abs(remainingCategory), 0)) + " over"}</span>
        </div>
        <div class="budget-bar-wrap">
          <div class="progress-track" aria-hidden="true"><div class="progress-fill ${fillClass}" style="width:${Math.min(100, percent)}%"></div></div>
          <div class="budget-bar-labels"><span>${percent}% used</span><span>${esc(formatCurrency(limit, 0))} limit</span></div>
        </div>
        <div class="budget-amount"><strong>${esc(formatCurrency(categorySpend, 0))}</strong>of ${esc(formatCurrency(limit, 0))}</div>
        <button class="budget-edit" type="button" data-action="edit-category" data-category="${esc(category)}" aria-label="Edit ${esc(category)} budget">${icon("pencil")}</button>
      </div>
    `;
  }).join("");

  const rules = appState.rules.map((rule) => `
    <div class="rule-row">
      <div class="rule-copy">
        <strong>${esc(rule.title)}</strong>
        <span>${esc(rule.description)}</span>
      </div>
      <button class="switch${rule.enabled ? " on" : ""}" type="button" role="switch" aria-checked="${rule.enabled}" aria-label="${esc(rule.title)}" data-action="toggle-rule" data-id="${esc(rule.id)}"></button>
    </div>
  `).join("");

  const card = appState.cards[0];

  return `
    <div class="page" id="page-spending">
      ${pageHeaderMarkup({
        eyebrow: "Budgets & controls",
        title: "Spend with <em>intention.</em>",
        subtitle: "Set the guardrails once for marketplace operations, then let your team move quickly inside them.",
        actions: `<button class="btn btn-primary" type="button" data-action="open-request">${icon("plus")} New request</button>`
      })}

      <section class="spend-banner">
        <div class="spend-banner-copy">
          <div class="spend-banner-kicker">${esc(month)} spending · ${esc(currentCompany())}</div>
          <h2>${esc(formatCurrency(remaining, 0))} <span>left of ${esc(formatCurrency(budget, 0))}</span></h2>
          <p>${pending.length ? esc(formatCurrency(pendingAmount, 0)) + " in " + pending.length + " pending requests is not included until approved." : "No pending requests. Every dollar is accounted for."}</p>
          <div class="banner-progress">
            <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${usedPercent}%"></div></div>
            <div class="banner-progress-labels">
              <span><strong>${esc(formatCurrency(spent, 0))}</strong> spent so far</span>
              <span>${usedPercent}% of budget</span>
            </div>
          </div>
        </div>
        <div class="banner-controls">
          <div class="banner-gauge" style="--pct:${usedPercent}">
            <div class="gauge-ring"></div>
            <div class="gauge-center"><strong>${usedPercent}%</strong><span>used</span></div>
          </div>
          <button class="btn btn-lime btn-sm" type="button" data-action="open-budget">Adjust budget</button>
        </div>
      </section>

      <div class="budget-layout">
        <div class="main-stack">
          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row"><h2 class="panel-title">Budget by category</h2></div>
                <p class="panel-sub">Monthly limits across every corner of the business</p>
              </div>
              <button class="link-action" type="button" data-action="open-budget">Adjust total ${icon("arrowRight")}</button>
            </div>
            <div class="budget-list">${categoryRows}</div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row">
                  <h2 class="panel-title">Approval workflow</h2>
                  <span class="count-chip warn">${pending.length} waiting</span>
                </div>
                <p class="panel-sub">Requests above ${esc(formatCurrency(appState.money.approvalThreshold, 0))} route to a reviewer</p>
              </div>
            </div>

            <div class="workflow-steps" aria-label="Approval workflow status">
              <div class="workflow-step done">
                <div class="workflow-dot">${icon("check")}</div>
                <strong>Requested</strong>
                <span>By your team</span>
              </div>
              <div class="workflow-step ${pending.length ? "current" : "done"}">
                <div class="workflow-dot">${pending.length ? pending.length : icon("check")}</div>
                <strong>In review</strong>
                <span>${pending.length ? "Waiting on you" : "All clear"}</span>
              </div>
              <div class="workflow-step">
                <div class="workflow-dot">${approved.length}</div>
                <strong>Finalized</strong>
                <span>${approved.length} approved</span>
              </div>
            </div>

            <div class="workflow-footer">
              <span>${pending.length ? pending.length + " " + plural(pending.length, "request") + " need a decision" : "Nothing waiting on you right now"}</span>
              <button class="link-action" type="button" data-action="review-pending">Review queue ${icon("arrowRight")}</button>
            </div>
          </section>
        </div>

        <div class="side-stack">
          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row"><h2 class="panel-title">Approval rules</h2></div>
                <p class="panel-sub">Control without the bottleneck</p>
              </div>
              <span class="count-chip">${appState.rules.filter((rule) => rule.enabled).length} on</span>
            </div>
            <div class="rule-list">${rules}</div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row"><h2 class="panel-title">Team card</h2></div>
                <p class="panel-sub">Shared limits, single source of truth</p>
              </div>
              ${card ? `<span class="status ${card.frozen ? "declined" : "approved"}">${card.frozen ? "Frozen" : "Active"}</span>` : ""}
            </div>

            ${card ? `
              <div class="corporate-card${card.frozen ? " frozen" : ""}">
                <div class="cc-top">
                  <div class="cc-brand">${brandMarkup("on-dark")}</div>
                  <span class="cc-status">${icon(card.frozen ? "lock" : "checkCircle")} ${card.frozen ? "Frozen" : "Active"}</span>
                </div>
                <div class="cc-number">•••• &nbsp;•••• &nbsp;•••• &nbsp;${esc(card.last4)}</div>
                <div class="cc-bottom">
                  <div class="cc-holder"><span>Card holder</span><strong>${esc(card.holder)}</strong></div>
                  <div class="cc-limit"><span>Monthly limit</span><strong>${esc(formatCurrency(card.limit, 0))}</strong></div>
                </div>
              </div>
              <div class="card-actions">
                <p>${esc(formatCurrency(card.spent, 0))} of ${esc(formatCurrency(card.limit, 0))} used this month</p>
                <button class="btn btn-secondary btn-sm" type="button" data-action="toggle-card" data-id="${esc(card.id)}">${card.frozen ? "Unfreeze" : "Freeze"} card</button>
              </div>
            ` : emptyStateMarkup("No cards yet", "Issue a team card to start tracking shared spending.", "creditCard")}
          </section>
        </div>
      </div>
    </div>
  `;
}

/* ---------- team ---------- */

function averageCheckinTime(members) {
  const times = members
    .map((member) => member.checkinAt)
    .filter(Boolean)
    .map((iso) => {
      const date = new Date(iso);
      return date.getHours() * 60 + date.getMinutes();
    });
  if (!times.length) return "—";
  const average = Math.round(times.reduce((sum, value) => sum + value, 0) / times.length);
  const hours = Math.floor(average / 60);
  const minutes = average % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  const displayHour = hours % 12 || 12;
  return displayHour + ":" + String(minutes).padStart(2, "0") + " " + suffix;
}

function attendanceData() {
  const now = new Date();
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = startOfDay(now);
  monday.setDate(monday.getDate() - mondayOffset);
  const pastOnsite = [6, 7, 8, 7, 6, 3, 1];
  const pastRemote = [1, 1, 2, 1, 1, 0, 1];
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    const isToday = index === mondayOffset;
    const isFuture = index > mondayOffset;
    return {
      label: day.toLocaleDateString("en-US", { weekday: "short" }),
      onSite: isToday ? onSiteTeam().length : isFuture ? 0 : pastOnsite[index],
      remote: isToday ? remoteTeam().length : isFuture ? 0 : pastRemote[index],
      isToday
    };
  });
}

function teamPage() {
  const checkedIn = checkedInTeam();
  const onSite = onSiteTeam();
  const away = appState.team.filter((member) => member.status === "out");
  const hours = appState.team.reduce((sum, member) => sum + Number(member.hoursWeek || 0), 0);
  const roster = filteredTeam();
  const filters = [
    { id: "all", label: "Everyone" },
    { id: "checked-in", label: "Checked in" },
    { id: "away", label: "Away" }
  ];
  const days = attendanceData();

  return `
    <div class="page" id="page-team">
      ${pageHeaderMarkup({
        eyebrow: "People & attendance",
        title: "The team, <em>present.</em>",
        subtitle: "A live view of who's working, where they are, and how the week is taking shape.",
        actions: `<button class="btn btn-primary" type="button" data-action="open-kiosk">${icon("userCheck")} Open check-in</button>`
      })}

      <div class="page-metrics">
        ${metricCardMarkup({
          label: "On site now",
          value: onSite.length + " <span class=\"metric-inline\">of " + appState.team.length + "</span>",
          foot: `<span class="live-dot"></span><span>${onSite.length} in the studio right now</span>`,
          iconName: "building"
        })}
        ${metricCardMarkup({
          label: "Checked in",
          value: checkedIn.length + " <span class=\"metric-inline\">of " + appState.team.length + "</span>",
          foot: `<span>${checkedIn.length - onSite.length} working remotely</span>`,
          iconName: "userCheck"
        })}
        ${metricCardMarkup({
          label: "Avg. check-in",
          value: esc(averageCheckinTime(checkedIn)),
          foot: `<span>Across ${checkedIn.length} ${plural(checkedIn.length, "teammate")}</span>`,
          iconName: "clock"
        })}
        ${metricCardMarkup({
          label: "Hours logged",
          value: formatNumber(hours, 1) + "h",
          foot: `<span>This week · ${away.length} away</span>`,
          iconName: "chart"
        })}
      </div>

      <div class="attendance-layout">
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Team directory</h2><span class="count-chip">${roster.length}</span></div>
              <p class="panel-sub">Check people in or out with one click</p>
            </div>
            <div class="segmented" role="group" aria-label="Team filter">
              ${filters.map((filter) => `<button type="button" class="${uiState.teamFilter === filter.id ? "active" : ""}" data-action="set-team-filter" data-filter="${filter.id}" aria-pressed="${uiState.teamFilter === filter.id}">${filter.label}</button>`).join("")}
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table full-table" aria-label="Team directory">
              <thead>
                <tr>
                  <th scope="col">Team member</th>
                  <th scope="col">Status</th>
                  <th scope="col" class="hide-mobile">Check-in</th>
                  <th scope="col" class="hide-mobile">Location</th>
                  <th scope="col" class="hide-mobile">This week</th>
                  <th scope="col"><span class="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                ${roster.length ? roster.map((member) => {
                  const info = statusInfo(member);
                  const isAway = member.status === "out";
                  return `
                    <tr class="roster-row">
                      <td>
                        <div class="roster-person">
                          ${avatarMarkup(member.name, "md")}
                          <div><strong>${esc(member.name)}</strong><span>${esc(member.role)}</span></div>
                        </div>
                      </td>
                      <td><span class="status ${info.className}">${info.label}</span></td>
                      <td class="hide-mobile cell-muted">${isAway ? "—" : esc(formatTime(member.checkinAt))}</td>
                      <td class="hide-mobile"><span class="cell-location">${icon("mapPin")} ${esc(member.location)}</span></td>
                      <td class="hide-mobile cell-muted">${formatNumber(member.hoursWeek || 0, 1)}h</td>
                      <td>
                        <div class="row-actions">
                          <button class="btn ${isAway ? "btn-soft" : "btn-secondary"} btn-sm" type="button" data-action="toggle-member" data-id="${esc(member.id)}">${isAway ? "Check in" : "Check out"}</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join("") : `<tr><td colspan="6">${emptyStateMarkup("No teammates here", "Try a different attendance filter.", "users")}</td></tr>`}
              </tbody>
            </table>
          </div>
        </section>

        <div class="side-stack">
          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row"><h2 class="panel-title">This week</h2></div>
                <p class="panel-sub">Daily check-ins, on site and remote</p>
              </div>
              <span class="count-chip">${checkedIn.length} in</span>
            </div>

            <div class="chart-legend">
              <span><i class="legend-swatch checked"></i> On site</span>
              <span><i class="legend-swatch remote"></i> Remote</span>
            </div>

            <div class="attendance-bars" role="img" aria-label="Team attendance over the last seven days">
              ${days.map((day) => `
                <div class="day-column${day.isToday ? " today" : ""}" title="${esc(day.label)}: ${day.onSite} on site, ${day.remote} remote">
                  <div class="day-bars">
                    <span class="day-bar checked" style="height:${Math.max(2, (day.onSite / Math.max(1, appState.team.length)) * 100)}%"></span>
                    <span class="day-bar remote" style="height:${Math.max(2, (day.remote / Math.max(1, appState.team.length)) * 100)}%"></span>
                  </div>
                  <span class="day-label">${esc(day.label)}</span>
                </div>
              `).join("")}
            </div>

            <div class="attendance-note">
              ${icon("info")}
              <span>Check-ins update instantly for the whole workspace. Today, ${onSite.length} teammates are in the studio and ${remoteTeam().length} are working remotely.</span>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div>
                <div class="panel-title-row"><h2 class="panel-title">Away today</h2></div>
                <p class="panel-sub">Send a nudge or check them in</p>
              </div>
              <span class="count-chip">${away.length}</span>
            </div>
            <div class="team-list">
              ${away.length ? away.map((member) => `
                <div class="team-row">
                  ${avatarMarkup(member.name, "md")}
                  <div class="team-row-info">
                    <div class="team-row-name">${esc(member.name)}</div>
                    <div class="team-row-sub"><span>${esc(member.role)}</span></div>
                  </div>
                  <button class="team-row-action" type="button" data-action="toggle-member" data-id="${esc(member.id)}">Check in</button>
                </div>
              `).join("") : `<p class="muted-copy">Everyone has checked in today.</p>`}
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}

/* ---------- analytics ---------- */

function analyticsPage() {
  const range = CASHFLOW[uiState.analyticsRange] ? uiState.analyticsRange : "30D";
  const dataset = CASHFLOW[range];
  const inflow = dataset.inflow.reduce((sum, value) => sum + value, 0);
  const outflow = dataset.outflow.reduce((sum, value) => sum + value, 0);
  const net = inflow - outflow;
  const approved = approvedTransactions();
  const declined = declinedTransactions();
  const decided = approved.length + declined.length;
  const approvalRate = decided ? Math.round((approved.length / decided) * 100) : 100;
  const entries = CATEGORY_ORDER
    .map((name) => ({ name, amount: Number(appState.money.categorySpend[name] || 0), color: categoryColor(name) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const spendTotal = monthlySpent();
  const biggest = entries[0] || { name: "General", amount: 0 };

  const topStores = appState.vendors
    .filter((vendor) => Number(vendor.sales || 0) > 0)
    .sort((a, b) => Number(b.sales) - Number(a.sales))
    .slice(0, 5);
  const maxStoreSales = topStores[0] ? Number(topStores[0].sales) : 1;

  return `
    <div class="page" id="page-analytics">
      ${pageHeaderMarkup({
        eyebrow: "Performance & patterns",
        title: "Numbers with <em>a point of view.</em>",
        subtitle: "See where the money moves, what it costs, and where the next smart decision is hiding.",
        actions: `<button class="btn btn-secondary" type="button" data-action="export-report">${icon("download")} Export report</button>`
      })}

      <div class="page-metrics">
        ${metricCardMarkup({
          label: "Revenue in",
          value: esc(formatCurrency(inflow, 0)),
          foot: `<span class="up">${dataset.title}</span> <span>storefront revenue</span>`,
          iconName: "arrowDown"
        })}
        ${metricCardMarkup({
          label: "Payouts out",
          value: esc(formatCurrency(outflow, 0)),
          foot: `<span>${Math.round((outflow / inflow) * 100)}% of revenue</span>`,
          iconName: "arrowUp"
        })}
        ${metricCardMarkup({
          label: "Net cash flow",
          value: esc(formatCurrency(net, 0)),
          foot: `<span class="up">${Math.round((net / Math.max(1, inflow)) * 100)}% margin</span> <span>this period</span>`,
          iconName: "chart"
        })}
        ${metricCardMarkup({
          label: "Approval rate",
          value: approvalRate + "%",
          foot: `<span>${decided} decisions</span> <span>across the team</span>`,
          iconName: "shield"
        })}
      </div>

      <div class="analytics-grid">
        ${cashflowPanelMarkup("analytics", range)}

        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Spend mix</h2></div>
              <p class="panel-sub">Share of this month's spending</p>
            </div>
            <button class="link-action" type="button" data-route="spending">Details ${icon("arrowRight")}</button>
          </div>

          <div class="analytics-category-bars">
            ${entries.slice(0, 6).map((entry) => {
              const percent = spendTotal > 0 ? (entry.amount / spendTotal) * 100 : 0;
              return `
                <div class="analytics-category-row">
                  <span class="analytics-category-name">${esc(entry.name)}</span>
                  <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${Math.max(2, percent)}%"></div></div>
                  <span class="analytics-category-amount">${esc(formatCurrency(entry.amount, 0))}</span>
                </div>
              `;
            }).join("")}
          </div>

          <div class="mix-footer">
            <span class="mix-icon">${icon("pie")}</span>
            <div><strong>${esc(biggest.name)} leads the mix</strong><span>${Math.round((biggest.amount / Math.max(1, spendTotal)) * 100)}% of all spending this month</span></div>
          </div>
        </section>
      </div>

      <div class="analytics-lower">
        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Top storefronts</h2></div>
              <p class="panel-sub">Monthly sales across the marketplace</p>
            </div>
            <span class="count-chip">${liveVendors().length} live</span>
          </div>

          ${topStores.length ? `
            <div class="vendor-list">
              ${topStores.map((vendor, index) => `
                <div class="vendor-row">
                  <span class="vendor-rank">${index + 1}</span>
                  <span class="vendor-name">${esc(vendor.name)}</span>
                  <div class="vendor-bar"><div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${Math.max(5, (Number(vendor.sales) / maxStoreSales) * 100)}%"></div></div></div>
                  <span class="vendor-amount">${esc(formatCurrency(vendor.sales, 0))}</span>
                </div>
              `).join("")}
            </div>
          ` : emptyStateMarkup("No storefront sales yet", "Storefront sales will show up here as orders come in.", "storefront")}
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <div class="panel-title-row"><h2 class="panel-title">Signals worth a look</h2></div>
              <p class="panel-sub">A few small reads on the bigger picture</p>
            </div>
            <span class="count-chip">Live</span>
          </div>

          <div class="insight-list">
            <div class="insight-row">
              <span class="insight-icon">${icon("pie")}</span>
              <div class="insight-copy">
                <strong>${esc(biggest.name)} is your largest cost center</strong>
                <p>${esc(formatCurrency(biggest.amount, 0))} spent so far — ${Math.round((biggest.amount / Math.max(1, spendTotal)) * 100)}% of the monthly total.</p>
              </div>
            </div>
            <div class="insight-row">
              <span class="insight-icon warm">${icon("clock")}</span>
              <div class="insight-copy">
                <strong>${pendingTransactions().length} spend requests are waiting</strong>
                <p>${pendingTransactions().length ? "Clearing the queue today keeps the team moving and the ledger tidy." : "Approval queue is clear. Nice work keeping things moving."}</p>
              </div>
            </div>
            <div class="insight-row">
              <span class="insight-icon">${icon("users")}</span>
              <div class="insight-copy">
                <strong>${checkedInTeam().length} of ${appState.team.length} teammates are checked in</strong>
                <p>${onSiteTeam().length} on site and ${remoteTeam().length} remote — attendance is ${Math.round((checkedInTeam().length / appState.team.length) * 100)}% for today.</p>
              </div>
            </div>
            <div class="insight-row">
              <span class="insight-icon">${icon("storefront")}</span>
              <div class="insight-copy">
                <strong>${liveVendors().length} storefronts are live</strong>
                <p>${formatNumber(liveVendorProductTotal())} products on display, with ${esc(formatCurrency(payoutsDueTotal(), 0))} in seller payouts due this week.</p>
              </div>
            </div>
            <div class="insight-row">
              <span class="insight-icon warm">${icon("shield")}</span>
              <div class="insight-copy">
                <strong>Spending controls are doing their job</strong>
                <p>${appState.rules.filter((rule) => rule.enabled).length} approval rules active. ${declined.length} requests declined to date.</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
