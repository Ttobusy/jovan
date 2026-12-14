(function () {
  "use strict";
  const money = window.JovanMoney;

  function escape(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }
  function formatMoney(kobo) {
    return kobo == null ? "Incomplete" : money.formatKobo(Number(kobo));
  }
  async function accessToken() {
    const client = await window.Jovan.getSupabaseClient();
    if (!client) throw new Error("The account service is unavailable. Reconnect and try again.");
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    if (!result.data.session) throw new Error("Sign in to your vendor account to load business analytics.");
    return result.data.session.access_token;
  }
  async function api(url, options) {
    const token = await accessToken();
    const response = await fetch(url, Object.assign({
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      cache: "no-store",
    }, options || {}));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Analytics request failed.");
    return data;
  }
  function percent(value) {
    return value == null ? "—" : (Number(value) / 100).toFixed(1) + "%";
  }
  function change(value) {
    if (value == null) return "No prior-period baseline";
    if (value === 0) return "No change vs previous period";
    return (value > 0 ? "+" : "") + (Number(value) / 100).toFixed(1) + "% vs previous period";
  }
  function chart(points) {
    if (!points.length) return '<p class="analytics-empty">Paid sales will appear here after your first online order.</p>';
    const max = Math.max.apply(null, points.map(function (item) { return Number(item.sales_kobo); }).concat([1]));
    const bars = points.slice(-14).map(function (item, index, list) {
      const height = Math.max(3, Math.round(Number(item.sales_kobo) / max * 100));
      const gap = 4;
      const width = Math.max(8, Math.floor((1000 - gap * (list.length - 1)) / list.length));
      const x = index * (width + gap);
      return '<rect x="' + x + '" y="' + (110 - height) + '" width="' + width + '" height="' + height + '" rx="4"><title>' +
        escape(item.date) + ": " + escape(formatMoney(item.sales_kobo)) + '</title></rect>';
    }).join("");
    return '<svg class="analytics-bars" viewBox="0 0 1000 120" role="img" aria-label="Daily gross sales bar chart">' + bars + '</svg>';
  }
  function render(root, data, range) {
    const metrics = data.metrics;
    const inventory = data.inventory;
    const products = metrics.top_products_by_profit.length
      ? metrics.top_products_by_profit
      : metrics.top_products_by_revenue;
    const stages = [
      ["Store visits", metrics.funnel.store_visit],
      ["Product views", metrics.funnel.product_view],
      ["Add to cart", metrics.funnel.add_to_cart],
      ["Checkout started", metrics.funnel.checkout_started],
      ["Verified paid orders", metrics.funnel.order_paid],
    ];
    const trafficRows = Object.keys(metrics.traffic_sources).map(function (source) {
      return '<div><dt>' + escape(source) + '</dt><dd>' + escape(metrics.traffic_sources[source]) + '</dd></div>';
    }).join("");
    root.innerHTML =     '<div class="analytics-heading"><div><span class="eyebrow">YOUR BUSINESS, IN REAL NUMBERS</span><h2>Sales &amp; profitability</h2><p>Only completed Paystack orders and recorded expenses are included. All dates use Africa/Lagos.</p></div><div class="analytics-actions"><label>Reporting period<select id="analytics-period"><option value="today">Today</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="this_month">This month</option><option value="custom">Custom dates</option></select></label><button class="button button-outline" id="analytics-print" type="button">Print report</button></div></div><form id="analytics-custom-range" class="analytics-custom-range"' + (range.preset === "custom" ? "" : ' hidden') + '><label>From<input type="date" name="from" required value="' + escape(range.from_date) + '"></label><label>To<input type="date" name="to" required value="' + escape(range.to_date) + '"></label><button class="button button-outline" type="submit">Apply dates</button></form>' +
      '<div class="analytics-kpis"><article title="Gross sales are the sum of item totals for paid, non-cancelled Paystack orders, before discounts and refunds."><span>Gross sales</span><strong>' + escape(formatMoney(metrics.gross_sales_kobo)) + '</strong><small>Before refunds and discounts</small><small>' + escape(change(data.comparison.gross_sales_bps)) + '</small></article><article title="Count of verified, paid, non-cancelled Paystack orders in the selected period."><span>Paid orders</span><strong>' + escape(metrics.order_count) + '</strong><small>' + escape(metrics.units_sold) + ' units sold</small><small>' + escape(change(data.comparison.order_count_bps)) + '</small></article><article title="Net profit is gross profit minus commission after refunds, provider fees, vendor-paid delivery, and recorded vendor expenses. Missing costs make this figure incomplete."><span>Net profit</span><strong>' + escape(formatMoney(metrics.net_profit_kobo)) + '</strong><small>' + (metrics.net_profit_complete ? "After known costs and expenses" : "Incomplete — add missing product costs") + '</small><small>' + escape(change(data.comparison.net_profit_bps)) + '</small></article><article title="Gross margin is gross profit divided by net revenue after discounts and refunds."><span>Gross margin</span><strong>' + escape(percent(metrics.gross_margin_bps)) + '</strong><small>Gross profit ÷ net revenue</small></article></div>' +
      '<div class="analytics-grid"><section class="analytics-card analytics-chart-card"><div class="analytics-card-heading"><div><h3>Daily sales</h3><p>Paid item totals, before refunds</p></div><span>' + escape(range.from_date) + ' – ' + escape(range.to_date) + '</span></div>' + chart(metrics.sales_by_day) + '</section>' +
      '<section class="analytics-card"><div class="analytics-card-heading"><div><h3>Store performance</h3><p>Tracked only after visitor consent</p></div></div><dl class="analytics-stats"><div><dt title="Unique consented visitors who generated a store_visit event in this period.">Store visits</dt><dd>' + escape(metrics.visits) + '</dd></div><div><dt title="Unique visitors with an order_paid event divided by unique store visitors.">Conversion</dt><dd>' + escape(percent(metrics.conversion_bps)) + '</dd></div><div><dt title="Gross paid item sales divided by paid order count.">Average order</dt><dd>' + escape(formatMoney(metrics.average_order_value_kobo)) + '</dd></div><div><dt title="Unique customers with more than one paid order divided by unique paying customers.">Repeat customers</dt><dd>' + escape(percent(metrics.repeat_customer_rate_bps)) + '</dd></div><div><dt title="Recorded refunds divided by gross paid item sales.">Refund rate</dt><dd>' + escape(percent(metrics.refund_rate_bps)) + '</dd></div><div><dt title="Observed paid item sales divided by unique paying customers; historical average, not a forecast.">Customer lifetime value</dt><dd>' + escape(formatMoney(metrics.customer_lifetime_value_kobo)) + '</dd></div></dl></section>' +
      '<section class="analytics-card"><div class="analytics-card-heading"><div><h3>' + (metrics.cogs_complete ? "Product profit" : "Costs need your attention") + '</h3><p>' + (inventory.missing_cost_count ? inventory.missing_cost_count + ' current listings have no cost price; historic order costs stay incomplete.' : "Top products ranked by recorded profit") + '</p></div></div>' +
      (inventory.missing_cost_count ? '<form id="analytics-cost-form" class="analytics-cost-form"><label>Product<select name="product" required>' + inventory.products_missing_cost.map(function (item) { return '<option value="' + escape(item.store_id + "|" + item.product_id) + '">' + escape(item.name) + '</option>'; }).join("") + '</select></label><label>Cost per unit (₦)<input name="cost" required inputmode="decimal" placeholder="e.g. 2500"></label><button class="button button-primary" type="submit">Save cost</button></form><p class="analytics-note">New cost prices will be snapshotted for future orders only; past purchases are never rewritten.</p>' : "") +
      '<div class="analytics-table-wrap"><table><thead><tr><th>Product</th><th>Units</th><th>Sales</th><th>Profit</th></tr></thead><tbody>' + (products.length ? products.map(function (item) { return '<tr><td>' + escape(item.name) + '</td><td>' + escape(item.units_sold) + '</td><td>' + escape(formatMoney(item.revenue_kobo)) + '</td><td>' + escape(formatMoney(item.profit_kobo)) + '</td></tr>'; }).join("") : '<tr><td colspan="4">No paid product sales for this period yet.</td></tr>') + '</tbody></table></div></section>' +
      '<section class="analytics-card"><h3>Products to review</h3><p>Bottom performers in this date range. Profit ranks are shown only when purchase costs are complete.</p><div class="analytics-table-wrap"><table><thead><tr><th>By revenue</th><th>Sales</th></tr></thead><tbody>' + (metrics.bottom_products_by_revenue.length ? metrics.bottom_products_by_revenue.map(function (item) { return '<tr><td>' + escape(item.name) + '</td><td>' + escape(formatMoney(item.revenue_kobo)) + '</td></tr>'; }).join("") : '<tr><td colspan="2">No paid product sales.</td></tr>') + '</tbody></table></div><div class="analytics-table-wrap"><table><thead><tr><th>By profit</th><th>Profit</th></tr></thead><tbody>' + (metrics.bottom_products_by_profit.length ? metrics.bottom_products_by_profit.map(function (item) { return '<tr><td>' + escape(item.name) + '</td><td>' + escape(formatMoney(item.profit_kobo)) + '</td></tr>'; }).join("") : '<tr><td colspan="2">Profit ranking unavailable until costs are complete.</td></tr>') + '</tbody></table></div></section>' +
      '<section class="analytics-card"><h3>Store funnel</h3><p>Unique visitors by step; consented events only.</p><div class="analytics-table-wrap"><table><thead><tr><th>Step</th><th>Visitors</th><th>Drop-off</th></tr></thead><tbody>' + stages.map(function (stage, index) {
        const previous = index ? stages[index - 1][1] : null;
        const drop = previous > 0 && stage[1] <= previous
          ? Math.round((previous - stage[1]) / previous * 100) + "%"
          : previous > 0 ? "Event data incomplete" : "—";
        return '<tr><td>' + escape(stage[0]) + '</td><td>' + escape(stage[1]) + '</td><td>' + escape(drop) + '</td></tr>';
      }).join("") + '</tbody></table></div></section>' +
      '<section class="analytics-card"><h3>Traffic sources</h3><p>Store visits attributed to consented referrer or campaign data.</p><dl class="analytics-stats">' + (trafficRows || '<div><dt>No traffic yet</dt><dd>—</dd></div>') + '</dl></section>' +
      '<section class="analytics-card"><h3>Inventory signals</h3><p>Low stock is 5 units or fewer. Dead stock means no sales in this selected date range.</p><div class="analytics-table-wrap"><table><thead><tr><th>Listing</th><th>Stock</th><th>Signal</th></tr></thead><tbody>' +
        inventory.low_stock.concat(inventory.dead_stock).map(function (item) {
          return '<tr><td>' + escape(item.name) + '</td><td>' + escape(item.stock == null ? "Not tracked" : item.stock) + '</td><td>' + (item.stock != null && item.stock <= 5 ? "Low stock" : "No sales in range") + '</td></tr>';
        }).join("") + (inventory.low_stock.length || inventory.dead_stock.length ? "" : '<tr><td colspan="3">No low-stock or no-sales listings in this period.</td></tr>') + '</tbody></table></div></section>' +
      '<section class="analytics-card"><div class="analytics-card-heading"><div><h3>Log a business expense</h3><p>Expenses reduce your net profit for the chosen period.</p></div></div><form id="analytics-expense-form" class="analytics-expense-form"><label>Amount (₦)<input name="amount" required inputmode="decimal" placeholder="e.g. 5000"></label><label>Category<select name="category"><option value="packaging">Packaging</option><option value="advertising">Advertising</option><option value="rent">Rent</option><option value="transport">Transport</option><option value="materials">Materials</option><option value="utilities">Utilities</option><option value="other">Other</option></select></label><label>Date<input name="date" type="date" required></label><label>Note<input name="note" maxlength="500" placeholder="Optional"></label><button class="button button-primary" type="submit">Record expense</button></form></section></div><p class="analytics-disclaimer">Manual-transfer orders and browser-only records are not included because JOVAN cannot verify their payment. Missing costs are not treated as zero.</p>';
    const picker = root.querySelector("#analytics-period");
    picker.value = range.preset;
    const customRange = root.querySelector("#analytics-custom-range");
    picker.addEventListener("change", function () {
      if (picker.value === "custom") {
        customRange.hidden = false;
        return;
      }
      load(root, picker.value);
    });
    customRange.addEventListener("submit", function (event) {
      event.preventDefault();
      load(root, "custom", { from: customRange.elements.from.value, to: customRange.elements.to.value });
    });
    root.querySelector("#analytics-print").addEventListener("click", function () { window.print(); });
    root.querySelector("#analytics-expense-form").addEventListener("submit", function (event) { saveExpense(event, root); });
    const costForm = root.querySelector("#analytics-cost-form");
    if (costForm) costForm.addEventListener("submit", function (event) { saveCost(event, root); });
  }
  function reloadCurrent(root) {
    const picker = root.querySelector("#analytics-period");
    const dates = picker.value === "custom"
      ? { from: root.querySelector("#analytics-custom-range").elements.from.value, to: root.querySelector("#analytics-custom-range").elements.to.value }
      : null;
    load(root, picker.value, dates);
  }
  async function load(root, preset, dates) {
    root.innerHTML = '<div class="analytics-loading" role="status">Loading verified sales and expenses…</div>';
    try {
      const query = new URLSearchParams({ range: preset });
      if (dates) { query.set("from", dates.from); query.set("to", dates.to); }
      const data = await api("/api/analytics/vendor?" + query.toString());
      render(root, data, data.range);
    } catch (error) {
      root.innerHTML = '<div class="analytics-error" role="alert"><h2>Analytics are unavailable</h2><p>' + escape(error.message) + '</p><button class="button button-primary" id="analytics-retry" type="button">Retry</button></div>';
      root.querySelector("#analytics-retry").addEventListener("click", function () { load(root, preset, dates); });
    }
  }
  async function saveExpense(event, root) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const amount = money.toKobo(form.elements.amount.value);
      await api("/api/analytics/expenses", { method: "POST", body: JSON.stringify({
        amount_kobo: amount, category: form.elements.category.value,
        incurred_on: form.elements.date.value, note: form.elements.note.value,
      }) });
      reloadCurrent(root);
      window.Jovan.toast("Expense recorded.");
    } catch (error) {
      window.Jovan.toast(error.message, true);
      button.disabled = false;
    }
  }
  async function saveCost(event, root) {
    event.preventDefault();
    const form = event.currentTarget;
    const [storeId, productId] = form.elements.product.value.split("|");
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await api("/api/analytics/costs", { method: "POST", body: JSON.stringify({
        store_id: storeId, product_id: productId, cost_kobo: money.toKobo(form.elements.cost.value),
      }) });
      reloadCurrent(root);
      window.Jovan.toast("Future order cost snapshots will use this cost.");
    } catch (error) {
      window.Jovan.toast(error.message, true);
      button.disabled = false;
    }
  }
  document.addEventListener("jovan:dashboard-panel", function (event) {
    if (event.detail.view === "analytics") load(event.detail.root, "30d");
  });
}());
