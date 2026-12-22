# Merging BizLedger with JOVAN

Requested 21 Dec 2026: merge the two apps, keep the main JOVAN app and fold
BizLedger into it, then name it and "cover the rest".

## The two apps

| App | Where | Stack |
|---|---|---|
| JOVAN marketplace + admin | `C:\Users\USER\Desktop\JOVAN\jovan-rebuild` | Static HTML/ES modules + Vercel functions + Supabase |
| BizLedger finance dashboard | `C:\Users\USER\.grok\bizledger` | Next.js 16 + React 19 + Supabase SSR + Tailwind |

## The decision to make

A true code merge would mean rewriting one app into the other's stack. The
practical options are:

1. **Keep them separate, link them (recommended).** Deploy BizLedger as its
   own Vercel project (`jdashboard`), share the same Supabase project for
   sign-in, and add a "Finance" entry in the JOVAN admin panel. Each app keeps
   working; nothing is lost.
2. **Embed BizLedger inside JOVAN.** An iframe or route proxy inside the admin
   panel. Fast, but fragile on mobile and with auth.
3. **Port BizLedger's pages into JOVAN.** Full merge into the static app,
   rewriting its Next.js pages. The most work, and it would lose its React
   components until rewritten.

## Naming

Keep **JOVAN** as the marketplace and account. Name the finance area
**BizLedger** inside it ("JOVAN Admin → BizLedger"). Renaming the whole
platform to BizLedger would replace JOVAN's brand, which is not what the
marketplace is.

## What the merge needs (in order)

1. BizLedger's Supabase environment values added to Vercel by the owner (they
   are secrets in `bizledger/.env.local`; never pasted into chat).
2. Deploy BizLedger to Vercel as `jdashboard`.
3. Add the Finance link to `admin.html` / the admin sidebar.
4. Check every BizLedger page against real JOVAN payment data (orders,
   bundles, commission).
5. Add the web manifest, icons and service worker for install on a phone.

## Status

Plan only - not built. The blocker is step 1: only the owner can enter those
secrets in Vercel.
