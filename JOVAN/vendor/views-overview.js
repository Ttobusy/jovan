/* =========================================================
   JOVAN — overview page and shared dashboard charts
   ========================================================= */

function overviewPage() {
  const pending = pendingTransactions();
  const pendingAmount = pendingTotal();
  const spent = monthlySpent();
  const budget = appState.money.monthlyBudget;
  const spentPercent = budget > 0 ? Math.min(100, Math.round((spent / budget) * 100)) : 0;
  const checkedIn = checkedInTeam();
  const onSite = onSiteTeam();
  const balance = moneyParts(appState.money.availableBalance);

  const stats = `
    <div class="stat-grid">
      <article class="stat-card dark reveal" aria-label="Available balance">
        <div class="stat-top">
          <span class="stat-label">Available balance</span>
          <span class="stat-icon">${icon("wallet")}</span>
        </div>
        <div class="stat-value">${balance.sign}${balance.symbol}${balance.whole}<span class="stat-unit">.${balance.decimals}</span></div>
        <div class="stat-bottom">
          <div class="stat-trend-line">
            <span class="trend">${icon("arrowUp")} 8.2%</span>
            <span class="stat-meta"> vs. last month</span>
          </div>
          ${sparkline([55, 48, 61, 58, 69, 64, 77, 73, 84, 92], "#e2b668")}
        </div>
      </article>

      <article class="stat-card reveal" aria-label="Monthly spend">
        <div class="stat-top">
          <span class="stat-label">Spend this month</span>
          <span class="stat-icon">${icon("arrowUpRight")}</span>
        </div>
        <div class="stat-value">${esc(formatCurrency(spent, 0))}</div>
        <div class="stat-progress">
          <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${spentPercent}%"></div></div>
          <div class="stat-progress-labels">
            <span><strong>${spentPercent}%</strong> of budget</span>
            <span>${esc(formatCurrency(budget, 0))} limit</span>
          </div>
        </div>
      </article>

      <article class="stat-card reveal" aria-label="Pending approvals">
        <div class="stat-top">
          <span class="stat-label">Pending approvals</span>
          <span class="stat-icon">${icon("clock")}</span>
        </div>
        <div class="stat-value">${esc(formatCurrency(pendingAmount, 0))}</div>
        <div class="stat-bottom">
          <span class="stat-meta"><strong>${pending.length} ${plural(pending.length, "request")}</strong> awaiting review</span>
          <span class="trend warm">${pending.length ? "Action needed" : "All clear"}</span>
        </div>
      </article>

      <article class="stat-card reveal" aria-label="Team check-in">
        <div class="stat-top">
          <span class="stat-label">Team check-in</span>
          <span class="stat-icon">${icon("users")}</span>
        </div>
        <div class="stat-value">${checkedIn.length}<span class="stat-unit">of ${appState.team.length}</span></div>
        <div class="stat-bottom">
          <div class="mini-avatars">
            ${checkedIn.slice(0, 3).map((member) => avatarMarkup(member.name, "sm")).join("")}
          </div>
          <span class="stat-meta"><strong>${onSite.length}</strong> on site now</span>
        </div>
      </article>
    </div>
  `;

  return `
    <div class="page" id="page-overview">
      ${pageHeaderMarkup({
        eyebrow: formatDateFull() + " · " + currentCompany(),
        title: greeting() + ", <em>" + esc(firstName(currentUserName())) + ".</em>",
        subtitle: "Here's the pulse of " + esc(currentCompany()) + " today — Paystack sales, customers, storefront payouts and the team, all in one place.",
        actions: `
          <button class="btn btn-secondary" type="button" data-action="export-csv">${icon("download")} Export</button>
          <button class="btn btn-primary" type="button" data-action="open-request">${icon("plus")} New request</button>
        `
      })}
      ${stats}

      <section class="commerce-pulse reveal" aria-label="Commerce pulse">
        <div class="commerce-pulse-lead">
          <span class="paystack-logo">P</span>
          <div>
            <strong>Paystack monitoring</strong>
            <span>Money stays in Paystack · all Naira</span>
          </div>
          <button class="link-action" type="button" data-route="commerce">Open commerce ${icon("arrowRight")}</button>
        </div>
        <div class="commerce-pulse-stats">
          <button type="button" data-route="commerce">
            <span>Collected</span>
            <strong>${esc(formatCurrency(paymentVolume(), 0))}</strong>
            <small>${successfulPayments().length} settled payments</small>
          </button>
          <button type="button" data-route="commerce">
            <span>Customers</span>
            <strong>${formatNumber(appState.customers.length)}</strong>
            <small>${openEnquiries().length} open enquiries</small>
          </button>
          <button type="button" data-route="commerce">
            <span>Pending payouts</span>
            <strong>${esc(formatCurrency(transferAmountByStatus("pending") + transferAmountByStatus("review") + transferAmountByStatus("ready"), 0))}</strong>
            <small>${readyTransfers().length} ready to pay</small>
          </button>
          <button type="button" data-route="products">
            <span>Margin alerts</span>
            <strong>${formatNumber(catalogRiskCount())}</strong>
            <small>${catalogRiskCount() ? "Below the 15% floor" : "Catalog is healthy"}</small>
          </button>
        </div>
      </section>

      <div class="overview-grid">
        ${cashflowPanelMarkup("overview", uiState.cashflowRange)}
        ${spendingBreakdownPanel()}
      </div>

      <div class="overview-grid overview-lower">
        ${pendingTransactionsPanel(pending)}
        ${teamCheckinPanel(checkedIn, onSite)}
      </div>
    </div>
  `;
}

