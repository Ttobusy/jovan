"use strict";

const { roundRatio } = require("./money");

const ANALYTICS_TIME_ZONE = "Africa/Lagos";

function kobo(value) {
  const number = Number(value || 0);
  if (!Number.isSafeInteger(number)) throw new Error("Analytics encountered an unsafe kobo amount.");
  return number;
}

function addKobo(left, right) {
  const result = left + right;
  if (!Number.isSafeInteger(result)) throw new Error("Analytics total exceeds the safe integer range.");
  return result;
}

function commissionAfterRefund(order) {
  const commission = kobo(order.commission_kobo);
  const amount = kobo(order.amount_kobo);
  const refund = kobo(order.refund_amount_kobo || (order.payment_status === "refunded" ? amount : 0));
  if (!refund || !amount) return commission;
  return Math.max(0, commission - roundRatio(commission * refund, amount));
}

function nigeriaLocalDay(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: ANALYTICS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const values = {};
  parts.forEach(function (part) { values[part.type] = part.value; });
  return values.year + "-" + values.month + "-" + values.day;
}

function orderItems(order) {
  return Array.isArray(order.items) ? order.items : [];
}

function validPaidOrder(order) {
  return ["paid", "refunded", "refund_pending"].includes(order.payment_status) && !order.cancelled_at;
}

function sumOrderItems(items, selector) {
  return items.reduce(function (sum, item) {
    const amount = kobo(selector(item));
    return sum + amount;
  }, 0);
}

function paidProductTotal(order) {
  return sumOrderItems(orderItems(order), function (item) {
    const total = item.line_total_kobo != null
      ? item.line_total_kobo
      : kobo(item.unit_price_kobo) * Number(item.quantity || 0);
    if (!Number.isSafeInteger(Number(total))) throw new Error("Analytics encountered an unsafe item total.");
    return total;
  });
}

function groupByDay(orders) {
  const days = new Map();
  orders.forEach(function (order) {
    const day = nigeriaLocalDay(order.paid_at || order.created_at);
    days.set(day, addKobo(days.get(day) || 0, paidProductTotal(order)));
  });
  return Array.from(days.entries()).sort(function (a, b) { return a[0].localeCompare(b[0]); })
    .map(function (item) { return { date: item[0], sales_kobo: item[1] }; });
}

function groupByPeriod(orders, period) {
  const grouped = new Map();
  orders.forEach(function (order) {
    const day = nigeriaLocalDay(order.paid_at || order.created_at);
    const date = new Date(day + "T00:00:00Z");
    let key = day.slice(0, 7);
    if (period === "week") {
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
      key = date.toISOString().slice(0, 10);
    }
    grouped.set(key, addKobo(grouped.get(key) || 0, paidProductTotal(order)));
  });
  return Array.from(grouped.entries()).sort(function (a, b) { return a[0].localeCompare(b[0]); })
    .map(function (item) { return { period: item[0], sales_kobo: item[1] }; });
}

