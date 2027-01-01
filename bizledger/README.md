# BizLedger

Sales, stock, expenses, debts and payroll for small businesses, with a task bot each owner names. Next.js 16, React 19, Supabase.

- What it does and how to pitch it: [docs/PITCH.md](docs/PITCH.md)
- Design rules: [DESIGN.md](DESIGN.md)
- How the code is organised: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Try it on this computer, with no accounts
```bash
npm install
npm run dev:local
```
Open http://localhost:3000. This runs the real database rules in memory with sample data, and forgets everything when you stop it. It never touches the live database.

Sign in as `owner@local.test` / `local-owner-123`, or as staff with `staff@local.test` / `local-staff-123`.

## Run it against Supabase
Copy `.env.example` to `.env.local`, fill it in, then `npm run dev`.

## Put it live
1. Back up the live database.
2. Apply `supabase/migrations/0009`, `0010`, `0011`, `0012` and `0013`, in that order. They add tables and replace report functions. They don't delete records.
3. In Vercel, add `ANTHROPIC_API_KEY` to turn on free-form chat. Without it the bot still runs its built-in commands.
4. Fill in `src/content/company.ts`, then deploy.

## Checks
```bash
npm run typecheck
npm run lint
npm run test:unit
npm run test:db
npm run build
```