/* ---------- cash flow chart ---------- */

function cashflowGeometry(dataset) {
  const width = 720;
  const height = 248;
  const padding = { left: 41, right: 11, top: 13, bottom: 28 };
  const allValues = [...dataset.inflow, ...dataset.outflow];
  const peak = Math.max(...allValues, 1) * 1.08;
  const step = peak > 20000 ? 5000 : peak > 8000 ? 2000 : 1000;
  const max = Math.ceil(peak / step) * step;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const count = dataset.labels.length;
  const xFor = (index) => padding.left + (index / (count - 1)) * innerWidth;
  const yFor = (value) => padding.top + (1 - value / max) * innerHeight;
  const inPoints = dataset.inflow.map((value, index) => [xFor(index), yFor(value)]);
  const outPoints = dataset.outflow.map((value, index) => [xFor(index), yFor(value)]);
  return { width, height, padding, max, count, xFor, yFor, inPoints, outPoints, innerWidth, innerHeight };
}

function smoothPath(points) {
  if (!points.length) return "";
  if (points.length === 1) return "M" + points[0][0] + " " + points[0][1];
  let path = "M" + points[0][0].toFixed(1) + " " + points[0][1].toFixed(1);
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    path += " C" + cp1x.toFixed(1) + " " + cp1y.toFixed(1) + ", " + cp2x.toFixed(1) + " " + cp2y.toFixed(1) + ", " + p2[0].toFixed(1) + " " + p2[1].toFixed(1);
  }
  return path;
}

