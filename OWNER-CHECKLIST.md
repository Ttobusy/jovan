# Owner checklist

Things only you (the account owner) can do. Tick them off before launch.

## Domain and identity

- [ ] Buy the real domain and connect it in Vercel.
- [ ] Decide the real support email and create the inbox.
- [ ] Replace `example.com` / `support@example.com` in `js/env.js`,
      `.env.example`, `platform_settings.public_site` (admin console) and every
      legal page (`LEGAL-TODO.md`).
- [ ] Fill legal entity name, CAC address and jurisdiction.
- [ ] Replace the placeholder social card / Open Graph image.

## Paystack

- [ ] Create the Paystack business account and complete KYC.
- [ ] Get approval in writing for marketplace split payments and (only if you
      choose hold mode) for holding and releasing funds.
- [ ] Set the webhook to `https://YOUR-DOMAIN/api/payments/webhook`.
- [ ] Add live keys to Vercel env, then set `JOVAN_PAYMENTS_ENABLED=true`.
- [ ] Connect your own bank (platform subaccount or main account) for commission.
- [ ] Run one real low-value order, verify the split, refund it, and reconcile.
- [ ] Confirm Paystack's own processing-fee schedule and who bears it.

## Supabase

- [ ] Create the project and run the migrations in order + seed.
- [ ] Configure Auth: confirm email ON, password length ≥ 10, Site URL and
      redirect allowlist (`auth.html`, `password-reset.html`).
- [ ] Verify your sending domain and set custom SMTP (built-in email is
      rate-limited).
- [ ] Enable database backups (and test a restore).
- [ ] Create your admin user, then demote/remove test admins.
- [ ] Enable MFA on admin and owner accounts.

## Deploy

- [ ] Add every environment variable from `.env.example` to Vercel.
- [ ] Set `JOVAN_SITE_URL` and `CRON_SECRET`.
- [ ] Deploy and check the security headers.
- [ ] (Optional) Add `ANTHROPIC_API_KEY` for real AI Studio copy.
- [ ] Point the old site's redirects at the new deployment (`REDIRECT-MAP.md`).

## Product decisions still open

- [ ] Confirm or change the commission rates (currently 7–22% by category).
- [ ] Confirm or change plan prices: Pro ₦12,500/month, Featured ₦5,000/30 days,
      AI Studio ₦9,500/month.
- [ ] Founding Vendor offer: currently dropped. Re-add it only if you want it.
- [ ] Customer first-order incentive: not built. Decide if you will fund one.

## Legal and finance

- [ ] Have a Nigerian lawyer review every document in `LEGAL-TODO.md`.
- [ ] Arrange accounting/VAT treatment for commission.
- [ ] Register with the NDPC if counsel advises it.
- [ ] Write your record-retention dates into the privacy policy.

## Marketing and old links

- [ ] Update bios and links (Instagram, WhatsApp, X) to the new domain.
- [ ] Keep old store links working via the redirects, or tell customers.
- [ ] Publish your first store and product yourself as a smoke test.
