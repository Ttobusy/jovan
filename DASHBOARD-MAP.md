# Dashboard redesign map

From `jovan-dashboard-prompt.md` (vendor) and `jovan-customer-dashboard-prompt.md`
(customer). Nothing is changed yet. This lists what exists, where it goes, and what
needs new backend work before it can have a page.

## 0. Shared decisions

- **One shell for both dashboards**: top bar (global search, notifications, store
  switcher, account menu), left sidebar, phone bottom tabs. Vendor and customer
  differ only by which items they get.
- **Look**: JOVAN's palette is already the brief's exact colours (`#14100E`,
  `#1E1815`, `#F5ECE0`, `#B8ADA2`, `#E07A55`, green success), Fraunces + DM Sans.
  Light mode already exists. `DESIGN.md` will gain a dashboard section.
- **Appearance**: Settings already offers JOVAN dark, light, six palettes and a
  full custom editor. The prompt asks for three choices (default, light, custom)
  **saved to the account**; today it is saved on the device. Saving to the account
  needs a `profiles.theme` column and a Settings save action (listed below).
- **Store switcher / staff accounts** need a schema change: today one owner has
  one store (`vendors.owner_id` is unique) and there are no staff roles.

## 1. Vendor dashboard audit

| Today | Features | Data | Status | New place |
|---|---|---|---|---|
| `vendor-dashboard.html` | Store setup, stats, recent orders, checklist, danger zone | vendors, products, order_items, orders, vendor_earnings | Working | **Home** |
| `vendor-orders.html` | Order list, tabs, detail, fulfilment, transfer confirm, proof | order_items, orders, storage | Working | **Orders** |
| `vendor-products.html` | List/search, create/edit, images, stock, price, status, delete | products, categories, storage | Working | **Products** |
| `vendor-customers.html` | Aggregated buyers | order_items + orders | Working | **Customers** |
| `vendor-payouts.html` | Payout account, customer payment account, commission due, settlements | vendor_payout_accounts, vendor_payment_accounts, payouts, commission_charges, API | Working | **Payments** |
| `vendor-marketing.html` | Discount code create/toggle/delete | discount_codes | Working | **Discounts** |
| `vendor-analytics.html` | Monthly net, top products, fulfilment | order_items + orders | Basic | **Analytics** |
| `vendor-storefront.html` | Store details, presets + custom colours, publish, versions | vendors, storefront_versions, storage | Working | **Online store** |
| `vendor-reviews.html` | Reviews on own products | reviews, products | Working | **Products → Reviews** |
| `vendor-settings.html` | Profile, plan/credits, password, delete store, sign out | profiles, ai_usage, auth | Working | **Settings** |
| `settings.html` | Themes, account, notifications, privacy, language | local + profiles | Working (device theme) | **Settings → Appearance** |
| `admin.html` | Vendors, orders, customers, auth users, payouts, commission, reviews, support, discounts, AI drafts, audit, settings | all + API admin | Working | **Admin app** (same shell, role-protected) |

### Vendor pages in the new sidebar
- **Home**: checklist (exists), sales/orders/visits with date range (visits need analytics), to-do (transfers awaiting confirmation exists; low stock is new).
- **Orders**: exists. Bulk actions and pagination to add.
- **Products**: exists. Variants, collections, bulk import, drafts to add.
- **Customers**: exists.
- **Payments**: exists (payouts, commission, transfers).
- **Marketing**: discount codes exist; abandoned-cart reminders need consent and email.
- **Discounts**: split out of Marketing.
- **Analytics**: exists, needs visits and best sellers over time.
- **Online store**: exists, needs section editor and desktop/mobile toggle.
- **Settings**: exists, needs account-saved appearance.

### Needs new backend (approval required)
1. `vendors.theme` already exists; add `profiles.theme` for per-user dashboards.
2. Staff accounts and roles (`store_staff` table + policies).
3. Multiple stores per owner (drop the unique constraint, add a store switcher).
4. Product variants, collections, bulk import staging.
5. Delivery zones and fees per store.
6. Saved addresses for customers.
7. Wishlist / saved products.
8. Payment links table (expiry, paid state).
9. Disputes table and button.
10. Analytics events (already planned in the upgrade brief).

## 2. Customer dashboard audit

| Feature | Where today | Status | New place |
|---|---|---|---|
| Sign up / sign in / confirm / reset | auth.html, password-reset | Working (email delivery broken) | Account menu |
| Orders list | account.html → Orders | Working | **Orders** with tabs |
| Order detail, timeline, totals | order.html | Working | **Order page** (add receipt, reorder, contact store, report) |
| Pay / upload transfer proof | order.html (manual + vendor transfer) | Working | **Home to-do + Orders → To pay** |
| Awaiting confirmation | order page (submitted state) | Working | **Orders → Awaiting confirmation** |
| Following stores | account.html → Following, store page | Working | **Following** |
| Notifications | account.html → Notifications | Working (live via Realtime) | Top bar bell |
| Profile | account.html → Profile | Working | **Account → Profile** |
| Cart | cart.html | Working | **Cart** (group by store: to add) |
| Checkout | checkout.html | Working | Checkout |
| Reviews | review form on order page; product reviews | Working | **Reviews** list + edit own pending |
| Support / tickets / concierge | support.html, JOVAN concierge | Working | **Messages & support** |
| Saved / wishlist | none | **Missing** | **Saved** (needs table) |
| Addresses | delivery address typed per order | **Missing** | **Addresses** (needs table) |
| Payment history | inside orders | Partly | **Payments** page |
| Payment links (open) | vendor link field only | **Missing** | **Payments** (needs link table) |
| Recently viewed | none | **Missing** | Home (local storage is enough) |
| New products from followed shops | none | **Missing** | Home (query follows + products) |
| Notification preferences | none | **Missing** | Account (needs column) |
| Messages between buyer and store | none (only support tickets) | **Missing** | Messages (needs table) |
| Switch to vendor dashboard | header link | Working | Account menu |

### Customer pages in the new sidebar
Home, Orders, Following, Saved, Cart, Payments, Reviews, Addresses, Messages & support, Account.
Phone tabs: Home, Orders, Following, Account.

### Needs new backend (approval required)
1. `wishlists` (customer_id, product_id).
2. `addresses` (customer saved delivery addresses).
3. `notification_preferences` on profiles.
4. `payment_links` (vendor, product/cart/amount, expiry, status).
5. `disputes` + `messages` (buyer ↔ vendor), or reuse support tickets.
6. `profiles.theme` for account-saved appearance.
7. Recently viewed can stay on the device (no backend).

## 3. Proposed stages

1. **Shared shell** - top bar, sidebar, phone tabs, search, notifications, account menu, role-aware nav, skeletons/empty/error states. Both dashboards use it.
2. **Vendor Home + Orders** (mapped from existing pages).
3. **Vendor Products** (+ variants, collections, bulk import).
4. **Customer Home + Orders** (including order detail actions).
5. **The rest of both dashboards**, one page at a time, reusing existing screens where they work.
6. **Online store section editor** (with the store-builder brief).
7. **Admin app** on the same shell.
8. **Appearance saved to account** and the final polish pass.

## 4. What I need from you

Approval of this map, and a yes/no on each "needs new backend" item. The first stage (shared shell) needs no new database work and touches no payment logic.
