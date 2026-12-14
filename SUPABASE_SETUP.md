# Supabase account setup

1. Add your Supabase project URL and publishable anon key to `js/supabase-config.js`. Never put a service-role key in browser code.
2. In Vercel, also set server-only `SUPABASE_URL` and `SUPABASE_ANON_KEY` for the indexable store/category pages and dynamic sitemap. These are public-project credentials; never use the service-role key for public reads.
3. In Supabase **Authentication → Sign In / Providers → Email**, turn **Confirm email** on. Set the minimum password length to at least 10 characters and configure Auth rate limits appropriate for the project's expected traffic. Configure a verified SMTP sender and test the confirmation and recovery templates before launch.
4. In Supabase **SQL Editor**, run `SUPABASE_PUBLIC_STORES.sql`, `SUPABASE_STORE_DELETE.sql`, `SUPABASE_PAYMENT_DETAILS_SECURITY.sql`, `SUPABASE_AI_STUDIO.sql`, `SUPABASE_PAYMENTS.sql`, `SUPABASE_ANALYTICS.sql`, `SUPABASE_TRUST.sql`, and `SUPABASE_SECURITY_HARDENING.sql` in that order. Analytics depends on the AI and payments tables; the checkout RPC also reads the analytics migration's private product-cost table. Trust creates private verification storage and review/report tables. The hardening migration scrubs legacy payment/contact fields from public store JSON and installs a database trigger to prevent them being re-added. Browser roles receive no access to financial or verification records except public reviews and badge tiers; authenticated server routes enforce ownership and administrator roles. Existing owner/customer row-level security policies remain in place. If `public.orders` exists, retain its privacy and owner/customer policies. Do not run the legacy `SUPABASE_EMAIL_VERIFICATION.sql`, which adds obsolete verification restrictions. Do not run `SUPABASE_DISABLE_EMAIL_VERIFICATION.sql` to bypass required email confirmation.
5. Deploy the authenticated checkout function with `supabase functions deploy jovan-checkout-payment`. The function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY`; never add that secret to browser code. Optionally set the function secret `JOVAN_ALLOWED_ORIGINS` to a comma-separated list of trusted additional browser origins for local development.
6. In **Authentication → URL Configuration**, set **Site URL** to `https://jovanon.vercel.app` and add these exact redirect URLs to the allowlist: `https://jovanon.vercel.app/auth.html?mode=login` and `https://jovanon.vercel.app/password-reset.html`. For local testing, add only the exact localhost URLs you use, then remove them before production.

New accounts must confirm their email before they can log in. The auth page can resend confirmation mail, and password recovery is handled by Supabase's hosted email flow through `password-reset.html`. Supabase hashes passwords server-side; JOVAN does not store passwords in its browser profile. Visiting the sign-in page removes any legacy plaintext password field from the local profile. If you have an older browser-only profile, sign in or create a confirmed online account using its email on that same browser to reconnect profile data. Do not treat a legacy browser password as proof of identity.

Phone sign-in is controlled by Supabase **Authentication → Sign In / Providers → Phone** and requires an SMS provider. JOVAN can use the saved email-to-phone profile on the same browser as a fallback; phone sign-in on other devices requires phone authentication to be enabled and phone numbers to be linked and verified in Supabase.

Manual-transfer bank details are entered in **Dashboard → Store builder** and are kept in the protected payment-details record. This is a fallback only; online Paystack payouts use the verified recipient flow described below. Bank details sync separately from listings; if saving manual-transfer details reports a Supabase policy error, rerun `SUPABASE_PUBLIC_STORES.sql` and save them again. JOVAN does not verify direct bank transfers.

After the SQL setup, a store is public across devices only after Supabase confirms its save. A vendor must be signed into the Supabase account that owns the store to publish or edit it. If sync is unavailable, the dashboard clearly marks the browser-only draft and offers retry; it is not shown as live. The app retries pending stores independently, keeps successfully loaded stores visible when one store fails to sync, and retries when connectivity returns. A store-load failure also blocks the dashboard's create-new-store prompt until the app can confirm whether a vendor store already exists. Browser-only drafts remain recoverable on that browser, but cannot be guaranteed if its local data is cleared before a successful cloud save.

