# Incident response plan

Small team, so keep it short and do it in order. An incident is anything that
touches money, accounts or personal data: leaked keys, wrong payments, a
compromised admin, a webhook flood, or the database being exposed.

## Severity

| Level | Example | Response |
|---|---|---|
| **SEV1** | Service-role or Paystack secret leaked; data exposed; payments leaving wrong account | Act now, any hour |
| **SEV2** | Admin account compromised; RLS bug; webhook accepting forged events | Within 1 hour |
| **SEV3** | Spam, abusive store, single-user data issue | Same day |
| **SEV4** | Cosmetic or non-sensitive bug | Normal backlog |

## Roles (fill in real names)

- **Incident lead:** [NAME] - decides, writes the timeline.
- **Technical lead:** [NAME] - contains and fixes.
- **Communications:** [NAME] - customers, partners, regulator.
- Backup for each: [NAME].

## First 15 minutes

1. **Stop the bleeding, do not investigate first.**
   - Leaked secret: rotate it (Supabase → Settings → API; Paystack → Settings → API Keys; Vercel env).
   - Money problem: set `JOVAN_PAYMENTS_ENABLED=false` in Vercel and redeploy; pause payouts in Paystack.
   - Compromised admin: demote in SQL (`update profiles set role='customer' ...`), reset their password, revoke sessions.
   - Bad deploy: roll back in Vercel.
2. Write down the time, who is involved, and what you changed.
3. Open a private channel (not a public issue).
4. Do **not** delete logs or messages - they are evidence.

## Assess

- What data? (account, order, payment, bank metadata)
- Whose? (count and categories of people)
- Is it still happening?
- Is money affected? Reconcile Paystack and `payments`/`payouts` tables.

## Notify

- **Nigeria Data Protection Commission (NDPC):** a personal-data breach that
  poses risk must be reported within **72 hours** of becoming aware, under the
  NDPA 2023. Fill in facts, not guesses. [LEGAL ADVISER CONTACT].
- **Affected users:** email a plain-language notice if their data or money may
  be affected - what happened, what we did, what they should do (change
  password, check bank).
- **Paystack:** for payment or chargeback incidents.
- **Police / EFCC:** if fraud or extortion is involved.
- **Regulator / lawyer:** for a serious breach, ask before you publish details.

Never blame users, never speculate publicly, and never disclose another
person's data in a notice.

## Communication template

> Subject: A security notice about your JOVAN account
>
> We found a problem that may have affected your account on [DATE]. [One plain
> sentence about what happened.] We have [what we did]. You should [change your
> password / check your bank statement / nothing further]. We are sorry. If you
> have questions, reply to this email or contact orjijenickstar@gmail.com.

## After

Within 5 working days write a short postmortem: timeline, root cause, impact,
what worked, what to fix, owners and dates. Fix the top cause before anything
new ships. Keep it in the private repo, not in this public document.

## Quick references

- Supabase dashboard → Project Settings → API (rotate keys), Auth → Sessions (revoke).
- Paystack dashboard → Settings → API Keys & Webhooks; disable live mode if needed.
- Vercel → Project → Settings → Environment Variables; Deployments → Rollback.
- Database check:

```sql
select * from paystack_events order by created_at desc limit 20;
select * from payments where status = 'success' order by paid_at desc limit 20;
select * from payouts order by created_at desc limit 20;
select * from audit_logs order by created_at desc limit 50;
```
