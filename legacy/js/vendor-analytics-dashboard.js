(function () {
  "use strict";

  let requestController = null;
  const ranges = [
    { value: "today", label: "Today" },
    { value: "7d", label: "Last 7 days" },
    { value: "30d", label: "Last 30 days" },
    { value: "this_month", label: "This month" }
  ];

  function money(kobo) {
    return window.Jovan.formatMoney(Number(kobo || 0) / 100, "NGN");
  }

  function percentage(basisPoints) {
    if (basisPoints == null || !Number.isFinite(Number(basisPoints))) return null;
    const value = Number(basisPoints) / 100;
    return (value > 0 ? "+" : "") + value.toFixed(1) + "%";
  }

  function escape(value) {
    return window.Jovan.escapeHtml(value);
  }

  function skeleton(range) {
    return '<section class="vendor-analytics" role="status" aria-label="Loading vendor analytics" aria-busy="true" aria-labelledby="analytics-title">' +
      '<div class="vendor-analytics-heading"><div><span class="eyebrow">YOUR BUSINESS, IN FOCUS</span><h2 id="analytics-title">Store analytics</h2><p>Confirmed online orders and store activity, in one place.</p></div>' +
      '<label class="analytics-range-label" for="analytics-range">Date range</label><select id="analytics-range" class="analytics-range">' +
      ranges.map(function (item) { return '<option value="' + item.value + '"' + (item.value === range ? " selected" : "") + '>' + item.label + '</option>'; }).join("") +
      '</select></div><div class="analytics-kpi-grid" aria-hidden="true">' +
      '<div class="analytics-kpi is-loading"></div><div class="analytics-kpi is-loading"></div><div class="analytics-kpi is-loading"></div><div class="analytics-kpi is-loading"></div>' +
      '</div><div class="analytics-section-card analytics-chart-card"><span class="analytics-skeleton-line"></span><span class="analytics-skeleton-chart"></span></div></section>';
  }

  function chartMarkup(days) {
    const entries = Array.isArray(days) ? days : [];
    if (!entries.length) return '<div class="analytics-empty-chart"><strong>No paid orders in this period yet.</strong><span>Your sales trend will appear here after your first online order.</span></div>';
    const max = Math.max.apply(null, entries.map(function (item) { return Number(item.sales_kobo) || 0; }).concat([1]));
    const points = entries.map(function (item, index) {
      const x = entries.length === 1 ? 360 : 18 + index * (684 / (entries.length - 1));
      const y = 158 - (Number(item.sales_kobo) || 0) / max * 138;
      return { x: x, y: y, item: item };
    });
    const line = points.map(function (point, index) { return (index ? "L" : "M") + point.x.toFixed(1) + " " + point.y.toFixed(1); }).join(" ");
    const area = line + " L702 170 L18 170 Z";
    const first = escape(points[0].item.date);
    const last = escape(points[points.length - 1].item.date);
    return '<div class="analytics-chart-wrap"><svg class="analytics-chart" viewBox="0 0 720 190" role="img" aria-label="Daily confirmed sales trend from ' + first + ' to ' + last + '">' +
      '<path class="analytics-chart-grid" d="M18 20H702 M18 65H702 M18 110H702 M18 170H702"/>' +
      '<path class="analytics-chart-area" d="' + area + '"/><path class="analytics-chart-line" d="' + line + '"/>' +
      points.map(function (point) { return '<circle class="analytics-chart-point" cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="3.5"><title>' + escape(point.item.date) + ': ' + escape(money(point.item.sales_kobo)) + '</title></circle>'; }).join("") +
      '</svg><div class="analytics-chart-dates"><span>' + first + '</span><span>' + last + '</span></div></div>';
  }

  function render(root, data, range) {
    const metrics = data.metrics || {};
    const comparison = data.comparison || {};
    const inventory = data.inventory || {};
    const products = Array.isArray(metrics.top_products_by_revenue) ? metrics.top_products_by_revenue : [];
    const alertCount = (inventory.low_stock || []).length + (inventory.products_missing_cost || []).length;
    const cogsMessage = metrics.net_profit_kobo == null
      ? "Add product costs to calculate net profit"
      : money(metrics.net_profit_kobo);
    const missingCosts = Number(inventory.missing_cost_count || 0);

    root.innerHTML = '<section class="vendor-analytics" aria-labelledby="analytics-title">' +
      '<div class="vendor-analytics-heading"><div><span class="eyebrow">YOUR BUSINESS, IN FOCUS</span><h2 id="analytics-title">Store analytics</h2><p>Confirmed online orders and store activity, in one place.</p></div>' +
      '<label class="analytics-range-label" for="analytics-range">Date range</label><select id="analytics-range" class="analytics-range">' +
      ranges.map(function (item) { return '<option value="' + item.value + '"' + (item.value === range ? " selected" : "") + '>' + item.label + '</option>'; }).join("") +
      '</select></div><div class="analytics-kpi-grid"></div><section class="analytics-section-card analytics-chart-card"><div class="analytics-chart-heading"><div><h3>Sales over time</h3><p>Paid online orders only</p></div>' +
      '<span class="analytics-period-label">' + escape((data.range && data.range.from_date) || "") + ' – ' + escape((data.range && data.range.to_date) || "") +
      '</span></div>' + chartMarkup(metrics.sales_by_day) + '</section></section>';
    root.querySelector("#analytics-range").addEventListener("change", function (event) {
      load(root, event.currentTarget.value);
    });

    const kpis = [
      { label: "Gross sales", value: money(metrics.gross_sales_kobo), change: percentage(comparison.gross_sales_bps), note: "vs. the previous period" },
      { label: "Paid orders", value: String(Number(metrics.order_count || 0)), change: percentage(comparison.order_count_bps), note: "vs. the previous period" },
      { label: "Net profit", value: cogsMessage, change: percentage(comparison.net_profit_bps), note: metrics.net_profit_kobo == null ? "Product costs are incomplete" : "after fees and expenses" },
      { label: "Unique visitors", value: String(Number(metrics.visits || 0)), change: null, note: Number(metrics.unique_customers || 0) + " confirmed customers" }
    ];
    const kpiRoot = root.querySelector(".analytics-kpi-grid");
    kpiRoot.innerHTML = kpis.map(function (item) {
      const hasChange = item.change != null;
      const changeClass = hasChange && item.change.charAt(0) === "-" ? " is-down" : " is-up";
      return '<article class="analytics-kpi"><span>' + escape(item.label) + '</span><strong>' + escape(item.value) + '</strong><small>' +
        (hasChange ? '<b class="analytics-change' + changeClass + '">' + escape(item.change) + '</b> ' : "") +
        escape(hasChange || item.label === "Unique visitors" || item.label === "Net profit" && metrics.net_profit_kobo == null
          ? item.note : "No comparable prior-period activity") +
        '</small></article>';
    }).join("");

    const content = root.querySelector(".vendor-analytics");
    content.insertAdjacentHTML("beforeend",
      '<div class="analytics-detail-grid"><section class="analytics-section-card"><div class="analytics-card-heading"><div><h3>Top products</h3><p>Ranked by confirmed sales in this period</p></div><a href="dashboard.html?tab=catalog">Manage products <span aria-hidden="true">↗</span></a></div>' +
      (products.length ? '<ol class="analytics-product-list">' + products.map(function (product) {
        return '<li><span><strong>' + escape(product.name || "Product") + '</strong><small>' + Number(product.units_sold || 0) + ' sold</small></span><b>' + escape(money(product.revenue_kobo)) + '</b></li>';
      }).join("") + '</ol>' : '<p class="analytics-inline-empty">Products with paid sales will appear here.</p>') +
      '</section><section class="analytics-section-card"><div class="analytics-card-heading"><div><h3>Worth a look</h3><p>Actions based on your saved store data</p></div></div>' +
      '<ul class="analytics-alert-list">' +
      (missingCosts ? '<li><span class="analytics-alert-icon" aria-hidden="true">₦</span><span><strong>' + missingCosts + ' product' + (missingCosts === 1 ? " needs a cost price" : "s need cost prices") + '</strong><small>Add costs to see reliable profit figures.</small></span><a href="dashboard.html?tab=analytics">Review</a></li>' : '') +
      ((inventory.low_stock || []).length ? '<li><span class="analytics-alert-icon" aria-hidden="true">!</span><span><strong>' + inventory.low_stock.length + ' low-stock listing' + (inventory.low_stock.length === 1 ? "" : "s") + '</strong><small>Review listings with five or fewer items.</small></span><a href="dashboard.html?tab=catalog">Review</a></li>' : '') +
      (!alertCount ? '<li class="analytics-all-clear"><span aria-hidden="true">✓</span><span><strong>You’re up to date</strong><small>No missing cost prices or low-stock products to flag.</small></span></li>' : '') +
      '</ul></section></div>' +
      '<p class="analytics-data-note">Analytics use confirmed online orders and recorded store activity. They do not include unverified manual orders. Amounts are shown in Nigerian naira.</p>');
  }

  async function load(root, range) {
    if (requestController) requestController.abort();
    requestController = new AbortController();
    const controller = requestController;
    root.innerHTML = skeleton(range);
    const rangeSelect = root.querySelector("#analytics-range");
    rangeSelect.addEventListener("change", function () { load(root, rangeSelect.value); });
    try {
      const supabase = await window.Jovan.getSupabaseClient();
      if (!supabase) throw new Error("Secure sign-in could not be reached. Refresh the page and sign in again.");
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw new Error("Your secure session could not be checked. Sign in again to continue.");
      const session = sessionResult.data && sessionResult.data.session;
      if (!session || !session.access_token) throw new Error("Your session has expired. Sign in again to view private analytics.");
      const response = await fetch("/api/analytics/vendor?range=" + encodeURIComponent(range), {
        headers: { Authorization: "Bearer " + session.access_token },
        signal: controller.signal
      });
      const data = await window.JovanApi.readResponse(response, "Vendor analytics");
      if (controller.signal.aborted || !root.isConnected) return;
      render(root, data, range);
    } catch (error) {
      if (controller.signal.aborted || error.name === "AbortError" || !root.isConnected) return;
      console.error("Could not load vendor analytics:", error);
      root.innerHTML = '<section class="vendor-analytics" aria-labelledby="analytics-title"><div class="vendor-analytics-heading"><div><span class="eyebrow">YOUR BUSINESS, IN FOCUS</span><h2 id="analytics-title">Store analytics</h2><p>We could not load your private analytics right now.</p></div></div><div class="analytics-error" role="alert"><strong>Analytics are unavailable</strong><p>' + escape(error.message || "Try again in a moment.") + '</p><button class="button button-outline" type="button" data-analytics-retry>Try again</button><a href="support.html">Contact support</a></div></section>';
      root.querySelector("[data-analytics-retry]").addEventListener("click", function () { load(root, range); });
    }
  }

  document.addEventListener("jovan:dashboard-panel", function (event) {
    if (!event.detail) return;
    if (event.detail.view !== "analytics" || !event.detail.root) {
      if (requestController) requestController.abort();
      requestController = null;
      return;
    }
    const range = new URLSearchParams(location.search).get("range");
    load(event.detail.root, ranges.some(function (item) { return item.value === range; }) ? range : "30d");
  });
}());
