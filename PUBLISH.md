# Publish JOVAN - every step, start to finish

This is the complete runbook. Do the sections in order. You run every command
yourself; nothing here runs automatically.

Already done (19 Dec 2026):
- **Supabase project:** `orjijenickstar@gmail.com's Project`, ref `vizfpswulnmctsyxmgno`,
  region eu-west-1, organization JOVANON.
  Dashboard: https://supabase.com/dashboard/project/vizfpswulnmctsyxmgno
- **Database:** all 5 migrations applied and verified - 9 categories, settings,
  3 storage buckets, `place_order` exists, API grants in place, manual-transfer
  functions installed.
- **Collection account:** Opay `08144438584`, account name JOVAN, stored in
  `platform_settings.payment_details` and shown copyable at checkout and on
  order pages. Orders are confirmed by a vendor or admin after the transfer.
- **Legacy dashboard:** the old app is restored under `legacy/` and linked from
  the vendor sidebar (`legacy/JOVAN/vendor/index.html`). It keeps its old
  sign-in.
- **`js/env.js`:** points at this project with the publishable key.
- **Auth:** Site URL `http://localhost:3000`; redirect URLs
  `http://localhost:3000/auth.html` and `http://localhost:3000/password-reset.html`;
  Confirm email ON. Update these to your real domain after deploying.
- **Admin account:** `orjijenickstar@gmail.com` (UID `b1f191f1-7f2f-4035-b9f5-cb0e1924c58f`),
  email auto-confirmed, role `admin`. **Change its password** after signing in
  (Account → Profile → reset, or the password-reset page while signed in).
- `supabase/apply_all.sql` contains all migrations + seed in one transaction.
- `supabase/config.jsonc` is ready for the Supabase CLI.

The old **JOVAN** project (`xdzblutqrtmmgtibwjzq`) is still the live old site.
Do not delete it until the new site is live and tested.

---

## 1. Create the database

**Already done for `vizfpswulnmctsyxmgno` on 19 Dec 2026.** Skip to Verify unless
you are setting up another project from scratch.

### For a fresh project - Option A: SQL Editor (simplest)

1. Open the project's SQL Editor.
2. Paste the whole of `supabase/apply_all.sql` and click **Run**.
3. If it says success, run the verification below.

### For a fresh project - Option B: CLI

```powershell
cd C:\Users\USER\Desktop\JOVAN\jovan-rebuild
supabase link --project-ref YOUR-PROJECT-REF
# it asks for the database password
supabase db push
```

Then paste `supabase/seed.sql` in the SQL Editor and run it (seed data is not
part of `db push`).

### Verify

Run in the SQL Editor:

```sql
select count(*) as categories from public.categories;          -- 9
select count(*) as settings from public.platform_settings;    -- 4
select tablename from pg_tables where schemaname = 'public' order by 1;
select name from storage.buckets; -- avatars, product-images, store-assets
```

You should see the rebuild's tables (vendors, products, orders, order_items,
payments, payouts, ai_sessions, reviews, notifications, …), not the old
`jovan_*` tables.

---

## 2. Configure Supabase Auth

Dashboard → Authentication.

### URL configuration
- **Site URL:** `https://YOUR-DOMAIN` (use `http://localhost:3000` while testing)
- **Redirect URLs** (add every one):
  ```
  https://YOUR-DOMAIN/auth.html
  https://YOUR-DOMAIN/password-reset.html
  http://localhost:3000/auth.html
  http://localhost:3000/password-reset.html
  ```

### Providers → Email
- Confirm email: **ON** (production)
- Secure email change: ON
- Minimum password length: **10**
- Leaked password protection: ON if available

### Rate limits
- Keep sane email limits (e.g. 30/hour) and set a sign-in limit.
- Built-in email is limited to a few messages per hour. Configure SMTP before
  inviting real users.

### SMTP (required for real users)
1. Verify your sending domain with your email provider (Resend, Postmark, Google
   Workspace, etc.) - add the SPF and DKIM records it gives you.
2. Supabase → Authentication → SMTP Settings:
   - Host, port (587), username, password
   - Sender email (`no-reply@YOUR-DOMAIN`) and sender name (`JOVAN`)
3. Send a test confirmation and a password reset to yourself.

### MFA
Enable TOTP factor if you want admin/vendor MFA, then enrol your admin account.

---

## 3. Create your first users

### Admin (you) - already created on 19 Dec 2026

`orjijenickstar@gmail.com` exists and has role `admin`. Sign in at
`http://localhost:3000/auth.html` (after `npm run dev`) and change the password
at `http://localhost:3000/password-reset.html` while signed in.

