# Assumptions record

The brief for this rebuild arrived as a master prompt in Parts 0–20, but the
pasted text was **truncated in transit**: only the summary of Parts 0–3 survived.
Parts 1–19 and the module order in Part 20 are **not available** in this
workspace. We searched for the original text before building:

- the project folder and its `backup-original-pages/`, `new-website/`,
  `Default Project/`, `supabase/` and `.github/skills/` files;
- the OpenCode session database and logs;
- the local git object store.

Nothing contained the missing Parts. The owner confirmed to proceed with
efficient, documented choices rather than stop the build. If the original Parts
are supplied later, this file is where they should be reconciled.

## What the rebuild keeps (recovered from the existing workspace)

- The name **JOVAN** and the brand palette: warm paper, ink, terracotta, gold.
- Naira-first money handling.
- The core idea: a Nigerian multi-vendor marketplace + storefront builder.
- Paystack as the payment provider, with split/payout questions open.
- AI Studio, vendor dashboards, customer dashboards, admin, commissions,
  optional plans, legal pages, public storefronts.

Everything else - structure, visuals, copy, payment flow, dashboards, AI Studio
- is new, as the brief required.

## Owner decisions (answered 19 Dec 2026)

| Question | Decision | Effect |
|---|---|---|
| Monetization model | **Commission + optional Pro and Featured plans** | Free store by default; plans are optional. |
| Paystack mode | **"Do what is best" → split mode** | Vendor share splits at checkout; `hold` mode is supported in code paths and documented. |
| Domain and support email | **"Do what is best" → placeholders** | `example.com` / `support@example.com` until the owner supplies real values (in `OWNER-CHECKLIST.md`). |
| Founding Vendor offer (30 cap) | **Dropped** (also "owner will decide") | Not built. Can be re-added later. |
| Customer first-order incentive | **"Do what is best" → not built** | No incentive; flagged for the owner. |

## Assumed module order (stands in for the missing Part 20)

1. Foundation - design system, schema, RLS, server functions
2. Accounts and auth
3. Vendor onboarding and workspace
4. Catalog and products
5. Marketplace discovery
6. Cart and checkout
7. Orders and fulfilment
8. Payments, commission and payouts
9. Plans, featured placement and pricing
10. AI Studio
11. Customer account
12. Admin console
13. Support and trust
14. Legal and compliance
15. Landing page (built last, from real components)

## Assumed pricing and rates (all editable by the owner)

| Setting | Assumed value | Where to change |
|---|---|---|
| Commission range | 7%–22% by category | Admin → Settings → Commission rates |
| Fashion / Beauty / Home / Others | 12% / 15% / 12% / 15% | same |
| Electronics / Food / Crafts / Digital / Services | 7% / 10% / 10% / 20% / 15% | same |
| Pro plan | ₦12,500 / month | Admin → Settings → `pricing` JSON |
| Featured placement | ₦5,000 / 30 days | same |
| AI Studio standalone | ₦9,500 / month | same |
| AI drafts | 5 free / 20 on Pro per month | `ai_usage` limit logic |
| Settlement release | 7 days after delivery | `pricing.payout_release_days` |
| Unpaid order expiry | 30 minutes | `expire_pending_orders` |

These are starting assumptions, not facts from the brief. They are benchmarked
to the public 7–22% range that the existing JOVAN site displays.

## Technical assumptions

- **Stack:** static HTML/CSS/ES modules on Vercel + Vercel Node functions +
  Supabase (Postgres, Auth, Storage) + Paystack. This matches the workspace's
  existing stack, so the owner can deploy without buying new services.
- **Split payments:** each vendor gets a Paystack subaccount. Per-transaction
  percentage shares are sent to Paystack; the platform keeps the remainder. A
  dashboard-configured `JOVAN_SPLIT_CODE` can override this.
- **AI Studio:** calls Anthropic when `ANTHROPIC_API_KEY` is set. Without a key
  it returns a deterministic, clearly-labelled template draft - never a fake AI
  claim.
- **Domain:** `example.com` placeholders until supplied.
- **No animations toggle** and **no animations page**, per the owner's latest
  instruction. Motion is always on and respects `prefers-reduced-motion`.
- The rebuild lives in `jovan-rebuild/` so the existing site is untouched.
