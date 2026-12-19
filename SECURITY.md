# Security

## Reporting

Do not open a public issue for a vulnerability. Email **orjijenickstar@gmail.com** with
the page, steps to reproduce, and impact. We aim to acknowledge within 2
business days. Do not test against real customers, orders, or money.

## Secrets

| Secret | Lives | Never |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel env only | in `js/env.js`, HTML, or git |
| `PAYSTACK_SECRET_KEY` | Vercel env only | in the browser |
| `CRON_SECRET` | Vercel env | in client code |
| `ANTHROPIC_API_KEY`, `RESEND_API_KEY` | Vercel env | in the browser |
| Supabase anon key, Paystack public key | `js/env.js` | paired with a secret |

`.env*` files are git-ignored. Rotate keys immediately if one leaks (see
`INCIDENT.md`).

## Controls in this codebase

- **Row-level security** on every table, default deny. Public reads go through
  narrowly-scoped views (`public_vendors`, `public_products`).
- **Money functions are server-only**: `place_order`, `confirm_payment`,
  `release_payouts`, `cancel_unpaid_order`, `expire_pending_orders` and
  `consume_ai_credit` are revoked from `anon`/`authenticated` and granted only to
  `service_role`.
- **Commission is snapshotted** per order line in the database under stock
  locks. Prices are never trusted from the browser.
- **Roles are database-owned.** Signup metadata can only choose customer or
  vendor; admin exists only by SQL. Triggers stop users promoting themselves or
  editing plan/commission/payout fields.
- **Paystack webhook**: HMAC SHA512 signature checked with `timingSafeEqual`
  before parsing; events are stored idempotently (`event_key` unique); the
  amount must match the order total before an order is marked paid.
- **Payment verification** is server-side (`/transaction/verify/:reference`)
  and checks that the order belongs to the signed-in customer.
- **No card data** touches JOVAN. Paystack hosts checkout.
- **Bank details**: only bank name and last four digits are stored. Full
  details live at Paystack.
- **Storage** buckets are public for images only; writes are restricted to the
  user's own folder (`auth.uid()`).
- **CSP + headers** in `vercel.json` (no inline scripts, `object-src 'none'`,
  frame denial, HSTS).
- **Audit logs** for admin actions and vendor plan/payout changes.
- **Admin console is not trusted**: every mutation re-checks the admin role on
  the server.
- **AI prompts** are length-limited; output is validated and coerced before
  storage. No HTML from the model is rendered unescaped.

## Known gaps (fix before high traffic / full launch)

1. **Rate limiting** is not implemented in-app. The support form and AI Studio
   rely on Supabase/API limits and AI credits. Add an edge rate limiter (e.g.
   Vercel Firewall / Upstash) before promotion.
2. **Vendor table column exposure.** RLS limits rows, not columns: a signed-in
   customer could query a published vendor row and read `owner_id`,
   `paystack_subaccount_code`, `commission_override_bps` and delivery settings.
   These are not payment secrets, but they are not public either. Fix by moving
   private fields to a `vendor_private` table or using column grants plus a
   `my_vendor()` RPC. Documented rather than hidden.
3. **Order line fields for customers.** A customer can read `commission_kobo`
   and `vendor_net_kobo` on their own order lines. Commission rates are public,
   but a limited customer view is the cleaner design.
4. **No MFA enforcement** for vendors/admins. Supabase supports TOTP; enable it
   for admin accounts.
5. **Support tickets** accept anonymous inserts by design (contact form). Spam
   protection is a gap until rate limiting/captcha is added.
6. **Email confirmation** depends on Supabase settings. Keep "Confirm email"
   enabled in production.
7. **Split payments are not escrow.** A vendor receives their share at
   checkout. Refunds depend on Paystack, the vendor's balance, and the law.
8. **No antivirus scanning** of uploaded images. Storage restricts type by
   client validation; add server-side scanning if abuse becomes likely.

## Before production checklist

- [ ] Rotate all test keys, use live Paystack keys.
- [ ] Set strong unique `CRON_SECRET`.
- [ ] Enable MFA on admin accounts; remove unused admins.
- [ ] Review Supabase Auth settings (confirm email, password length ≥ 10,
      redirect allowlist, rate limits, custom SMTP).
- [ ] Enable Supabase backups and test a restore.
- [ ] Add rate limiting for public endpoints.
- [ ] Re-run `npm test` and a full manual purchase/refund in test mode.
- [ ] Legal review complete (`LEGAL-TODO.md`).