function cashflowPanelMarkup(context, range) {
  const activeRange = CASHFLOW[range] ? range : "30D";
  const dataset = CASHFLOW[activeRange];
  const geometry = cashflowGeometry(dataset);
  const gradientId = "income-gradient-" + context;
  const inflowTotal = dataset.inflow.reduce((sum, value) => sum + value, 0);
  const outflowTotal = dataset.outflow.reduce((sum, value) => sum + value, 0);
  const areaPath = smoothPath(geometry.inPoints) + " L" + geometry.inPoints[geometry.inPoints.length - 1][0].toFixed(1) + " " + (geometry.height - geometry.padding.bottom) + " L" + geometry.padding.left + " " + (geometry.height - geometry.padding.bottom) + " Z";

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = geometry.max * (1 - fraction);
    const y = geometry.padding.top + geometry.innerHeight * fraction;
    return `
      <line class="grid-line" x1="${geometry.padding.left}" y1="${y.toFixed(1)}" x2="${geometry.width - geometry.padding.right}" y2="${y.toFixed(1)}"></line>
      <text class="axis-label" x="${geometry.padding.left - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${esc(formatCompactCurrency(value))}</text>
    `;
  }).join("");

  const labelIndexes = [0, 2, 4, 6, 8, geometry.count - 1].filter((value, index, array) => value != null && value >= 0 && value < geometry.count && array.indexOf(value) === index);
  const xLabels = labelIndexes.map((index) => {
    const x = geometry.xFor(index);
    const anchor = index === 0 ? "start" : index === geometry.count - 1 ? "end" : "middle";
    return `<text class="axis-label" x="${x.toFixed(1)}" y="${geometry.height - 7}" text-anchor="${anchor}">${esc(dataset.labels[index])}</text>`;
  }).join("");

  const segments = ["7D", "30D", "3M"].map((rangeKey) => {
    return `<button type="button" class="${rangeKey === activeRange ? "active" : ""}" data-action="set-chart-range" data-context="${context}" data-range="${rangeKey}" aria-pressed="${rangeKey === activeRange}">${rangeKey}</button>`;
  }).join("");

  const firstPoint = geometry.inPoints[0];

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Cash flow</h2></div>
          <p class="panel-sub">Storefront revenue in, seller payouts out</p>
        </div>
        <div class="panel-actions">
          <div class="segmented" role="group" aria-label="Cash flow range">${segments}</div>
        </div>
      </div>

      <div class="chart-summary">
        <div>
          <div class="chart-total-label"><span class="legend-dot"></span> Revenue in</div>
          <div class="chart-total-value">${esc(formatCurrency(inflowTotal, 0))}</div>
        </div>
        <div>
          <div class="chart-total-label"><span class="legend-dot out"></span> Payouts out</div>
          <div class="chart-total-value">${esc(formatCurrency(outflowTotal, 0))}</div>
        </div>
      </div>

      <div class="cashflow-wrap">
        <svg class="cashflow-svg" viewBox="0 0 ${geometry.width} ${geometry.height}" role="img" aria-label="Cash flow over ${esc(dataset.title.toLowerCase())}. Revenue in ${esc(formatCurrency(inflowTotal, 0))}, payouts out ${esc(formatCurrency(outflowTotal, 0))}." data-chart-range="${activeRange}">
          <defs>
            <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#e7d4b8" stop-opacity="0.72"></stop>
              <stop offset="100%" stop-color="#fbf3e7" stop-opacity="0.04"></stop>
            </linearGradient>
          </defs>
          ${gridLines}
          ${xLabels}
          <path d="${areaPath}" fill="url(#${gradientId})"></path>
          <path class="inflow-line" d="${smoothPath(geometry.inPoints)}"></path>
          <path class="outflow-line" d="${smoothPath(geometry.outPoints)}"></path>
          <g class="chart-hover">
            <line class="hover-line" x1="${firstPoint[0].toFixed(1)}" y1="${geometry.padding.top}" x2="${firstPoint[0].toFixed(1)}" y2="${geometry.height - geometry.padding.bottom}"></line>
            <circle class="hover-dot" data-dot-in cx="${firstPoint[0].toFixed(1)}" cy="${firstPoint[1].toFixed(1)}" r="4" fill="#6b4028"></circle>
            <circle class="hover-dot" data-dot-out cx="${geometry.outPoints[0][0].toFixed(1)}" cy="${geometry.outPoints[0][1].toFixed(1)}" r="3.5" fill="#d58a4b"></circle>
          </g>
        </svg>
        <div class="chart-tip" aria-hidden="true"></div>
      </div>
    </section>
  `;
}

function setupCashflowCharts() {
  document.querySelectorAll(".cashflow-svg[data-chart-range]").forEach((svg) => {
    const range = svg.getAttribute("data-chart-range") || "30D";
    const dataset = CASHFLOW[range] || CASHFLOW["30D"];
    const geometry = cashflowGeometry(dataset);
    const wrap = svg.closest(".cashflow-wrap");
    if (!wrap) return;
    const tip = wrap.querySelector(".chart-tip");
    const hoverLine = svg.querySelector(".hover-line");
    const dotIn = svg.querySelector("[data-dot-in]");
    const dotOut = svg.querySelector("[data-dot-out]");
    let currentIndex = -1;

    const update = (event) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const pointerX = ((event.clientX - rect.left) / rect.width) * geometry.width;
      const usable = geometry.width - geometry.padding.left - geometry.padding.right;
      const rawIndex = Math.round(((pointerX - geometry.padding.left) / usable) * (geometry.count - 1));
      const index = Math.max(0, Math.min(geometry.count - 1, rawIndex));
      if (index === currentIndex) return;
      currentIndex = index;

      const x = geometry.xFor(index);
      const yIn = geometry.yFor(dataset.inflow[index]);
      const yOut = geometry.yFor(dataset.outflow[index]);
      if (hoverLine) {
        hoverLine.setAttribute("x1", x.toFixed(1));
        hoverLine.setAttribute("x2", x.toFixed(1));
      }
      if (dotIn) {
        dotIn.setAttribute("cx", x.toFixed(1));
        dotIn.setAttribute("cy", yIn.toFixed(1));
      }
      if (dotOut) {
        dotOut.setAttribute("cx", x.toFixed(1));
        dotOut.setAttribute("cy", yOut.toFixed(1));
      }
      svg.classList.add("is-hovering");

      if (tip) {
        tip.innerHTML = `
          <div class="chart-tip-title">${esc(dataset.labels[index])}</div>
          <div class="chart-tip-row"><span><i class="legend-dot"></i> Revenue in</span><strong>${esc(formatCurrency(dataset.inflow[index], 0))}</strong></div>
          <div class="chart-tip-row"><span><i class="legend-dot out"></i> Payouts out</span><strong>${esc(formatCurrency(dataset.outflow[index], 0))}</strong></div>
        `;
        const left = Math.max(66, Math.min(rect.width - 66, (x / geometry.width) * rect.width));
        const top = Math.max(63, Math.min(rect.height - 10, (Math.min(yIn, yOut) / geometry.height) * rect.height));
        tip.style.left = left + "px";
        tip.style.top = top + "px";
        tip.classList.add("visible");
      }
    };

    svg.addEventListener("pointermove", update);
    svg.addEventListener("pointerenter", update);
    svg.addEventListener("pointerleave", () => {
      svg.classList.remove("is-hovering");
      if (tip) tip.classList.remove("visible");
      currentIndex = -1;
    });
  });
}

/* ---------- spending breakdown ---------- */

function spendingBreakdownPanel() {
  const total = monthlySpent();
  const entries = CATEGORY_ORDER
    .map((name) => ({ name, amount: Number(appState.money.categorySpend[name] || 0), color: categoryColor(name) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const top = entries.slice(0, 5);
  const otherAmount = entries.slice(5).reduce((sum, entry) => sum + entry.amount, 0);
  if (otherAmount > 0) top.push({ name: "Everything else", amount: otherAmount, color: "#e9e5dc" });

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = top.map((entry) => {
    const fraction = total > 0 ? entry.amount / total : 0;
    const length = Math.max(0, fraction * circumference - 2);
    const segment = `
      <circle class="donut-segment" cx="80" cy="80" r="${radius}" fill="none" stroke="${entry.color}" stroke-width="16" stroke-dasharray="${length.toFixed(2)} ${(circumference - length).toFixed(2)}" stroke-dashoffset="${(-offset * circumference).toFixed(2)}" stroke-linecap="butt">
        <title>${esc(entry.name)}: ${esc(formatCurrency(entry.amount, 0))}</title>
      </circle>
    `;
    offset += fraction;
    return segment;
  }).join("");

  const legend = top.map((entry) => {
    const percent = total > 0 ? Math.round((entry.amount / total) * 100) : 0;
    return `
      <div class="donut-legend-row">
        <span class="donut-legend-swatch" style="background:${entry.color}"></span>
        <span class="donut-legend-name">${esc(entry.name)}</span>
        <span class="donut-legend-value">${esc(formatCurrency(entry.amount, 0))}</span>
      </div>
    `;
  }).join("");

  const biggest = top[0] || { name: "No spend yet" };

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Spending breakdown</h2></div>
          <p class="panel-sub">Where the month's operating budget is going</p>
        </div>
        <button class="link-action" type="button" data-route="spending">Manage ${icon("arrowRight")}</button>
      </div>

      <div class="donut-layout">
        <div class="donut-wrap">
          <svg class="donut-svg" viewBox="0 0 160 160" role="img" aria-label="Spending by category, totaling ${esc(formatCurrency(total, 0))}">
            <circle cx="80" cy="80" r="${radius}" fill="none" stroke="#f1eee7" stroke-width="16"></circle>
            ${segments}
          </svg>
          <div class="donut-center">
            <strong>${esc(formatCompactCurrency(total))}</strong>
            <span>spent this month</span>
          </div>
        </div>
        <div class="donut-legend">${legend}</div>
      </div>

      <div class="donut-footer">
        <p>Largest category · <strong>${esc(biggest.name)}</strong></p>
        <button class="link-action" type="button" data-route="analytics">View report ${icon("arrowRight")}</button>
      </div>
    </section>
  `;
}

