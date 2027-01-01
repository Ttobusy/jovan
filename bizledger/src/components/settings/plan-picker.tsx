"use client";

import { useActionState, useState } from "react";
import { payForPlanAction } from "@/actions/billing";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { cn } from "@/lib/cn";
import { PLANS, type Plan } from "@/lib/plans";

const NOTE: Record<Plan["code"], string> = { yearly: "Twelve months for the price of ten", monthly: "Pay a month at a time" };
const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

export function PlanPicker({ current, adding, online, transfer }: { current: string | null; adding: boolean; online: boolean; transfer: boolean }) {
  const [code, setCode] = useState<string>(current === "monthly" ? "monthly" : "yearly");
  const [state, action, pending] = useActionState(payForPlanAction, {});
  const chosen = PLANS.find((p) => p.code === code)!;
  return (
    <form action={action} className="space-y-4">
      <fieldset>
        <legend className="sr-only">Choose a plan</legend>
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border-strong">
          {[...PLANS].reverse().map((p) => (
            <label key={p.code} className={cn("flex min-h-16 cursor-pointer items-center gap-3 px-4 py-3 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent", code === p.code && "bg-surface-2")}>
              <input type="radio" name="plan" value={p.code} checked={code === p.code} onChange={() => setCode(p.code)} className="size-5 shrink-0 accent-[var(--accent)]" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{p.name}</span>
                <span className="block text-sm text-muted">{NOTE[p.code]}</span>
              </span>
              <span className="tnum text-lg font-bold">{naira(p.naira)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormMessage>{state.error}</FormMessage>
      <div className="flex flex-wrap gap-3">
        {online && (
          <Button type="submit" name="how" value="online" size="lg" loading={pending} disabled={pending} className="w-full sm:w-auto">
            Pay {naira(chosen.naira)}{transfer && " online"}
          </Button>
        )}
        {transfer && (
          <Button type="submit" name="how" value="transfer" size="lg" variant={online ? "secondary" : "primary"} loading={pending} disabled={pending} className="w-full sm:w-auto">
            Pay {online ? "" : `${naira(chosen.naira)} `}by bank transfer
          </Button>
        )}
      </div>
      <p className="text-sm leading-relaxed text-muted">
        {online && "Online, you pay on Paystack's page, and your card details never reach BizLedger. "}
        {transfer && "We check transfers by hand, so a plan paid that way starts once we see the money. "}
        This is one payment: nothing is charged again by itself.
        {adding && " The time you pay for is added after the days you already have."}
      </p>
    </form>
  );
}