function productMetrics(orders) {
  const products = new Map();
  orders.forEach(function (order) {
    const orderSales = paidProductTotal(order);
    const orderRefund = kobo(order.refund_amount_kobo || (order.payment_status === "refunded" ? order.amount_kobo : 0));
    const allocatable = {
      discount: kobo(order.discount_kobo),
      refund: orderRefund,
      commission: kobo(order.commission_kobo),
      gateway: kobo(order.provider_fee_kobo),
      delivery: kobo(order.delivery_cost_vendor_kobo),
    };
    orderItems(order).forEach(function (item) {
      const productId = String(item.product_id || "unknown");
      const storeId = String(order.store_id || "");
      const key = storeId + ":" + productId;
      const current = products.get(key) || {
        product_id: productId,
        store_id: storeId,
        name: String(item.name || "Product"),
        revenue_kobo: 0,
        units_sold: 0,
        cogs_known_kobo: 0,
        cost_complete: true,
        profit_kobo: 0,
      };
      const quantity = Number(item.quantity || 0);
      if (!Number.isSafeInteger(quantity) || quantity < 0) throw new Error("Analytics encountered an invalid order quantity.");
      const revenue = item.line_total_kobo != null
        ? kobo(item.line_total_kobo)
        : kobo(item.unit_price_kobo) * quantity;
      current.revenue_kobo += revenue;
      current.units_sold += quantity;
      const allocatedDiscount = orderSales ? roundRatio(allocatable.discount * revenue, orderSales) : 0;
      const allocatedRefund = orderSales ? roundRatio(allocatable.refund * revenue, orderSales) : 0;
      const allocatedCommission = orderSales ? roundRatio(commissionAfterRefund(order) * revenue, orderSales) : 0;
      const allocatedGateway = orderSales ? roundRatio(allocatable.gateway * revenue, orderSales) : 0;
      const allocatedDelivery = orderSales ? roundRatio(allocatable.delivery * revenue, orderSales) : 0;
      current.net_revenue_kobo = (current.net_revenue_kobo || 0) + revenue - allocatedDiscount - allocatedRefund;
      current.commission_kobo = (current.commission_kobo || 0) + allocatedCommission;
      current.gateway_fee_kobo = (current.gateway_fee_kobo || 0) + allocatedGateway;
      current.delivery_cost_vendor_kobo = (current.delivery_cost_vendor_kobo || 0) + allocatedDelivery;
      if (item.cost_at_purchase_kobo == null || !Number.isSafeInteger(Number(item.cost_at_purchase_kobo))) {
        current.cost_complete = false;
      } else {
        current.cogs_known_kobo += Number(item.cost_at_purchase_kobo) * quantity;
      }
      allocatable.discount -= allocatedDiscount;
      allocatable.refund -= allocatedRefund;
      allocatable.commission -= allocatedCommission;
      allocatable.gateway -= allocatedGateway;
      allocatable.delivery -= allocatedDelivery;
      products.set(key, current);
    });
  });
  return Array.from(products.values()).map(function (item) {
    item.profit_kobo = item.cost_complete
      ? item.net_revenue_kobo - item.cogs_known_kobo - item.commission_kobo - item.gateway_fee_kobo - item.delivery_cost_vendor_kobo
      : null;
    return item;
  });
}

