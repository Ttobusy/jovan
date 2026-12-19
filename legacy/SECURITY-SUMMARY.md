# JOVAN security summary

This is an implementation and deployment checklist, not a penetration-test certificate, legal opinion, or claim of NDPA or WCAG compliance.

## Implemented in the application

- Public storefront JSON removes bank, payout, and vendor-email fields before publishing. `SUPABASE_SECURITY_HARDENING.sql` also strips those fields from existing public rows and every subsequent write.
- Email confirmation is enforced by the supported Supabase setup, server API guards, and restrictive RLS policies for vendor writes. The signup flow explains confirmation and can resend the email. Password reset uses Supabase's recovery flow.
- Supabase stores and verifies account passwords; the application removes legacy plaintext password fields from browser profiles and does not use them to authenticate.
- Vendors can enroll a TOTP authenticator. Server routes require an AAL2 session when a vendor has a verified factor, and sign-in prompts for the code.
- Vercel responses include HSTS, CSP, anti-framing, MIME-sniffing, referrer, and permissions-policy headers.
- Existing server routes authenticate Supabase sessions, check roles and record ownership, and use server-only service credentials for private financial and verification data.
- Vendor verification documents use a private storage bucket and short-lived administrator access links.

## Required before production

- Apply all Supabase migrations in the order documented in `SUPABASE_SETUP.md`; verify the public-store scrub and RLS behavior using anonymous, customer, vendor, and administrator accounts.
- Enable email confirmation, configure SMTP delivery, set a 10-character minimum password, configure Supabase Auth rate limits, and allowlist only the production auth/recovery redirects.
- Keep service-role, Paystack, Anthropic, and cron secrets in server-side environment variables. Rotate any key previously exposed outside the server.
- Configure external uptime/error monitoring, encrypted off-site backups, and a tested restore procedure. These services are not configured by this codebase.
- Have Nigerian counsel review privacy, consent, retention, deletion, payment, vendor-verification, and dispute practices.

## Not yet implemented

- Self-service data export and account erasure/retention workflow.
- Automated verification-document retention/deletion.
- Configured Sentry, uptime/status page, automated off-site backup, and restore-test automation.
- A complete independent security assessment, NDPA legal review, and verified LCP measurement under a 3G profile.

Treat these remaining items as launch blockers where required by the data or risk profile. A security header or checklist does not replace testing the deployed Supabase policies and Vercel environment.
