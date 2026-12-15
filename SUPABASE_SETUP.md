# Supabase account setup

The authenticated vendor workspace is available from `dashboard.html` (the `/JOVAN/vendor/` entry forwards there). It uses the retained JOVAN account, store, payment, analytics, trust, and security workflows; it does not use the separately added demo dashboard or its seeded data. Customer accounts use `customer-dashboard.html` for orders, saved stores, profile details, and payment preferences. Vendor features depend on the matching Supabase migrations, Vercel functions, auth role, and MFA requirements described below.

1. Add your Supabase project URL and publishable anon key to `js/supabase-config.js`. Never put a service-role key in browser code.
2. In Vercel **Project → Settings → Environment Variables**, set `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the server-side store/category pages and dynamic sitemap. Also set `SUPABASE_SERVICE_ROLE_KEY` as a server-only secret; account deletion, MFA checks, and private payment operations need it. Never add this key to `js/supabase-config.js`, expose it to browser code, or share its value. Redeploy after adding or changing server environment variables.
3. In Supabase **Authentication → Sign In / Providers → Email**, turn **Confirm email** on and set the minimum password length to at least 10 characters. The built-in Supabase email sender is limited to 2 emails per project per hour, so several new signups can exhaust it; upgrading the Supabase plan alone does not raise this limit. Before allowing public signups, configure a verified custom SMTP sender under **Authentication → SMTP Settings**, then set an appropriate email-send rate limit under **Authentication → Rate Limits**. Test confirmation and recovery messages. If the site shows an email rate-limit error, stop retrying until the quota resets and custom SMTP/rate limits are configured. See [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp) and [Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).
4. In Supabase **SQL Editor**, run `SUPABASE_PUBLIC_STORES.sql`, `SUPABASE_STORE_DELETE.sql`, `SUPABASE_PAYMENT_DETAILS_SECURITY.sql`, `SUPABASE_PAYMENTS.sql`, `SUPABASE_AI_STUDIO.sql`, `SUPABASE_PRICING_UPDATE.sql`, `SUPABASE_AI_STUDIO_PAYMENTS.sql`, `SUPABASE_MARKETPLACE_FEES.sql`, `SUPABASE_ANALYTICS.sql`, `SUPABASE_TRUST.sql`, and `SUPABASE_SECURITY_HARDENING.sql` in that order. The pricing update requires the AI Studio and payments tables; the AI Studio payments migration adds private transfer requests and administrator verification. The marketplace-fees migration installs the idempotent category-rate checkout function and preserves historical order snapshots and active signed rate overrides. Analytics depends on the AI and payments tables; the checkout RPC also reads the analytics migration's private product-cost table. Trust creates private verification storage, product-level verified reviews, reports, and vendor badges. The hardening migration scrubs legacy payment/contact fields from public store JSON and installs a database trigger to prevent them being re-added. Browser roles receive no access to financial or verification records except public reviews and badge tiers; authenticated server routes enforce ownership and administrator roles. Existing owner/customer row-level security policies remain in place. If `public.orders` exists, retain its privacy and owner/customer policies. Do not run the legacy `SUPABASE_EMAIL_VERIFICATION.sql`, which adds obsolete verification restrictions. Do not run `SUPABASE_DISABLE_EMAIL_VERIFICATION.sql` to bypass required email confirmation.
5. Deploy the retired checkout function with `supabase functions deploy jovan-checkout-payment` to close any previously deployed manual-transfer endpoint. It now returns HTTP 410 and never returns vendor bank details. This function no longer requires a service-role key. The separate Paystack checkout endpoint is `/api/payments/initiate`.
6. In **Authentication → URL Configuration**, set **Site URL** to `https://jovanon.vercel.app` and add these exact redirect URLs to the allowlist: `https://jovanon.vercel.app/auth.html?mode=login`, `https://jovanon.vercel.app/auth.html?mode=login&role=vendor&next=dashboard.html`, `https://jovanon.vercel.app/auth.html?mode=login&role=vendor&next=ai-studio-payment.html`, and `https://jovanon.vercel.app/password-reset.html`. For local testing, add only the exact localhost URLs you use, then remove them before production.

Vercel's Hobby plan allows at most 12 Serverless Functions per deployment. Keep payment, analytics, and trust endpoints grouped behind their catch-all API routes; add new handlers under `lib/api/` and register them in the matching router rather than adding more files under `api/`. Existing endpoint URLs, including the scheduled `/api/payments/release-due` route, remain unchanged.