// Financial totals use integer kobo: net revenue = item sales - discounts - refunds;
// gross profit = net revenue - snapshotted COGS; net profit also deducts commissions,
// provider fees, vendor-paid delivery, and logged expenses. Missing COGS stays incomplete.
function calculateVendorMetrics(input) {
  const orders = (input.orders || []).filter(validPaidOrder);
  const events = input.events || [];
  const expenses = (input.expenses || []).filter(function (expense) { return !expense.voided_at; });
  const salesKobo = orders.reduce(function (sum, order) { return addKobo(sum, paidProductTotal(order)); }, 0);
  const discountKobo = orders.reduce(function (sum, order) { return addKobo(sum, kobo(order.discount_kobo)); }, 0);
  const refundKobo = orders.reduce(function (sum, order) {
    return addKobo(sum, kobo(order.refund_amount_kobo || (order.payment_status === "refunded" ? order.amount_kobo : 0)));
  }, 0);
  const netRevenueKobo = salesKobo - discountKobo - refundKobo;
  let cogsKnownKobo = 0;
  let hasMissingCost = false;
  let unitsSold = 0;
  orders.forEach(function (order) {
    orderItems(order).forEach(function (item) {
      const quantity = Number(item.quantity || 0);
      unitsSold += quantity;
      if (item.cost_at_purchase_kobo == null || !Number.isSafeInteger(Number(item.cost_at_purchase_kobo))) {
        hasMissingCost = true;
      } else {
        cogsKnownKobo = addKobo(cogsKnownKobo, Number(item.cost_at_purchase_kobo) * quantity);
      }
    });
  });
  const expensesKobo = expenses.reduce(function (sum, expense) { return addKobo(sum, kobo(expense.amount_kobo)); }, 0);
  const commissionKobo = orders.reduce(function (sum, order) { return addKobo(sum, commissionAfterRefund(order)); }, 0);
  const gatewayFeeKobo = orders.reduce(function (sum, order) { return addKobo(sum, kobo(order.provider_fee_kobo)); }, 0);
  const deliveryCostKobo = orders.reduce(function (sum, order) { return addKobo(sum, kobo(order.delivery_cost_vendor_kobo)); }, 0);
  const grossProfitKobo = hasMissingCost ? null : netRevenueKobo - cogsKnownKobo;
  const netProfitKobo = grossProfitKobo == null
    ? null
    : grossProfitKobo - commissionKobo - gatewayFeeKobo - deliveryCostKobo - expensesKobo;
  const customers = new Map();
  orders.forEach(function (order) {
    if (order.customer_id) customers.set(order.customer_id, addKobo(customers.get(order.customer_id) || 0, 1));
  });
  const repeatCustomers = Array.from(customers.values()).filter(function (count) { return count > 1; }).length;
  const visits = new Set(events.filter(function (event) { return event.event_type === "store_visit"; }).map(function (event) { return event.visitor_key; }));
  const funnel = {};
  ["store_visit", "product_view", "add_to_cart", "checkout_started"].forEach(function (type) {
    funnel[type] = new Set(events.filter(function (event) { return event.event_type === type; }).map(function (event) { return event.visitor_key; })).size;
  });
  const orderPaidVisitors = new Set(events.filter(function (event) { return event.event_type === "order_paid"; }).map(function (event) { return event.visitor_key; }));
  funnel.order_paid = orderPaidVisitors.size;
  const bySource = {};
  events.filter(function (event) { return event.event_type === "store_visit"; }).forEach(function (event) {
    const source = String(event.source || "direct");
    bySource[source] = (bySource[source] || 0) + 1;
  });
  const products = productMetrics(orders);
  const missingCostProducts = new Set();
  orders.forEach(function (order) {
    orderItems(order).forEach(function (item) {
      if (item.cost_at_purchase_kobo == null) missingCostProducts.add(String(order.store_id || "") + ":" + String(item.product_id || "unknown"));
    });
  });
  const averageOrderKobo = orders.length ? roundRatio(salesKobo, orders.length) : null;
  const uniqueVisitors = visits.size;
  const repeatCustomerRateBps = customers.size ? roundRatio(repeatCustomers * 10000, customers.size) : null;
  const marginBps = netRevenueKobo > 0 && grossProfitKobo != null
    ? roundRatio(grossProfitKobo * 10000, netRevenueKobo) : null;
  const ltvKobo = customers.size ? roundRatio(salesKobo, customers.size) : null;
  return {
    currency: "NGN",
    time_zone: ANALYTICS_TIME_ZONE,
    gross_sales_kobo: salesKobo,
    discount_kobo: discountKobo,
    refunds_kobo: refundKobo,
    net_revenue_kobo: netRevenueKobo,
    cogs_known_kobo: cogsKnownKobo,
    cogs_complete: !hasMissingCost,
    gross_profit_kobo: grossProfitKobo,
    gross_margin_bps: marginBps,
    net_profit_kobo: netProfitKobo,
    net_profit_complete: !hasMissingCost,
    commission_kobo: commissionKobo,
    gateway_fee_kobo: gatewayFeeKobo,
    delivery_cost_vendor_kobo: deliveryCostKobo,
    expenses_kobo: expensesKobo,
    order_count: orders.length,
    units_sold: unitsSold,
    average_order_value_kobo: averageOrderKobo,
    conversion_bps: uniqueVisitors ? roundRatio(orderPaidVisitors.size * 10000, uniqueVisitors) : null,
    visits: uniqueVisitors,
    unique_customers: customers.size,
    repeat_customer_rate_bps: repeatCustomerRateBps,
    customer_lifetime_value_kobo: ltvKobo,
    refund_rate_bps: salesKobo ? roundRatio(refundKobo * 10000, salesKobo) : null,
    missing_cost_product_count: missingCostProducts.size,
    products: products,
    top_products_by_revenue: products.slice().sort(function (a, b) { return b.revenue_kobo - a.revenue_kobo; }).slice(0, 5),
    bottom_products_by_revenue: products.slice().sort(function (a, b) { return a.revenue_kobo - b.revenue_kobo; }).slice(0, 5),
    top_products_by_profit: products.filter(function (product) { return product.profit_kobo != null; })
      .sort(function (a, b) { return b.profit_kobo - a.profit_kobo; }).slice(0, 5),
    bottom_products_by_profit: products.filter(function (product) { return product.profit_kobo != null; })
      .sort(function (a, b) { return a.profit_kobo - b.profit_kobo; }).slice(0, 5),
    sales_by_day: groupByDay(orders),
    sales_by_week: groupByPeriod(orders, "week"),
    sales_by_month: groupByPeriod(orders, "month"),
    traffic_sources: bySource,
    funnel: funnel,
  };
}

function percentChange(current, previous) {
  if (previous === 0) return current === 0 ? 0 : null;
  return roundRatio((current - previous) * 10000, Math.abs(previous));
}

module.exports = {
  ANALYTICS_TIME_ZONE,
  calculateVendorMetrics,
  percentChange,
};
