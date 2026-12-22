# BizLedger architecture

## Stack

- Next.js 16 (App Router, **Cache Components enabled**), React 19, TypeScript, Tailwind v4
- Supabase: Postgres + RLS, Auth, Storage
- Vitest: unit tests (`tests/unit`) + database tests (`tests/db`, in-memory Postgres via PGlite)

## Non-negotiable rules

1. **Every record belongs to a business.** Every table has `business_id` and an RLS policy
   checking `public.is_business_member(business_id)`. Never query without going through the
   user's own Supabase client (`@/lib/supabase/server` or `/client`).
2. **Permissions are enforced on the server.** Page and server-action guards use
   `requireBusiness()` / `requireCapability()` from `@/lib/auth`, and profit-producing SQL
   functions re-check the role internally (`public.require_role`). Hiding a button is not
   security.
3. **Records are voided, never deleted.** No `DELETE` policies exist; use the `void_*` RPCs.
4. **Accounting rules live in `src/lib/accounting`** (client math) and in
   `supabase/migrations/0005_*.sql` (server truth). They must stay in step:
   - gross profit = revenue − cost of goods sold (cost snapshotted at time of sale)
   - net profit = gross profit − operating expenses
   - credit sales are sales but not cash until paid
   - buying stock is a cash outflow, never an expense
   - debt repayments are neither sales nor expenses

## Next.js 16 specifics (this version is not like older Next)

- `proxy.ts` at `src/` (not `middleware.ts`) refreshes the session and gates routes.
- `cacheComponents: true`: reading `cookies()`/`searchParams` **outside** a `<Suspense>`
  boundary is a build error. Every authenticated page is inside the shell's Suspense
  boundary; add a local `<Suspense>` if a page awaits `searchParams` itself.
- Server actions use `'use server'` in `src/actions/*` and **must** re-check auth.
- Never put secrets in `NEXT_PUBLIC_*`.

## Layout of the code

```
src/
  proxy.ts                     session refresh + redirects
  app/
    page.tsx                   landing page
    (auth)/login|signup|forgot-password
    onboarding/                create first business
    (app)/                     authenticated shell (sidebar + top bar + bottom nav)
      dashboard/ sales/ expenses/ inventory/ debts/ reports/ settings/ more/
    admin/                     super-admin panel
    api/paystack/webhook/      billing webhook (service role)
  actions/                     server actions, one file per domain
  components/
    ui/                        primitives: Button, Card, Field, Badge, Table, Modal, states
    shell/                     sidebar, top bar, business switcher, nav
    <feature>/                 feature components (client unless noted)
  lib/
    accounting/                pure money maths (unit tested)
    supabase/                  client.ts (browser), server.ts (user session), admin.ts (service role)
    auth.ts                    requireUser / requireBusiness / requireCapability
    permissions.ts             can(role, capability) + capability list
    format.ts                  money, dates, WhatsApp links
    types.ts                   database row types
supabase/migrations/           SQL, applied in filename order
tests/unit/                    accounting maths
tests/db/                      RLS + accounting against real SQL
```

## Conventions

- **Money**: plain `number`, 2 dp, always through `round2()` from `@/lib/accounting/money`.
  Format for display with `formatMoney(value, { currency })`.
- **Colour**: navy `#0b2545` + white + teal accent. Semantic `positive` / `negative` /
  `warning` tokens only for money states. Dark mode is `.dark` on `<html>`.
- **Mobile first**: every tap target ≥ 44px (`.tap`), bottom nav on phones, tables collapse
  into stacked rows below `sm`.
- **Plain language**: "Money owed to me", not "Accounts receivable".
- **States**: every list needs an empty state with a primary action, every async boundary a
  skeleton, every form an error message via `FormMessage`.

## Tests

```bash
npm test          # everything
npm run test:unit # money maths
npm run test:db   # row level security + accounting rules in SQL
npm run typecheck
```

Database tests boot an in-memory Postgres, apply `supabase/migrations/*`, then act as real
users via `asUser(db, userId, fn)` (sets `auth.uid()` and `SET ROLE authenticated`).
**Do not edit migrations without saying so** - they are shared.