New accounts must confirm their email before they can log in. The auth page can resend confirmation mail, and password recovery is handled by Supabase's hosted email flow through `password-reset.html`. Supabase hashes passwords server-side; JOVAN does not store passwords in its browser profile. Visiting the sign-in page removes any legacy plaintext password field from the local profile. If you have an older browser-only profile, sign in or create a confirmed online account using its email on that same browser to reconnect profile data. Do not treat a legacy browser password as proof of identity.

Phone sign-in is controlled by Supabase **Authentication → Sign In / Providers → Phone** and requires an SMS provider. JOVAN can use the saved email-to-phone profile on the same browser as a fallback; phone sign-in on other devices requires phone authentication to be enabled and phone numbers to be linked and verified in Supabase.

JOVAN checkout does not support direct bank transfers to vendors. New orders must use verified Paystack checkout so the payment and category commission are recorded together. Existing payment-detail records may be retained for historical orders, but the public checkout no longer reads or returns them. Sales arranged outside JOVAN cannot be verified or included in its order and commission records.

After the SQL setup, dashboard store-profile, product, service, promotion, and image changes are saved to the authenticated `jovan_public_stores` record used by the public storefront and marketplace. They are live only after Supabase confirms the save; failed saves show an error and are not reported as published. Vendors must be signed into the Supabase account that owns the store. Analytics, account preferences, and order-management actions remain private dashboard data and are not public storefront content.

A live store remains in Supabase until its vendor chooses **Delete my store** or deletes the vendor account. Store retirement removes public store content and payment details while preserving a minimal marker; account deletion also removes that vendor's uploaded files and saved payout destination. A pending payment, payout, or dispute blocks account deletion until it is resolved. Payment and order records may be retained for accounting, refunds, disputes, and legal obligations. The owner ID becomes nullable only for retired rows, so deleting the vendor's Supabase account does not erase the marker. Account deletion requires the server-side `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` settings; the service-role key must never be exposed in the browser.

## Store-directory capacity

The marketplace now requests 24 lightweight store summaries at a time, the home page requests only its three featured stores, and full product/portfolio data is fetched only when someone opens a particular storefront. Search and category filters run against Supabase instead of downloading every store into each visitor's browser. Re-run `SUPABASE_PUBLIC_STORES.sql` in the connected project to add and backfill the directory fields and create the supporting indexes; existing storefronts are retained. The app can fall back to the older full-row listing if those fields are missing, but that mode uses more bandwidth and is not suitable for a large catalog.

Pagination and indexes reduce work per visitor, but they do not provide unlimited capacity or guarantee zero latency. Simultaneous traffic is also bounded by the static hosting/CDN and Supabase project’s compute, connection, API, and bandwidth limits. Monitor the hosting and Supabase usage/health dashboards as traffic grows, and scale the project or introduce a server-side cached listing/API if observed load approaches its plan limits.

