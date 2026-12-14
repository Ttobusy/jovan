# JOVAN analytics: how the numbers work

All stored financial amounts use integer kobo. The dashboard formats them as NGN. Date boundaries and chart groupings use Nigeria local time via the canonical IANA zone `Africa/Lagos`.

## Included records and limits

Vendor metrics use paid, non-cancelled Paystack orders and recorded vendor expenses only. Browser-only orders and direct-transfer orders are excluded because JOVAN cannot verify their payment. Subscription revenue, MRR/ARR, churn, city metrics, and acquisition LTV are reported unavailable where the required billing, city, or cohort data is not present. AI platform cost and platform profit remain incomplete until `JOVAN_USD_NGN_RATE` is configured and all relevant generations have a converted NGN estimate.

Missing purchase cost snapshots are not treated as zero: gross profit and net profit are unavailable until all sold items have a known cost. Adding a product cost affects future orders; it does not rewrite purchase history.

## Vendor formulas

* **Gross sales:** sum of paid order item totals before discounts and refunds.
* **Net revenue:** gross sales minus discounts and refunds.
* **COGS:** snapshotted cost per item multiplied by quantity.
* **Gross profit:** net revenue minus COGS.
* **Gross margin:** gross profit divided by net revenue, as a percentage.
* **Net profit:** gross profit minus commission after refund reversals, payment provider fees, vendor-paid delivery, and recorded expenses.
* **Average order value:** gross item sales divided by paid order count.
* **Repeat-customer rate:** customers with more than one paid order divided by unique paid customers.
* **Conversion:** consented unique visitors with a paid-order event divided by consented unique store visitors. It is unavailable when there are no visits.
* **Customer lifetime value:** observed paid item sales divided by unique paid customers; this is historical average revenue, not a forecast.
* **Refund rate:** recorded refunds divided by gross item sales.

## Worked ten-order example

Each row is one verified paid order for one product in the Others category (16%). Order 1 has a ₦1,000 discount; order 2 has a ₦2,000 partial refund. Every order has ₦3,000 COGS, a ₦1,600 initial commission, ₦100 gateway fee, and ₦200 vendor-paid delivery. The second order's commission is reduced by the refunded share to ₦1,280.

| Order | Item sales | Discount | Refund | COGS | Commission after refund | Gateway fee | Vendor delivery | Product profit |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | ₦10,000 | ₦1,000 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦4,100 |
| 2 | ₦10,000 | ₦0 | ₦2,000 | ₦3,000 | ₦1,280 | ₦100 | ₦200 | ₦3,420 |
| 3 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 4 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 5 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 6 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 7 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 8 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 9 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |
| 10 | ₦10,000 | ₦0 | ₦0 | ₦3,000 | ₦1,600 | ₦100 | ₦200 | ₦5,100 |

Expected totals: gross sales ₦100,000; net revenue ₦97,000; COGS ₦30,000; gross profit ₦67,000; commission after refund ₦15,680; provider fees ₦1,000; delivery ₦2,000; vendor expenses ₦800; net profit ₦47,520; gross margin 69.07%; 10 orders; average order value ₦10,000. The example is mirrored in `tests/analytics.test.js`.

## Platform figures

* **GMV:** sum of ledgered paid order amounts.
* **Commission revenue:** commission ledger entries net of refund reversals.
* **Subscription revenue:** recorded subscription ledger entries; no recurring subscription billing is implemented.
* **Platform costs:** manually recorded operating costs plus tracked AI generation costs.
* **Platform profit:** commission and subscription revenue minus operating and AI costs. It is unavailable when AI cost conversion is incomplete.
* **Take rate:** recorded commission revenue divided by verified GMV.
* **Ledger reconciliation:** compares order totals, commission after refunds, gateway fees, refunds, and completed vendor payouts against their ledger entries. A mismatch needs investigation; it is not silently adjusted.

AI costs are estimates from token usage and configured model rates, converted using the operator-maintained `JOVAN_USD_NGN_RATE`; they are not provider invoices. Retention cohorts, CAC, and LTV:CAC are not presented as measured until complete source data is collected.
