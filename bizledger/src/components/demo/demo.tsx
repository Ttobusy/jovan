"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BotProvider, useBot } from "@/components/bot/bot-provider";
import { BotMark } from "@/components/bot/bot-mark";
import { Brief } from "@/components/bot/brief";
import { StatCard } from "@/components/dashboard/stat-card";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { PageSkeleton } from "@/components/ui/states";
import { buildBrief, type BriefItem } from "@/lib/bot/brief";
import { runCommands } from "@/lib/bot/commands";
import { BotQuestion, periodName } from "@/lib/bot/propose";
import { rangeOf } from "@/lib/bot/range";
import { PERIOD_LABEL, type Args, type BotReply, type ChatTurn, type PayrollView, type Period, type WriteTool } from "@/lib/bot/types";
import { DemoShop } from "@/lib/demo/store";
import { cn } from "@/lib/cn";
import { formatMoney, formatRelative, overduePhrase } from "@/lib/format";

export const BOT_NAME_KEY = "bl-bot-name";
const SUGGESTIONS = ["Spent 5,000 on fuel", "Sold 2 rice to Mama Tolu, paid 10k", "Prepare payroll", "Who owes me?"];
const TABS = ["Overview", "Sales", "Stock", "Owed", "Payroll"] as const;
const never = () => () => {};

export function Demo() {
  // Dates and the saved name exist only in the browser, so draw it there.
  const ready = useSyncExternalStore(never, () => true, () => false);
  return ready ? <DemoApp /> : <div className="mx-auto max-w-6xl p-4 sm:p-6"><PageSkeleton /></div>;
}

function DemoApp() {
  const [shop] = useState(() => new DemoShop());
  const [name] = useState(() => { try { return localStorage.getItem(BOT_NAME_KEY); } catch { return null; } });
  const drafts = useRef(new Map<string, { tool: WriteTool; args: Args }>());

  const send = useCallback(async (text: string, history: ChatTurn[] = []): Promise<BotReply> => {
    await new Promise((r) => setTimeout(r, 450));
    const { drafts: made, ...reply } = await runCommands(shop, text, history.filter((h) => h.role === "user").map((h) => h.text));
    return {
      ...reply,
      proposals: made.map((d) => {
        const id = crypto.randomUUID();
        drafts.current.set(id, d);
        return { id, tool: d.tool, title: d.title, details: d.details, status: "proposed" as const };
      }),
    };
  }, [shop]);

  const decide = useCallback(async (id: string, approve: boolean) => {
    const draft = drafts.current.get(id);
    drafts.current.delete(id);
    if (!draft) return { status: "failed" as const, result: "This was already decided." };
    if (!approve) return { status: "declined" as const, result: "Declined. Nothing was saved." };
    try {
      return { status: "done" as const, result: await shop.execute(draft.tool, draft.args) };
    } catch (e) {
      return { status: "failed" as const, result: e instanceof Error || e instanceof BotQuestion ? e.message : "That didn't work." };
    }
  }, [shop]);

  return (
    <BotProvider name={name} tourDone={false} home="/demo" suggestions={SUGGESTIONS} send={send} decide={decide} finishTour={() => {}}
      rename={async (n) => { try { localStorage.setItem(BOT_NAME_KEY, n); } catch {} return {}; }}>
      <Screen shop={shop} />
    </BotProvider>
  );
}