For another project or another admin:
1. Sign up at `auth.html` with the real email, confirm it.
2. Run in the SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'YOUR-EMAIL');
   ```
3. Sign in → you land in `admin.html`.

### Vendor (optional now)
Sign up and choose "A vendor", or sign in as a customer and click
"Open a store". The store form appears at `vendor-dashboard.html`.

Never let anyone else do step 1's SQL for an admin - the browser cannot promote
anyone, by design.

---

## 4. Fill the browser config

File: `js/env.js`

```js
window.JOVAN_ENV = {
  SUPABASE_URL: 'https://jzcjdlahlxcvdpefgqvx.supabase.co', // done
  SUPABASE_ANON_KEY: '...',                                  // done
  PAYSTACK_PUBLIC_KEY: 'pk_test_...',                        // add from Paystack
  SITE_URL: 'https://YOUR-DOMAIN'                            // update after deploy
};
```

Only publishable values. **Never** put the service-role key or Paystack secret
key in this file.

---

## 5. Add server environment variables (Vercel)

Vercel → your project → Settings → Environment Variables (Production + Preview).

| Variable | Required | Value |
|---|---|---|
| `SUPABASE_URL` | yes | `https://jzcjdlahlxcvdpefgqvx.supabase.co` |
| `SUPABASE_ANON_KEY` | yes | same anon key as `js/env.js` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Supabase → Settings → API → secret key. Server only. |
| `PAYSTACK_SECRET_KEY` | for payments | `sk_test_...` then `sk_live_...` |
| `JOVAN_PAYOUT_MODE` | yes | `split` |
| `JOVAN_PAYMENTS_ENABLED` | yes | `false` until testing is done, then `true` |
| `JOVAN_SITE_URL` | yes | `https://YOUR-DOMAIN` |
| `CRON_SECRET` | yes | long random string, e.g. `[guid]::NewGuid().ToString('N')` twice |
| `JOVAN_SPLIT_CODE` | optional | only if you use a dashboard split instead of dynamic shares |
| `ANTHROPIC_API_KEY` | optional | real AI Studio copy; without it, template drafts |
| `RESEND_API_KEY`, `JOVAN_EMAIL_FROM` | reserved | not wired yet - auth emails come from Supabase SMTP |

After changing variables, **redeploy**.

---

## 6. Paystack

1. Create/KYC your Paystack business account.
2. Settings → API Keys: copy the **test** public + secret keys.
3. Put the public key in `js/env.js`; put the secret key only in Vercel.
4. Settings → Webhooks:
   - URL: `https://YOUR-DOMAIN/api/payments/webhook`
   - JOVAN verifies `x-paystack-signature` (HMAC SHA512) and ignores forged events.
5. Ask Paystack in writing to enable:
   - marketplace **split payments** (required - vendors get subaccounts), and
   - **delayed settlement / holding funds** only if you ever choose hold mode.
6. Test mode: create a vendor account, connect a test payout account in
   `vendor-payouts.html`, add a product, place an order with Paystack's current
   test card (see Paystack docs) and confirm:
   - you reach Paystack checkout,
   - after payment the order turns **PAID** (webhook + verify),
   - the vendor share appears in the split.
7. Refund the test order in the admin console.
8. Only after Paystack's approval and a legal review: switch to live keys,
   set `JOVAN_PAYMENTS_ENABLED=true`, redeploy, and make one small real order.

---

## 7. Deploy to Vercel

### Dashboard (easiest)
1. Push this folder to GitHub (or drag it into Vercel).
2. Vercel → Add New → Project → import the repo.
3. **Root Directory:** `jovan-rebuild` (if the repo is the whole JOVAN folder).
4. Framework preset: **Other**. Build command: none. Output: root.
5. Add all environment variables from section 5.
6. Deploy.

### CLI
```powershell
npm i -g vercel
vercel login
cd C:\Users\USER\Desktop\JOVAN\jovan-rebuild
vercel            # preview
vercel --prod     # production
```

### Domain
Vercel → Project → Domains → add `YOUR-DOMAIN`, then set the DNS records it
shows at your registrar. Update `JOVAN_SITE_URL`, Supabase Site URL and
`js/env.js` `SITE_URL` afterwards and redeploy.

### After deploy, check
- `https://YOUR-DOMAIN/index.html` loads with no console errors
- response headers include Content-Security-Policy and Strict-Transport-Security
- `/animations.html` redirects to the home page
- `/dashboard.html` redirects to `/vendor-dashboard.html`
- the daily cron exists: Vercel → Settings → Cron Jobs → `/api/cron/release`
  (it needs `CRON_SECRET`; Vercel sends it as a Bearer token)

---

## 8. Replace every placeholder

Search the project for `[` and `YOUR-` and replace:

| Placeholder | Files |
|---|---|
| `[LEGAL ENTITY NAME]` | terms, privacy, vendor agreement |
| `[REGISTERED ADDRESS]` | terms, privacy, refunds, buyer protection |
| `[SUPPORT EMAIL]` | all legal pages, SECURITY, INCIDENT |
| `[DOMAIN]` / `example.com` | terms, sitemap, robots, seed settings |
| `[JURISDICTION]` | terms, vendor agreement |
| `[RETENTION PERIOD]`, `[X] business days` | privacy, refunds, buyer protection |
| `pk_test_xxx` | `js/env.js` |
| `https://example.com` | `sitemap.xml`, `robots.txt`, platform settings |

Update the platform settings in Admin → Settings (`public_site`, `pricing`) with
the real domain and support email.

---

## 9. Legal before launch

- Have a Nigerian lawyer review `terms.html`, `privacy.html`, `refunds.html`,
  `vendor-agreement.html`, `acceptable-use.html`, `buyer-protection.html`,
  `cookies.html`. See `LEGAL-TODO.md` for the questions.
- Confirm VAT/commission treatment, NDPC registration, and whether holding funds
  ever needs extra licensing.
- Remove the "working draft" alert from legal pages once reviewed.

---

## 10. End-to-end test (do all of these)

- [ ] Sign up as a customer, confirm email, sign in.
- [ ] Sign up as a vendor / open a store; publish it.
- [ ] Add a product with an image, price, stock.
- [ ] Connect a payout account (test Paystack).
- [ ] Second browser: buy the product through Paystack test checkout.
- [ ] Order shows **PAID** after webhook; vendor sees it; stock decreased.
- [ ] Vendor moves it processing → shipped → delivered.
- [ ] Admin releases settlements; payout record appears.
- [ ] Admin refunds the order; status becomes refunded.
- [ ] AI Studio generates and publishes a storefront (template or AI).
- [ ] Open the store link on a phone (360px wide) - no horizontal scroll.
- [ ] Turn on OS "reduce motion" - content is still visible.
- [ ] Sign in as customer A and try to open customer B's order URL - it must say not found.
- [ ] Try to update your own profile `role` in the browser console - it must fail.

---

## 11. Go live, then retire the old site

1. Set `JOVAN_PAYMENTS_ENABLED=true` with live keys; redeploy.
2. Announce the new domain.
3. Keep the old project running for at least a month.
4. Export any old data you need (stores, orders) from the old project.
5. Pause - then later delete - the old Supabase project.

Rollback:
- Vercel → Deployments → previous deployment → **Promote** (instant).
- Database changes are forward-only; take a Supabase backup before big changes
  (Dashboard → Database → Backups).

---

## 12. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Pages say "Connect Supabase" | `js/env.js` missing/placeholder or not deployed | Fill it, redeploy |
| API returns 401 | Not signed in / expired session | Sign in again |
| Webhook returns 401 | Wrong `PAYSTACK_SECRET_KEY`, or body was parsed before signature check | Use the key for that mode; keep `bodyParser:false` |
| Checkout says "Online payments are not enabled" | `JOVAN_PAYMENTS_ENABLED` is not `true` | Set it and redeploy |
| Checkout says the store cannot accept online payment | Vendor has no Paystack subaccount | Vendor connects a payout account |
| Amount mismatch | Currency/kobo error | Amounts are kobo everywhere; check Paystack amount |
| Cron returns 401 | `CRON_SECRET` missing or not sent | Set it in Vercel |
| AI Studio says template draft | No `ANTHROPIC_API_KEY` | Add the key (optional) |
| Images broken | Storage policy/bucket missing | Re-run the storage part of the migrations |
| Login email never arrives | Supabase SMTP not configured / rate limit | Set custom SMTP |

---

## 13. Security rules already enforced by the code

- The browser only ever holds public keys (Supabase anon, Paystack public).
- Roles live in `profiles.role`; admin exists only by SQL. Triggers block
  self-promotion and editing plan/commission/payout fields.
- RLS is on every table: vendors see their own store/orders; customers see their
  own orders; payments and Paystack events are private to the server/admin.
- Money functions (`place_order`, `confirm_payment`, `release_payouts`, …) are
  executable only by the server.
- Payment is confirmed only by a verified Paystack webhook or server-side verify,
  with signature checking and an amount match.
- Bank details: only bank name and last 4 digits are stored; the rest stays with
  Paystack.
- Uploads are restricted to the signed-in user's folder.
- No card data ever reaches JOVAN.

Known gaps to fix before high traffic: rate limiting, admin MFA, moving private
vendor columns into a restricted table (see `SECURITY.md`).