/* ---------- pending transactions panel ---------- */

function merchantMarkup(transaction, size = "") {
  return `<span class="merchant-mark${size ? " " + size : ""}" style="background:${categoryColor(transaction.category)};color:#24342d" aria-hidden="true">${esc(initials(transaction.merchant))}</span>`;
}

function requesterCellMarkup(requester) {
  return `<div class="requester-cell">${avatarMarkup(requester, "sm")}<span>${esc(requester)}</span></div>`;
}

function pendingTransactionsPanel(pending) {
  const visible = pending.slice(0, 4);
  return `
    <section class="panel flush">
      <div class="panel-head">
        <div>
          <div class="panel-title-row">
            <h2 class="panel-title">Pending transactions</h2>
            <span class="count-chip warn">${pending.length}</span>
          </div>
          <p class="panel-sub">A quick yes keeps the marketplace moving</p>
        </div>
        <button class="link-action" type="button" data-route="transactions">View all ${icon("arrowRight")}</button>
      </div>

      ${visible.length ? `
        <div class="table-wrap">
          <table class="data-table" aria-label="Pending transactions">
            <thead>
              <tr>
                <th scope="col">Merchant</th>
                <th scope="col" class="hide-mobile">Category</th>
                <th scope="col" class="hide-mobile">Requested by</th>
                <th scope="col" class="num">Amount</th>
                <th scope="col"><span class="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              ${visible.map((tx) => `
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
                  <td class="num">
                    <span class="amount">${esc(formatCurrency(tx.amount, 2))}</span>
                    <div class="cell-muted">${esc(formatShortDate(tx.createdAt, true))}</div>
                  </td>
                  <td>
                    <div class="row-actions">
                      <button class="row-action decline" type="button" data-action="decline-tx" data-id="${esc(tx.id)}" aria-label="Decline ${esc(tx.merchant)} request">${icon("x")}</button>
                      <button class="row-action approve" type="button" data-action="approve-tx" data-id="${esc(tx.id)}" aria-label="Approve ${esc(tx.merchant)} request">${icon("check")}</button>
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      ` : emptyStateMarkup("You're all caught up", "New spend requests will appear here for approval.")}
    </section>
  `;
}