When Supabase is configured, checkout also inserts into an `orders` table using the exact columns `customer detail` (text containing the customer's name, phone, and saved address), `delivery_address` (the confirmed delivery location), and `status` (initially `Pending`). The table must allow authenticated inserts under its RLS policies. Do not make customer/order data publicly readable. Other order details, profiles, and order-status changes are still browser-local; this limited insert does not provide full cross-device order management.

## JOVAN concierge and storefront builder

The JOVAN concierge uses an in-browser FAQ and does not depend on a hosted language-model service. Its answers cover account setup, marketplace browsing, store profiles, products and services, orders, quotes, notifications, payment arrangements, privacy, and the storefront builder. For store-specific questions, customers should use the vendor's public contact link.

AI Studio builds an editable, structured storefront preview from a vendor's brief and selected template. It asks follow-up questions, creates brand and copy suggestions, and supports revisions, product copy, and social captions. It requires an online vendor account to call Anthropic or publish. In **Dashboard → Stores**, each storefront has its own **Build with AI**, **Edit AI design**, or **Rebuild AI design** action. Those links identify the store so the AI draft is loaded and published to that specific vendor-owned store, including when a vendor manages multiple stores. The saved design is synced as part of the shared storefront record; vendors can manage store details, products, portfolio, promotions, orders, payouts, analytics, trust, and security in the authenticated vendor workspace. AI Studio's undo/version history is browser-tab-only and is kept separate per selected store; the published design is available across devices after cloud sync. Store and portfolio images are resized in the browser and uploaded to the public `jovan-store-images` bucket; upload paths are restricted to the signed-in vendor's account. Bank name and account details stay in the protected payment record and are only used at checkout. The dashboard theme toggle uses the same `jovan.theme` preference as the main website. Vendor fees are available in **Dashboard → Pricing**, with links to the public pricing details. Publishing to other devices still requires the vendor's authenticated Supabase account and the public-store setup above.

If a store was saved locally while Supabase policies blocked sync, use the same browser and vendor account after applying the SQL scripts. JOVAN retries syncing the locally saved store when the app next loads or the device reconnects. Local browser data cannot be recovered from another device or after browser storage has been cleared.

## Paystack checkout and vendor payouts

The code is deployed with payments **disabled by default**. Do not enable real transactions until Paystack explicitly approves marketplace collection and delayed vendor payouts for JOVAN, and a Nigerian legal/compliance adviser confirms the arrangement. A Paystack balance held by JOVAN is not legal escrow or a segregated trust account.

1. Add these server-only Vercel environment variables and redeploy:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for server-side authentication and the private payment ledger. Never use a `NEXT_PUBLIC_` prefix for the service-role key.
   - `PAYSTACK_SECRET_KEY` (use a test key while testing; never expose it in browser code).
   - `JOVAN_SITE_URL=https://jovanon.vercel.app`.
   - `JOVAN_PAYMENTS_ENABLED=false` until provider/legal approval and all tests pass. Set it to `true` only for an approved live rollout.
   - `CRON_SECRET` for scheduled payout release.
   - `RESEND_API_KEY` and `JOVAN_EMAIL_FROM` for verified order emails to vendors. The sender must be verified with Resend.
2. In the Paystack dashboard, confirm that JOVAN's account is enabled for NGN card, bank transfer, USSD, refunds, and transfers to vendor accounts. Ask Paystack to confirm in writing whether the account can hold marketplace proceeds and make delayed vendor payouts; do not infer escrow support from split-payment APIs. Set the webhook URL to `https://jovanon.vercel.app/api/payments/webhook`.
3. Run `SUPABASE_PAYMENTS.sql`, `SUPABASE_AI_STUDIO.sql`, `SUPABASE_PRICING_UPDATE.sql`, `SUPABASE_AI_STUDIO_PAYMENTS.sql`, and `SUPABASE_MARKETPLACE_FEES.sql` in that order. Vendor registration, storefronts, and listings have no monthly subscription fee. Category-based commission applies to every successful, verified Paystack sale from the first order. The new migration snapshots the product category, rate, and commission per order line, preserves historical orders, and honors active vendor-specific rate overrides. Paystack processing fees are separate; customers are not charged a JOVAN surcharge. JOVAN's category schedule is benchmarked to Jumia Nigeria's published 2026 commission table. Jumia's VAT statement applies to Jumia's own rates and does not determine JOVAN's tax treatment. Have Nigerian tax/legal advisers confirm JOVAN's obligations before enabling live payments. Category rates can be changed only by an authorized database administrator:

   ```sql
   update public.jovan_product_commission_rates
      set basis_points = 1600, updated_at = now()
    where category = 'others';
   ```

   Active signed vendor rate agreements remain in effect until their recorded expiry. Do not create new fixed-price agreements through the legacy override fields. For a previously signed, verified agreement with no commission, the authorized administrator can keep its zero-rate override until the agreed expiry:

   ```sql
   update public.jovan_vendor_payment_plans
      set commission_rate_bps_override = 0,
          expires_at = '2027-01-01T00:00:00Z',
          updated_at = now()
    where vendor_id = 'AUTH_USER_UUID';
   ```

   The checkout function clears expired overrides and applies the category schedule. Existing tier-rate rows are retained only for compatibility with older deployments and are not used to calculate new orders.
4. Paystack-hosted checkout is initialized server-side using the current store catalog and server-calculated totals. A signed `charge.success` webhook is verified against Paystack's transaction-verification API before an order is marked paid. Order/payment updates are idempotent. Once payment is verified, JOVAN emails the vendor the order items, customer contact details, delivery address, paid total, and reference through Resend; delivery is idempotently tracked. Configure the Resend variables above before enabling checkout. If email delivery is unavailable, the payment remains confirmed and the customer sees that the vendor email is delayed; the order stays available in the private vendor dashboard. The customer return page shows the store-specific thank-you and sharing options only after server verification.
5. Vendors add or update payout accounts from **Dashboard → Payment Methods** after signing in; payout details are not requested during signup. JOVAN sends the account number to Paystack for resolution and stores only Paystack's recipient token, bank name, account name, and last four digits. Paystack must also enable transfers for this merchant account. An eligible payout starts after the buyer confirms delivery or seven days after the vendor marks an order as shipped, unless a dispute/refund request is open. The included Vercel cron checks once daily at 08:00 UTC, so release can be delayed by up to one day. Set `CRON_SECRET` in Vercel so scheduled runs can authenticate.
6. Customers can report an order issue or request a refund before payout release. These actions pause payouts and are recorded for review. Only an account with trusted Supabase `app_metadata.role=admin` or `app_metadata.is_admin=true` can access `admin-payments.html`, issue a Paystack refund, or resolve a dispute. To designate an administrator, use the account UUID in the Supabase SQL Editor (never use a browser-editable user metadata field), then sign out and back in:

   ```sql
   update auth.users
      set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
    where id = 'AUTH_USER_UUID';
   ```

   The admin page shows open disputes and pending refunds; refund or payout actions require an explicit confirmation. A refund cannot be automatically recovered from the vendor after payout; involve support and reconcile manually. Configure and test the transfer OTP/approval policy with Paystack—if Paystack requires manual OTP approval, automated payouts will not complete.
7. Test only with Paystack test credentials first: successful/failed charges, card/bank transfer/USSD callbacks, tampered amount/reference, duplicate and invalid-signature webhooks, duplicate vendor-email delivery, missing email configuration, missing payout account, insufficient balance, OTP-required transfers, transfer success/failure/reversal, delivery confirmation, seven-day release, disputes, and refunds. Confirm that no buyer total includes a JOVAN commission or gateway surcharge and that Paystack fee values and transfers use kobo.

Customer accounts can save a preferred method: verified Paystack checkout or contacting the vendor about a direct transfer. Paystack is recommended because its payment status is verified before an order is recorded. Direct transfers are arranged outside JOVAN: the site does not collect or verify them, create a paid order, or provide order support for them. The cart's direct-transfer action opens the vendor's public store so the customer can ask the vendor directly. The OPay account is designated for vendor commission remittances and AI Studio Plus purchases only; never use it for customer order payments.

For a commission JOVAN has specifically confirmed is due outside verified Paystack checkout, vendors may remit it to OPay account `8144438584` and send the transfer receipt and confirmed reference to `support@jovan.app`. Commission on verified Paystack orders is already deducted from the vendor payout and must not be paid again. Direct sales are not automatically tracked or commission-calculated.

## Vendor analytics and trust operations

Vendor-facing analytics are available from the vendor workspace using the authenticated analytics API. Review calculation definitions and worked examples in [ANALYTICS.md](./ANALYTICS.md). Product costs are private and are snapshotted for future purchases only. Do not present browser-only or manual-transfer records as verified revenue.

For administrator AI-cost estimates, add the current USD/NGN conversion estimate as the server-only Vercel environment variable `JOVAN_USD_NGN_RATE` (for example, `1500`, updated by the operator when rates change). This converts token-derived estimated USD cost to integer kobo; it is not a live FX feed or provider invoice. Until the value is configured and all relevant generations have a cost, platform profit is explicitly incomplete. Recurring subscription revenue, churn, and customer acquisition metrics remain unavailable unless their source systems are implemented.

Vendor verification submission and review responses are available in the vendor workspace. Only the server can create upload/download links; administrator review links expire quickly. Configure the private `jovan-verification-documents` bucket by running `SUPABASE_TRUST.sql`; bucket upload restrictions are 5 MB and PDF/JPEG/PNG/WebP. Do not turn verification badges into a guarantee of safety. Customers can review each purchased product from **My account → My orders** only after a paid order reaches delivered/released status; vendors can turn reviews on or off for each listing in **Dashboard → Products & services**. Abuse reports and verification decisions are reviewed in `admin-dashboard.html`; authorize an administrator only via trusted Supabase app metadata, never browser-editable user metadata.

Before enabling these flows for real customers, test migrations and RLS in a non-production Supabase project, verify private-storage access with vendor/customer/admin accounts, and obtain Nigerian legal/compliance review for verification evidence retention, NDPA notices, and takedown/dispute policies. Self-service account export, verification-document retention automation, and a full NDPA compliance assessment are not implemented.

## Security and reliability operations

The deployment includes HSTS, CSP, frame/content-type protections, a referrer policy, and a restrictive permissions policy in `vercel.json`. Review the CSP whenever adding an external script, payment frame, image, font, or API host. The site includes a Supabase password-reset flow; delivery depends on the project's SMTP and Auth URL allowlist. Email confirmation and Supabase Auth rate limits must be enabled in the project dashboard; these settings are not controlled by the static app. Vendor TOTP enrollment is available in Account security; server-side vendor endpoints require an AAL2 token when TOTP is enabled. Enable TOTP under Supabase **Authentication → MFA** and test enrollment, sign-in, recovery, and factor removal before relying on it.

No Sentry project, public uptime/status monitor, automated off-site backup, or restore test is provisioned in this repository. Before production use, configure Vercel deployment/error alerts and an external uptime monitor for the public site and payment/webhook endpoints. Enable Supabase backups or PITR appropriate to the plan, keep a separate encrypted off-site backup with access logging, and perform a restore test into a non-production project. Do not send customer records or secrets to public monitoring systems. Review `SECURITY-SUMMARY.md` for implemented controls and remaining prerequisites.

## AI Studio server setup

AI Studio sends vendor prompts to Anthropic from a Vercel server route; the browser never receives an Anthropic key. Before deploying the feature:

1. In Supabase, run `SUPABASE_AI_STUDIO.sql`, then `SUPABASE_PRICING_UPDATE.sql`, then `SUPABASE_AI_STUDIO_PAYMENTS.sql` after `SUPABASE_PAYMENTS.sql`. These migrations install server-side role verification, usage limits, cost events, private transfer requests, and administrator review functions. The role migration promotes the signup-selected role into trusted `app_metadata`; for existing accounts, sign out and back in after running it so the refreshed session contains that claim.
2. In Vercel project settings, add these **server-only** environment variables, then redeploy:
   - `SUPABASE_URL` — the project URL.
   - `SUPABASE_ANON_KEY` — used by the server to validate signed-in sessions.
   - `SUPABASE_SERVICE_ROLE_KEY` — service-role secret; never add it to `js/supabase-config.js` or any browser-exposed variable.
   - `ANTHROPIC_API_KEY` — Anthropic API key.
   - `ANTHROPIC_INPUT_USD_PER_MILLION` and `ANTHROPIC_OUTPUT_USD_PER_MILLION` — current USD rates for the configured model. Check Anthropic's current pricing before setting these; JOVAN records token-derived estimated cost, not a provider invoice.
   - Optional `ANTHROPIC_MODEL` — defaults to `claude-sonnet-4-20250514`.
   - Optional `JOVAN_SITE_URL` — canonical deployed site origin; defaults to `https://jovanon.vercel.app`.
   - Optional `JOVAN_ALLOWED_ORIGINS` — comma-separated trusted origins for additional environments. Do not use a wildcard.
3. Confirm the Vercel deployment exposes `/api/ai-studio` and test with a vendor account. The purchase page is `/ai-studio-payment.html`; it displays OPay account `8144438584`, accepts the transfer reference, and keeps access pending until an administrator checks the payment in `/admin-ai-studio-payments.html`. Only an authenticated administrator can confirm or reject a submitted transfer. Local serverless testing requires `vercel dev` with the same environment variables.

Free Studio allows 3 AI actions per UTC calendar month. Studio Plus is ₦9,500 for one month and allows 200 questions, storefront drafts/revisions, product-copy requests, or captions per UTC day; it is not 200 underlying model tokens. The allowance resets daily, while the monthly plan expires one month after confirmed payment and does not auto-renew. The existing Pro tier remains only for previously confirmed access through its recorded expiry. A vendor-entered transfer reference does not activate a plan; an authorized JOVAN administrator must verify the OPay transfer through the private review page. Existing projects must run `SUPABASE_PRICING_UPDATE.sql` after `SUPABASE_AI_STUDIO.sql` and then apply `SUPABASE_AI_STUDIO_PAYMENTS.sql`.

Usage rows contain vendor ID, request type, model, input/output token counts, estimated USD cost, and timestamps; prompts and generated content are not written to the usage table. The tables and quota RPCs are inaccessible to browser roles and callable only by the server's service-role client. For an administrator's cost review:

```sql
select vendor_id, period_start, count(*) filter (where status = 'completed') as completed_requests,
       sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
       sum(cost_usd) as estimated_cost_usd
from public.jovan_ai_studio_events
group by vendor_id, period_start
order by period_start desc, estimated_cost_usd desc;
```

AI output is validated structured text, not publishable HTML. The storefront renderer escapes generated copy and restricts colors/fonts to known values. Policy suggestions remain drafts; the vendor must confirm review before publishing. Generated product and caption copy is not silently added to a live catalog or sent to social media. Draft/version history is saved in browser-tab session storage and is not synced until the vendor publishes; only the published design is shared across devices. The existing Ask JOVAN FAQ remains available separately.