A live store remains in Supabase until its vendor chooses **Delete my store**. Deletion removes the public store content, payment details, and stored images while preserving a minimal retirement marker. That marker prevents a stale offline browser copy from publishing the store again; past orders and inquiries remain. The owner ID becomes nullable only for retired rows, so deleting the vendor's Supabase account does not erase the marker. A live store still prevents account deletion until the vendor retires it.

## Store-directory capacity

The marketplace now requests 24 lightweight store summaries at a time, the home page requests only its three featured stores, and full product/portfolio data is fetched only when someone opens a particular storefront. Search and category filters run against Supabase instead of downloading every store into each visitor's browser. Re-run `SUPABASE_PUBLIC_STORES.sql` in the connected project to add and backfill the directory fields and create the supporting indexes; existing storefronts are retained. The app can fall back to the older full-row listing if those fields are missing, but that mode uses more bandwidth and is not suitable for a large catalog.

Pagination and indexes reduce work per visitor, but they do not provide unlimited capacity or guarantee zero latency. Simultaneous traffic is also bounded by the static hosting/CDN and Supabase project’s compute, connection, API, and bandwidth limits. Monitor the hosting and Supabase usage/health dashboards as traffic grows, and scale the project or introduce a server-side cached listing/API if observed load approaches its plan limits.

