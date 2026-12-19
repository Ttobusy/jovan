# JOVAN

A Nigerian multi-vendor marketplace and storefront builder. Vendors open a free
store, list products in Naira, and get paid through Paystack. Customers browse
the marketplace, pay securely, and keep an order record.

- Frontend: static HTML, CSS and ES modules (no framework, no build step).
- Backend: Vercel Node serverless functions in `api/`.
- Database/auth/storage: Supabase (Postgres with row-level security).
- Payments: Paystack, split mode by default.

Read `DESIGN.md` for the design system, `ASSUMPTIONS.md` for open assumptions,
`SECURITY.md` before going live, and `OWNER-CHECKLIST.md` for what only the
owner can do.

---

## 1. Requirements

- Node.js 22+ (for local dev and tests)
- A Supabase project (free tier is fine to start)
- A Paystack account (test keys first)
- A Vercel account (or any static host + Node serverless support)
- Optional: an Anthropic API key for real AI Studio copy, and a Resend key for email

## 2. Local setup

```powershell
cd jovan-rebuild
npm install          # only needed for server-side Supabase SDK
npm test             # 15 unit tests, no services required
```

### 2.1 Configure the browser

Edit `js/env.js`:

```js
window.JOVAN_ENV = {
  SUPABASE_URL: 'https://YOUR-PROJECT.supabase.co',
  SUPABASE_ANON_KEY: 'YOUR-ANON-KEY',
  PAYSTACK_PUBLIC_KEY: 'pk_test_xxx',
  SITE_URL: 'http://localhost:3000'
};
```

Only publishable values go here. **Never** put the Supabase service-role key or
the Paystack secret key in this file.

### 2.2 Configure the server

Copy `.env.example` to `.env.local` for `vercel dev`, and add the same variables
in Vercel → Project → Settings → Environment Variables. The important ones:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Server-side Supabase (service key is server-only) |
| `PAYSTACK_SECRET_KEY` | Server-side Paystack calls and webhook signature |
| `JOVAN_SITE_URL` | Absolute site URL for callbacks |
| `JOVAN_PAYMENTS_ENABLED` | `true` only when you are ready to take payments |
| `CRON_SECRET` | Authorises the daily settlement cron |
| `ANTHROPIC_API_KEY` | Optional; without it AI Studio returns template drafts |
| `RESEND_API_KEY`, `JOVAN_EMAIL_FROM` | Optional email |

### 2.3 Create the database

Using the Supabase CLI (recommended):

```powershell
supabase link --project-ref YOUR_PROJECT_REF
supabase db push        # applies supabase/migrations in order
```

Or paste the migration files in `supabase/migrations/` into the Supabase SQL
Editor **in filename order**, then run `supabase/seed.sql`.

The migrations create the schema, row-level security, storage buckets and the
server-only functions `place_order`, `confirm_payment`, `release_payouts`,
`cancel_unpaid_order`, `expire_pending_orders` and `consume_ai_credit`.

### 2.4 First admin user

Admins are made in SQL only - nobody can promote themselves from the browser.

1. Sign up normally on `auth.html` (confirm your email).
2. In the Supabase SQL Editor:

```sql
update public.profiles set role = 'admin' where id = (
  select id from auth.users where email = 'you@example.com'
);
```

### 2.5 Run

```powershell
npx vercel dev      # serves static files + /api functions at http://localhost:3000
# or, to view static pages only:
npx serve . -l 3000
```

Static-only mode is fine for reading pages, but AI Studio, checkout and payout
setup need the API functions.

## 3. Deploy to Vercel

1. Push this folder to a git repository (or run `vercel` from the folder).
2. Import the project in Vercel. Framework preset: **Other**. No build command;
   output is the repository root.
3. Add every environment variable from `.env.example`.
4. Deploy, then add your production domain in Vercel and update
   `JOVAN_SITE_URL` (and `js/env.js` `SITE_URL` if you use it).

`vercel.json` sets the security headers (CSP, HSTS, frame denial), the daily
settlement cron, and the redirects for old JOVAN URLs (`REDIRECT-MAP.md`).

## 4. Paystack setup (read carefully)

1. In Paystack → Settings → API Keys, copy the **test** secret and public keys.
   Keep `JOVAN_PAYMENTS_ENABLED=false` until testing is done.
2. In Paystack → Settings → Webhooks, set the URL to
   `https://YOUR-DOMAIN/api/payments/webhook`.
   - JOVAN verifies the `x-paystack-signature` header (HMAC SHA512 with the
     secret key) before trusting anything.
   - `charge.success` events call `confirm_payment`, which is idempotent.
   - `transfer.success/failed/reversed` update payout records.
