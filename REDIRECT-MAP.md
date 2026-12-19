# Redirect map

Old JOVAN URLs → new URLs. Implemented in `vercel.json` (`redirects`, permanent).
Query strings are preserved by Vercel unless the destination defines its own.

| Old URL | New URL | Why |
|---|---|---|
| `/dashboard.html` | `/vendor-dashboard.html` | Vendor workspace |
| `/customer-dashboard.html` | `/account.html` | Customer account |
| `/admin-dashboard.html` | `/admin.html` | Admin console |
| `/admin-payments.html` | `/admin.html#orders` | Payments moved into orders |
| `/admin-ai-studio-payments.html` | `/admin.html#orders` | Same |
| `/confirmation.html` | `/account.html` | Orders live in the account |
| `/payment-return.html` | `/checkout.html` | Checkout now handles the Paystack return |
| `/transfer.html` | `/how-it-works.html#payment` | Payment explanation |
| `/vendor-payment.html` | `/how-it-works.html#payment` | Payment explanation |
| `/verification.html` | `/how-it-works.html#payment` | Payment explanation |
| `/ai-studio-payment.html` | `/pricing.html` | Plans and AI pricing |
| `/animations.html` | `/index.html` | Animations page removed (motion always on) |
| `/categories/:slug` | `/marketplace.html?category=:slug` | Category browsing |
| `/stores/:storeId` | `/store.html?id=:storeId` | Store page accepts old id links |
| `/JOVAN/vendor/*` | `/vendor-dashboard.html` | Old vendor folder |
| `/store.html?storeId=…` | `/store.html?id=…` (JS fallback) | Store page reads `id` |

Unchanged paths (same file name, new content): `index.html`,
`marketplace.html`, `auth.html`, `cart.html`, `pricing.html`,
`how-it-works.html`, `support.html`, `terms.html`, `privacy.html`,
`refunds.html`, `vendor-agreement.html`, `acceptable-use.html`,
`cookies.html`, `buyer-protection.html`, `password-reset.html`, `404.html`,
`500.html`, `design-system.html`.

Removed: `animations.html` (per owner decision - no animation toggle or tab),
`admin-*`, `customer-dashboard.html`, `confirmation.html`, `payment-return.html`,
`transfer.html`, `vendor-payment.html`, `verification.html`,
`ai-studio-payment.html` (all redirected above).
