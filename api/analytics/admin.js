"use strict";

const {
  authenticatedUser,
  createAdminClient,
  fail,
  originAllowed,
  send,
} = require("../../lib/payments");
const { resolveRange } = require("../../lib/analytics-range");
const { fetchRows } = require("./vendor");
const { roundRatio } = require("../../lib/money");

function sum(rows, selector) {
  return rows.reduce(function (total, row) {
    const value = Number(selector(row) || 0);
    if (!Number.isSafeInteger(value)) throw new Error("Admin analytics encountered an unsafe kobo amount.");
    return total + value;
  }, 0);
}

function addTo(map, key, value) {
  map.set(key, (map.get(key) || 0) + value);
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Use GET to load platform analytics." });
  if (!originAllowed(req)) return send(res, 403, { error: "This site is not allowed to access platform analytics." });
  try {
    await authenticatedUser(req, ["admin"]);
    const range = resolveRange(req.query || {});
    const admin = createAdminClient();
    const sixMonthsAgo = new Date(Date.now() - 183 * 86400000).toISOString();
    const [ledger, orders, lifecycle, plans, platformCosts, aiEvents, stores, reconciledOrders, payouts, allLedger] = await Promise.all([
      fetchRows(function () { return admin.from("jovan_financial_ledger")
        .select("source_key,source_type,vendor_id,order_id,amount_kobo,occurred_at")
        .gte("occurred_at", range.from).lt("occurred_at", range.to).order("occurred_at", { ascending: true }); }),
      fetchRows(function () { return admin.from("jovan_payment_orders")
        .select("id,vendor_id,store_id,amount_kobo,payment_status,paid_at,created_at")
        .in("payment_status", ["paid", "refunded", "refund_pending"])
        .gte("paid_at", range.from).lt("paid_at", range.to).order("paid_at", { ascending: true }); }),
      fetchRows(function () { return admin.from("jovan_vendor_lifecycle")
        .select("vendor_id,signed_up_at,first_store_at,first_product_at,first_sale_at,store_deleted_at,category,city")
        .gte("signed_up_at", range.from).lt("signed_up_at", range.to); }),
      fetchRows(function () { return admin.from("jovan_vendor_payment_plans").select("vendor_id,tier,expires_at"); }),
      fetchRows(function () { return admin.from("jovan_platform_costs")
        .select("id,amount_kobo,category,incurred_on,voided_at")
        .is("voided_at", null).gte("incurred_on", range.from_date).lte("incurred_on", range.to_date); }),
      fetchRows(function () { return admin.from("jovan_ai_studio_events")
        .select("request_id,vendor_id,action,status,cost_usd,cost_ngn_kobo,completed_at")
        .eq("status", "completed").gte("completed_at", range.from).lt("completed_at", range.to); }),
      fetchRows(function () { return admin.from("jovan_public_stores").select("store_id,store_category"); }),
      fetchRows(function () { return admin.from("jovan_payment_orders")
        .select("id,vendor_id,amount_kobo,commission_kobo,provider_fee_kobo,refund_amount_kobo,payment_status")
        .in("payment_status", ["paid", "refunded", "refund_pending"]); }),
      fetchRows(function () { return admin.from("jovan_vendor_payouts").select("reference,amount_kobo,status").eq("status", "paid"); }),
      fetchRows(function () { return admin.from("jovan_financial_ledger")
        .select("source_key,source_type,vendor_id,order_id,amount_kobo"); }),
    ]);

    const sumType = function (type) { return sum(ledger.filter(function (row) { return row.source_type === type; }), function (row) { return row.amount_kobo; }); };
    const gmvKobo = sumType("sale");
    const commissionKobo = sumType("commission");
    const subscriptionKobo = sumType("subscription_revenue");
    const passedThroughFeesKobo = -sumType("gateway_fee");
    const platformCostKobo = -sumType("platform_cost") - sumType("ai_cost");
    const aiCostMissing = aiEvents.filter(function (event) { return event.cost_ngn_kobo == null; }).length;
    const revenueKobo = commissionKobo + subscriptionKobo;
    const platformProfitKobo = aiCostMissing ? null : revenueKobo - platformCostKobo;
    const activeVendorIds = new Set(orders.map(function (order) { return order.vendor_id; }).filter(Boolean));
    const newSalesVendors = lifecycle.filter(function (vendor) { return vendor.first_sale_at; }).length;
    const firstProductVendors = lifecycle.filter(function (vendor) { return vendor.first_product_at; }).length;
    const signupCount = lifecycle.length;
    const vendorPlans = new Map(plans.map(function (plan) { return [plan.vendor_id, plan.tier]; }));
    const vendorContribution = new Map();
    ledger.forEach(function (row) {
      if (!row.vendor_id || !["commission", "ai_cost"].includes(row.source_type)) return;
      const current = vendorContribution.get(row.vendor_id) || { commission_kobo: 0, ai_cost_kobo: 0 };
      if (row.source_type === "commission") current.commission_kobo += Number(row.amount_kobo);
      if (row.source_type === "ai_cost") current.ai_cost_kobo += -Number(row.amount_kobo);
      vendorContribution.set(row.vendor_id, current);
    });
    const byPlan = new Map();
    const byVendor = Array.from(vendorContribution.entries()).map(function (entry) {
      const plan = vendorPlans.get(entry[0]) || "free";
      const contributionKobo = entry[1].commission_kobo - entry[1].ai_cost_kobo;
      const planRow = byPlan.get(plan) || { plan: plan, vendors: 0, commission_kobo: 0, ai_cost_kobo: 0, contribution_before_shared_costs_kobo: 0 };
      planRow.vendors += 1;
      planRow.commission_kobo += entry[1].commission_kobo;
      planRow.ai_cost_kobo += entry[1].ai_cost_kobo;
      planRow.contribution_before_shared_costs_kobo += contributionKobo;
      byPlan.set(plan, planRow);
      return {
        vendor_id: entry[0],
        plan: plan,
        commission_kobo: entry[1].commission_kobo,
        ai_cost_kobo: entry[1].ai_cost_kobo,
        contribution_before_shared_costs_kobo: contributionKobo,
      };
    }).sort(function (a, b) { return a.contribution_before_shared_costs_kobo - b.contribution_before_shared_costs_kobo; });
    const categoryMap = new Map();
    const storeCategories = new Map(stores.map(function (store) { return [store.store_id, store.store_category || "Other"]; }));
    orders.forEach(function (order) {
      const category = storeCategories.get(order.store_id) || "Uncategorized";
      addTo(categoryMap, category, Number(order.amount_kobo));
    });

    const orderById = new Map(reconciledOrders.map(function (order) { return [order.id, order]; }));
    const expected = {
      sale_kobo: sum(reconciledOrders, function (order) { return order.amount_kobo; }),
      commission_kobo: sum(reconciledOrders, function (order) {
        const refund = Number(order.refund_amount_kobo || 0);
        const commission = Number(order.commission_kobo || 0);
        return commission - (refund > 0 ? roundRatio(commission * refund, Number(order.amount_kobo)) : 0);
      }),
      gateway_fee_kobo: -sum(reconciledOrders, function (order) { return order.provider_fee_kobo; }),
      refund_kobo: -sum(reconciledOrders, function (order) { return order.refund_amount_kobo; }),
      payout_kobo: -sum(payouts, function (payout) { return payout.amount_kobo; }),
    };
    const recorded = {
      sale_kobo: sum(allLedger.filter(function (row) { return row.source_type === "sale"; }), function (row) { return row.amount_kobo; }),
      commission_kobo: sum(allLedger.filter(function (row) { return row.source_type === "commission"; }), function (row) { return row.amount_kobo; }),
      gateway_fee_kobo: sum(allLedger.filter(function (row) { return row.source_type === "gateway_fee"; }), function (row) { return row.amount_kobo; }),
      refund_kobo: sum(allLedger.filter(function (row) { return row.source_type === "refund"; }), function (row) { return row.amount_kobo; }),
      payout_kobo: sum(allLedger.filter(function (row) { return row.source_type === "vendor_payout"; }), function (row) { return row.amount_kobo; }),
    };
    const checks = Object.keys(expected).map(function (key) {
      return { item: key, expected_kobo: expected[key], ledger_kobo: recorded[key], difference_kobo: recorded[key] - expected[key] };
    });
    const reconciliation = {
      matches: checks.every(function (check) { return check.difference_kobo === 0; }),
      checks: checks,
      paid_orders: orderById.size,
    };
    const signupMonth = new Map();
    lifecycle.forEach(function (vendor) {
      const month = String(vendor.signed_up_at).slice(0, 7);
      signupMonth.set(month, (signupMonth.get(month) || 0) + 1);
    });
    const retired = lifecycle.filter(function (vendor) { return vendor.store_deleted_at; }).length;
    const marketingKobo = sum(platformCosts.filter(function (cost) { return cost.category === "marketing"; }), function (cost) { return cost.amount_kobo; });
    const retentionCohorts = Array.from(signupMonth.entries()).sort(function (a, b) { return a[0].localeCompare(b[0]); })
      .map(function (cohort) { return { signup_month: cohort[0], signups: cohort[1], paid_activation_rate_bps: null }; });
    const cityMetricAvailable = false;
    return send(res, 200, {
      range: range,
      metrics: {
        gmv_kobo: gmvKobo,
        order_count: orders.length,
        active_vendors: activeVendorIds.size,
        take_rate_bps: gmvKobo > 0 ? roundRatio(commissionKobo * 10000, gmvKobo) : null,
        commission_revenue_kobo: commissionKobo,
        subscription_revenue_kobo: subscriptionKobo,
        total_revenue_kobo: revenueKobo,
        mrr_kobo: null,
        arr_kobo: null,
        subscription_tracking_available: false,
        platform_costs_kobo: platformCostKobo,
        gateway_fees_passed_through_kobo: passedThroughFeesKobo,
        ai_costs_missing_exchange_rate: aiCostMissing,
        platform_profit_kobo: platformProfitKobo,
        platform_profit_complete: platformProfitKobo != null,
        vendor_signups: signupCount,
        first_product_vendors: firstProductVendors,
        first_sale_vendors: newSalesVendors,
        activation_rate_bps: signupCount ? roundRatio(newSalesVendors * 10000, signupCount) : null,
        store_retirements: retired,
        subscription_churn_available: false,
        marketing_cost_per_vendor_signup_kobo: signupCount && marketingKobo ? roundRatio(marketingKobo, signupCount) : null,
        ltv_cac_ratio: null,
        city_metrics_available: cityMetricAvailable,
      },
      vendors: byVendor,
      plans: Array.from(byPlan.values()),
      sales_by_category: Array.from(categoryMap.entries()).map(function (entry) { return { category: entry[0], gmv_kobo: entry[1] }; })
        .sort(function (a, b) { return b.gmv_kobo - a.gmv_kobo; }),
      retention_cohorts: retentionCohorts,
      reconciliation: reconciliation,
    });
  } catch (error) {
    return fail(res, error);
  }
};