When Supabase is configured, checkout also inserts into an `orders` table using the exact columns `customer detail` (text containing the customer's name, phone, and saved address), `delivery_address` (the confirmed delivery location), and `status` (initially `Pending`). The table must allow authenticated inserts under its RLS policies. Do not make customer/order data publicly readable. Other order details, profiles, and order-status changes are still browser-local; this limited insert does not provide full cross-device order management.

## JOVAN concierge and storefront builder

The JOVAN concierge uses an in-browser FAQ and does not depend on a hosted language-model service. Its answers cover account setup, marketplace browsing, store profiles, products and services, orders, quotes, notifications, payment arrangements, privacy, and the storefront builder. For store-specific questions, customers should use the vendor's public contact link.

AI Studio builds an editable, structured storefront preview from a vendor's brief and selected template. It asks follow-up questions, creates brand and copy suggestions, and supports revisions, product copy, and social captions. It requires an online vendor account to call Anthropic or publish. Vendors can edit the design in **AI Studio** or **Dashboard → Store builder**. Store and portfolio images are resized in the browser and uploaded to the public `jovan-store-images` bucket; upload paths are restricted to the signed-in vendor's account. Bank name and account details stay in the protected payment record and are only used at checkout. Publishing to other devices still requires the vendor's authenticated Supabase account and the public-store setup above.

If a store was saved locally while Supabase policies blocked sync, use the same browser and vendor account after applying the SQL scripts. JOVAN retries syncing the locally saved store when the dashboard loads or the device reconnects. Local browser data cannot be recovered from another device or after browser storage has been cleared.

## Paystack checkout and vendor payouts

The code is deployed with payments **disabled by default**. Do not enable real transactions until Paystack explicitly approves marketplace collection and delayed vendor payouts for JOVAN, and a Nigerian legal/compliance adviser confirms the arrangement. A Paystack balance held by JOVAN is not legal escrow or a segregated trust account.

1. Add these server-only Vercel environment variables and redeploy:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for server-side authentication and the private payment ledger. Never use a `NEXT_PUBLIC_` prefix for the service-role key.
   - `PAYSTACK_SECRET_KEY` (use a test key while testing; never expose it in browser code).
   - `JOVAN_SITE_URL=https://jovanon.vercel.app`.
   - `JOVAN_PAYMENTS_ENABLED=false` until provider/legal approval and all tests pass. Set it to `true` only for an approved live rollout.
   - `CRON_SECRET` for scheduled payout release.
2. In the Paystack dashboard, confirm that JOVAN's account is enabled for NGN card, bank transfer, USSD, refunds, and transfers to vendor accounts. Ask Paystack to confirm in writing whether the account can hold marketplace proceeds and make delayed vendor payouts; do not infer escrow support from split-payment APIs. Set the webhook URL to `https://jovanon.vercel.app/api/payments/webhook`.
3. Run `SUPABASE_PAYMENTS.sql`. New vendors receive a 12-day no-commission period. Default commission settings are Free 10%, Pro 5%, Featured 3%; gateway fees reported by Paystack are deducted from the vendor payout. Customers are not charged a JOVAN surcharge. Rates can be changed only by an authorized database administrator:

   ```sql
   update public.jovan_vendor_commission_rates set basis_points = 1000, updated_at = now() where tier = 'free';
   update public.jovan_vendor_commission_rates set basis_points = 500, updated_at = now() where tier = 'pro';
   update public.jovan_vendor_commission_rates set basis_points = 300, updated_at = now() where tier = 'featured';
   ```

   Pro/Featured assignment is not self-serve. Set `jovan_vendor_payment_plans.tier` and `expires_at` only after confirming the vendor's terms. A confirmed fixed-price subscription uses an administrator-set zero-rate override until its paid-through date; selecting it in the dashboard is not proof of payment:

   ```sql
   update public.jovan_vendor_payment_plans
      set commission_rate_bps_override = 0,
          expires_at = '2027-01-01T00:00:00Z',
          updated_at = now()
    where vendor_id = 'AUTH_USER_UUID';
   ```

   Existing fixed-price offers are not automatically billed by Paystack. Clear the override after expiry or set a verified Pro/Featured tier using an authorized administrator.
4. Paystack-hosted checkout is initialized server-side using the current store catalog and server-calculated totals. A signed `charge.success` webhook is verified against Paystack's transaction-verification API before an order is marked paid. Order/payment updates are idempotent. The return page shows verified status and the private dashboard loads online orders from Supabase; email, SMS, and WhatsApp receipts are not configured.
5. Vendors verify a payout account in **Dashboard → Earnings & plan**. JOVAN sends the account number to Paystack for resolution and stores only Paystack's recipient token, bank name, account name, and last four digits. Paystack must also enable transfers for this merchant account. An eligible payout starts after the buyer confirms delivery or seven days after the vendor marks an order as shipped, unless a dispute/refund request is open. The included Vercel cron checks once daily at 08:00 UTC, so release can be delayed by up to one day. Set `CRON_SECRET` in Vercel so scheduled runs can authenticate.
6. Customers can report an order issue or request a refund before payout release. These actions pause payouts and are recorded for review. Only an account with trusted Supabase `app_metadata.role=admin` or `app_metadata.is_admin=true` can access `admin-payments.html`, issue a Paystack refund, or resolve a dispute. To designate an administrator, use the account UUID in the Supabase SQL Editor (never use a browser-editable user metadata field), then sign out and back in:

   ```sql
   update auth.users
      set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
    where id = 'AUTH_USER_UUID';
   ```

   The admin page shows open disputes and pending refunds; refund or payout actions require an explicit confirmation. A refund cannot be automatically recovered from the vendor after payout; involve support and reconcile manually. Configure and test the transfer OTP/approval policy with Paystack—if Paystack requires manual OTP approval, automated payouts will not complete.
7. Test only with Paystack test credentials first: successful/failed charges, card/bank transfer/USSD callbacks, tampered amount/reference, duplicate and invalid-signature webhooks, missing payout account, insufficient balance, OTP-required transfers, transfer success/failure/reversal, delivery confirmation, seven-day release, disputes, and refunds. Confirm that no buyer total includes a JOVAN commission or gateway surcharge and that Paystack fee values and transfers use kobo.

The **Manual bank transfer fallback** remains separate. It is paid directly to the vendor, is not verified by JOVAN, is excluded from online commission/payout reports, and does not use a delivery-based payout hold.

## Vendor analytics and trust operations

The vendor dashboard's **Business analytics** tab reports verified Paystack orders and entered expenses. Review calculation definitions and worked examples in [ANALYTICS.md](./ANALYTICS.md). These analytics are not available until `SUPABASE_ANALYTICS.sql` is applied after the payment and AI migrations. Product costs are private and are snapshotted for future purchases only. Do not present browser-only or manual-transfer records as verified revenue.

For administrator AI-cost estimates, add the current USD/NGN conversion estimate as the server-only Vercel environment variable `JOVAN_USD_NGN_RATE` (for example, `1500`, updated by the operator when rates change). This converts token-derived estimated USD cost to integer kobo; it is not a live FX feed or provider invoice. Until the value is configured and all relevant generations have a cost, platform profit is explicitly incomplete. Recurring subscription revenue, churn, and customer acquisition metrics remain unavailable unless their source systems are implemented.

The vendor **Verification & reviews** tab accepts identity or business evidence into private Supabase Storage. Only the server can create upload/download links; administrator review links expire quickly. Configure the private `jovan-verification-documents` bucket by running `SUPABASE_TRUST.sql`; bucket upload restrictions are 5 MB and PDF/JPEG/PNG/WebP. Do not turn verification badges into a guarantee of safety. Reviews are allowed only after a paid order reaches delivered/released status. Abuse reports and verification decisions are reviewed in `admin-dashboard.html`; authorize an administrator only via trusted Supabase app metadata, never browser-editable user metadata.

Before enabling these flows for real customers, test migrations and RLS in a non-production Supabase project, verify private-storage access with vendor/customer/admin accounts, and obtain Nigerian legal/compliance review for verification evidence retention, NDPA notices, and takedown/dispute policies. Self-service export and account deletion automation, verification-document retention automation, and a full NDPA compliance assessment are not implemented.

## Security and reliability operations

The deployment includes HSTS, CSP, frame/content-type protections, a referrer policy, and a restrictive permissions policy in `vercel.json`. Review the CSP whenever adding an external script, payment frame, image, font, or API host. The site includes a Supabase password-reset flow; delivery depends on the project's SMTP and Auth URL allowlist. Email confirmation and Supabase Auth rate limits must be enabled in the project dashboard; these settings are not controlled by the static app. Vendors can enroll a TOTP factor in **Dashboard → Account security**; after enrollment, server-side vendor endpoints require an AAL2 token. Enable TOTP under Supabase **Authentication → MFA** and test enrollment, sign-in, recovery, and factor removal before relying on it.

No Sentry project, public uptime/status monitor, automated off-site backup, or restore test is provisioned in this repository. Before production use, configure Vercel deployment/error alerts and an external uptime monitor for the public site and payment/webhook endpoints. Enable Supabase backups or PITR appropriate to the plan, keep a separate encrypted off-site backup with access logging, and perform a restore test into a non-production project. Do not send customer records or secrets to public monitoring systems. Review `SECURITY-SUMMARY.md` for implemented controls and remaining prerequisites.

## AI Studio server setup

AI Studio sends vendor prompts to Anthropic from a Vercel server route; the browser never receives an Anthropic key. Before deploying the feature:

1. Run `SUPABASE_AI_STUDIO.sql` in the same Supabase project as JOVAN. It is required for server-side role verification, usage limits, and cost events. The migration promotes the signup-selected role into trusted `app_metadata`; for existing accounts, sign out and back in after running it so the refreshed session contains that claim.
2. In Vercel project settings, add these **server-only** environment variables, then redeploy:
   - `SUPABASE_URL` — the project URL.
   - `SUPABASE_SERVICE_ROLE_KEY` — service-role secret; never add it to `js/supabase-config.js` or any browser-exposed variable.
   - `ANTHROPIC_API_KEY` — Anthropic API key.
   - `ANTHROPIC_INPUT_USD_PER_MILLION` and `ANTHROPIC_OUTPUT_USD_PER_MILLION` — current USD rates for the configured model. Check Anthropic's current pricing before setting these; JOVAN records token-derived estimated cost, not a provider invoice.
   - Optional `ANTHROPIC_MODEL` — defaults to `claude-sonnet-4-20250514`.
   - Optional `JOVAN_SITE_URL` — canonical deployed site origin; defaults to `https://jovanon.vercel.app`.
   - Optional `JOVAN_ALLOWED_ORIGINS` — comma-separated trusted origins for additional environments. Do not use a wildcard.
3. Confirm the Vercel deployment exposes `/api/ai-studio` and test with a vendor account. Local serverless testing requires `vercel dev` with the same environment variables.

Free Studio allows 3 AI requests per UTC calendar month, Pro allows 50, and Featured has no monthly allowance limit. Each questions request, storefront generation/revision, product-copy request, or caption request consumes one generation; server-side rate limiting still applies to Featured. Pro/Featured tiers are currently assigned by JOVAN: there is no self-serve upgrade/payment integration, so do not imply an active paid checkout. Grant or change a tier only through an authorized Supabase administrator, for example:

```sql
insert into public.jovan_ai_studio_plans (vendor_id, tier, expires_at)
values ('AUTH_USER_UUID', 'pro', null)
on conflict (vendor_id) do update
set tier = excluded.tier, expires_at = excluded.expires_at, updated_at = now();
```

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