function Screen({ shop }: { shop: DemoShop }) {
  const version = useSyncExternalStore(shop.subscribe, shop.snapshot, shop.snapshot);
  const bot = useBot();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [period, setPeriod] = useState<Period>("week");
  const [view, setView] = useState<{ brief: BriefItem[]; payroll: PayrollView } | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all([buildBrief(shop), shop.payroll()]).then(([brief, payroll]) => live && setView({ brief, payroll }));
    return () => { live = false; };
  }, [shop, version]);
  const range = rangeOf(period);
  const s = shop.numbers(range.from, range.to);
  const money = (n: number) => formatMoney(n, { currency: "NGN", compactDecimals: true });
  const ask = (label: string, text: string) => <Button variant="secondary" onClick={() => bot.ask(text)}>{label}</Button>;

  return (
    <div className="min-h-dvh bg-canvas pb-28 lg:pb-12">
      <header className="bg-field text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="flex min-h-11 items-center gap-3"><Logo /><span className="font-display text-lg font-semibold">{shop.businessName}</span></Link>
          <p className="order-3 w-full text-sm text-white/85 sm:order-none sm:w-auto sm:flex-1">An invented shop. Nothing you do here is saved.</p>
          <Link href="/signup" className="ml-auto inline-flex h-11 items-center rounded-xl bg-paper px-4 text-sm font-semibold text-slip-ink hover:bg-slip-mint">Start with my business</Link>
        </div>
        <nav aria-label="Demo" data-tour="more" className="relative mx-auto flex max-w-6xl gap-1 overflow-x-auto scrollbar-none px-3 sm:px-5">
          {TABS.map((t) => (
            <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)}
              className={cn("h-12 flex-1 rounded-t-xl px-2 text-sm font-semibold sm:flex-none sm:px-5", tab === t ? "bg-canvas text-ink" : "text-white/85 hover:bg-white/10")}>{t}</button>
          ))}
        </nav>
      </header>

      <main key={tab} className="page-in mx-auto max-w-6xl px-4 pt-6 sm:px-6">
        {tab === "Overview" && (
          <>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <h1 className="page-title">How the shop is doing</h1>
              <div role="group" aria-label="Dates" className="flex gap-1.5">
                {(["today", "week", "month"] as const).map((p) => (
                  <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={cn("h-11 rounded-xl border px-4 text-sm font-semibold", period === p ? "border-field bg-field text-white dark:border-accent dark:bg-accent" : "border-border-strong bg-surface")}>{p === "week" ? "7 days" : p === "today" ? "Today" : "This month"}</button>
                ))}
              </div>
            </div>
            <div data-tour="numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Sales" value={s.sales} currency="NGN" highlight footnote={`${s.salesCount} sales ${PERIOD_LABEL[period]}`} />
              <StatCard label="Net profit" value={s.netProfit} currency="NGN" footnote="After cost of goods and running costs" />
              <StatCard label="Cash received" value={s.cash} currency="NGN" footnote="Money that came in" />
              <StatCard label="Owed to you" value={s.owedToMe} currency="NGN" footnote="Unpaid balances" />
            </div>
            <div className="mt-5 grid gap-5 lg:grid-cols-2">
              <Brief items={view?.brief ?? []} />
              <Card><CardPad><CardHeader title="Sales and running costs" description="The last 14 days" className="mb-2" /><TrendChart days={shop.days()} currency="NGN" /></CardPad></Card>
            </div>
          </>
        )}
        {tab === "Sales" && (
          <List title="Sales" action={ask("Sell something", "Sold 1 milo and 2 sugar")}>
            {shop.sales.filter((x) => !x.voided).reverse().slice(0, 15).map((x) => <Row key={x.no} a={x.items.map((i) => `${i.qty} × ${i.name}`).join(", ")} b={`${x.no}, ${formatRelative(x.at)}${x.customer ? `, ${x.customer}` : ""}${x.paid < x.total ? `, ${money(x.total - x.paid)} owed` : ""}`} v={money(x.total)} />)}
          </List>
        )}
        {tab === "Stock" && (
          <List title="Stock" action={ask("Restock milk", "Restock 12 peak milk at 5,300 each")}>{shop.products.filter((p) => !p.off).map((p) => <Row key={p.id} a={p.name} b={`Sells at ${money(p.price)}, costs ${money(p.cost)}${p.qty <= p.threshold ? ". Running low" : ""}`} v={`${p.qty} left`} />)}</List>
        )}
        {tab === "Owed" && (
          <List title="Money owed" action={ask("Draft reminders", "remind everyone")}>{shop.owed.filter((d) => d.balance > 0).map((d) => <Row key={d.id} a={d.name} b={new Date(d.due) < new Date() ? overduePhrase(d.due) : `Due ${formatRelative(d.due)}`} v={money(d.balance)} />)}{shop.owing.filter((d) => d.balance > 0).map((d) => <Row key={d.id} a={d.name} b="You owe them" v={money(d.balance)} />)}</List>
        )}
        {tab === "Payroll" && view && (
          <List title={`${periodName(view.payroll.period)} payroll`} action={view.payroll.status === "none" ? ask("Prepare it", "prepare payroll") : view.payroll.status === "draft" ? ask("I've paid everyone", "mark payroll as paid") : <span className="stamp bg-paper text-xl">Paid</span>}>
            {shop.staff.map((p) => { const i = view.payroll.people.find((x) => x.itemId === p.id); return <Row key={p.id} a={p.name} b={[p.job, i?.bonus ? `bonus ${money(i.bonus)}` : "", i?.deduction ? `less ${money(i.deduction)}` : ""].filter(Boolean).join(", ")} v={money(i?.net ?? p.salary)} />; })}
          </List>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-border bg-surface p-3 lg:hidden" style={{ paddingBottom: "max(.75rem, env(safe-area-inset-bottom))" }}>
        <button type="button" data-tour="bot" onClick={bot.open} className="flex h-12 flex-1 items-center justify-center gap-3 rounded-xl bg-field font-semibold text-white"><BotMark name={bot.name} size={26} /><span className="truncate">Ask {bot.name}</span></button>
      </div>
    </div>
  );
}

function List({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <div className="mx-auto max-w-3xl"><div className="mb-4 flex min-h-11 flex-wrap items-center justify-between gap-3"><h1 className="page-title">{title}</h1>{action}</div><Card><ul className="divide-y divide-border px-4 sm:px-5">{children}</ul></Card></div>;
}
function Row({ a, b, v }: { a: string; b: string; v: string }) {
  return <li className="flex items-center gap-4 py-3.5"><div className="min-w-0 flex-1"><p className="font-medium">{a}</p><p className="text-sm text-muted">{b}</p></div><span className="tnum shrink-0 font-semibold">{v}</span></li>;
}