/* ---------- team check-in panel ---------- */

function overviewTeamMembers() {
  const away = appState.team.find((member) => member.status === "out");
  const present = checkedInTeam().filter((member) => member.id !== "maya").slice(0, 3);
  return [...present, away].filter(Boolean).slice(0, 4);
}

function teamCheckinPanel(checkedIn, onSite) {
  const people = overviewTeamMembers();
  const checkedCount = checkedIn.length;
  const total = appState.team.length;
  return `
    <section class="panel team-panel">
      <div class="panel-head">
        <div>
          <div class="panel-title-row"><h2 class="panel-title">Team check-in</h2></div>
          <p class="panel-sub">Who's in and where they're working</p>
        </div>
        <button class="link-action" type="button" data-route="team">Manage ${icon("arrowRight")}</button>
      </div>

      <div class="team-summary">
        ${avatarStackMarkup(checkedIn, 3)}
        <div class="team-summary-copy">
          <strong>${checkedCount} of ${total} checked in</strong>
          <span><span class="live-dot"></span> ${onSite.length} on site · ${checkedIn.length - onSite.length} remote</span>
        </div>
        <button class="btn btn-soft btn-sm" type="button" data-action="open-kiosk">${icon("userCheck")} Check in</button>
      </div>

      <div class="team-list">
        ${people.map((member) => {
          const info = statusInfo(member);
          const isAway = member.status === "out";
          return `
            <div class="team-row">
              ${avatarMarkup(member.name, "md")}
              <div class="team-row-info">
                <div class="team-row-name">${esc(member.name)}</div>
                <div class="team-row-sub">
                  <span class="roster-status ${info.className}">${info.label}</span>
                  <span>·</span>
                  <span>${esc(member.role)}</span>
                </div>
              </div>
              <span class="team-row-time">${isAway ? "Not in" : esc(formatTime(member.checkinAt))}</span>
              <button class="team-row-action" type="button" data-action="toggle-member" data-id="${esc(member.id)}">${isAway ? "Check in" : "Check out"}</button>
            </div>
          `;
        }).join("")}
      </div>

      <div class="team-panel-footer">
        <button class="link-action" type="button" data-action="open-kiosk">Open check-in board ${icon("arrowRight")}</button>
      </div>
    </section>
  `;
}