3. Vendor payout accounts are created as **subaccounts** through
   `POST /api/vendor?action=create-subaccount` from the vendor workspace. The
   vendor only types bank, account number and account name; JOVAN stores the
   bank name and last four digits, never the full number.
4. Split payments: at checkout the server calculates each vendor's share from
   the order snapshot and sends percentage shares to Paystack. JOVAN keeps the
   remainder (commission + delivery + rounding). To use a dashboard-configured
   split instead, set `JOVAN_SPLIT_CODE`.
5. Ask Paystack in writing to confirm your account may (a) run marketplace split
   payments and (b) hold and delay funds if you ever choose `hold` mode. Do not
   enable live payments before that approval and your legal review.
6. Switch to live keys, set `JOVAN_PAYMENTS_ENABLED=true`, and do one real
   low-value order end to end.

Webhook test locally:

```powershell
# Paystack dashboard → Webhooks → send a test event, or replay a real one.
# The endpoint returns 401 for a bad signature and 200 for a verified event.
```

## 5. Email

Supabase Auth sends confirmation and reset emails. The built-in sender is
heavily rate-limited: configure custom SMTP in Supabase → Authentication →
SMTP Settings (verify your sending domain first). Set the Site URL and the
redirect allowlist (`auth.html`, `password-reset.html`) in URL Configuration.

## 6. Payment and settlement flow

```
cart → checkout
  → POST /api/payments?action=initiate
      → place_order()  (locks stock, snapshots commission per line)
      → Paystack initialize (split shares per vendor)
  → buyer pays on Paystack
  → webhook + /api/payments?action=verify → confirm_payment()
  → order PAID, vendor fulfils in workspace
  → daily cron /api/cron/release → release_payouts()
  → payout record per vendor (split mode: money already at vendor)
```

Unpaid orders hold stock for 30 minutes, then the cron restocks and cancels
them.

## 7. Directory

```
api/               serverless routers (payments, ai-studio, admin, vendor) + _lib
assets/            favicon and public media
css/jovan.css      the whole design system
js/                core modules (auth, api, cart, money, ui, theme…)
js/pages/          one module per page
supabase/          migrations + seed
tests/             node --test unit tests
*.html             public, workspace, legal and error pages
DESIGN.md          design system
ASSUMPTIONS.md     what was assumed and why
SECURITY.md        controls, gaps, reporting
INCIDENT.md        incident response plan
LEGAL-TODO.md      placeholders and legal review checklist
OWNER-CHECKLIST.md what only the owner can do
REDIRECT-MAP.md    old URL → new URL
```

## 8. Payments and the legacy dashboard

- **Manual bank transfer:** customers can pay by transfer into the JOVAN
  collection account (default: Opay `08144438584`, account name JOVAN). The
  account is shown with copy buttons at checkout and on the order page. An
  order is only marked paid after a vendor (single-store order) or an admin
  confirms it in the workspace/console. Change the account in
  Admin → Settings → `payment_details`.
- **Platform commission** stays in that collection account. The vendor's share
  is settled through the payout ledger after delivery; an admin marks each
  payout paid after transferring it to the vendor's bank.
- If you also use Paystack checkout, set the Paystack settlement account to the
  same Opay account in the Paystack dashboard - JOVAN cannot change Paystack's
  bank settings.
- **Legacy dashboard:** the old vendor dashboard is restored read-only in
  spirit at `legacy/JOVAN/vendor/index.html` (linked from the vendor sidebar).
  It is the old app with its old sign-in, kept for reference.

## 9. Known limits

- No email delivery is wired for order receipts beyond Supabase auth emails
  (Resend hooks are configured but optional).
- No automated image optimisation; uploads are stored as given.
- Rate limiting of public endpoints (support form, AI Studio) relies on platform
  limits and AI credits; add an edge rate limiter before heavy traffic.
- AI Studio needs `ANTHROPIC_API_KEY` for real AI copy; otherwise it is honest
  template output.
- Realtime notifications use Supabase Realtime, with email/in-app fallback.
- The old site remains untouched at the repository root; this rebuild is in
  `jovan-rebuild/`.

## 10. Tests

```powershell
npm test
```

Covers Naira formatting/parsing, commission math, split-share rounding and
Paystack webhook signature verification.

## 11. Licence and credit

Built for JOVAN by TREVS DESIGN. JOVAN name and brand remain with their owner.
