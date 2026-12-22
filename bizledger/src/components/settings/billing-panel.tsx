"use client";

import { Check, CreditCard, ExternalLink, ShieldCheck } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { cancelSubscription, startCheckout, type BillingState } from "@/actions/billing";
import { PLANS, TRIAL_DAYS } from "@/lib/plans";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";

export interface SubscriptionInfo {
  plan_code: string;
  status: string;
  interval: string;
  amount: number;
  current_period_end: string | null;
  trial_ends_at: string | null;
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" });
}

function daysLeft(value: string | null): number | null {
  if (!value) return null;
  const ms = new Date(value).getTime() - Date.now();
  if (Number.isNaN(ms)) return null;
  return Math.ceil(ms / 86_400_000);
}

const initialState: BillingState = {};

export function BillingPanel({ subscription }: { subscription?: SubscriptionInfo | null }) {
  const [state, action, pending] = useActionState(startCheckout, initialState);
  const [cancelState, cancelAction, cancelPending] = useActionState(
    async () => cancelSubscription(),
    initialState as BillingState,
  );
  const [confirming, setConfirming] = useState(false);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const sub = subscription ?? null;
  const trialDays = sub?.trial_ends_at ? daysLeft(sub.trial_ends_at) : null;
  const isTrialing = sub?.status === "trial";
  const isActive = sub?.status === "active";
  const isCancelled = sub?.status === "cancelled";
  const isSuspended = sub?.status === "suspended";

  // Coming back from Paystack: confirm the reference with Paystack directly.
  useEffect(() => {
    const reference = new URLSearchParams(window.location.search).get("reference");
    if (!reference) return;

    let cancelled = false;
    (async () => {
      setConfirming(true);
      try {
        const { confirmPayment } = await import("@/actions/billing");
        const result = await confirmPayment(reference);
        if (cancelled) return;
        setConfirmMessage(result.message ?? null);
        setConfirmError(result.error ?? null);
        if (result.message) {
          // Drop the reference from the URL so a refresh does not re-run it.
          window.history.replaceState({}, "", window.location.pathname);
        }
      } catch {
        if (!cancelled) setConfirmError("Could not confirm the payment. Refresh to try again.");
      } finally {
        if (!cancelled) setConfirming(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-5">
      {/* Current plan */}
      <Card>
        <CardPad>
          <CardHeader
            title="Your plan"
            description={
              isTrialing
                ? "Full access during the trial - no card on file."
                : "Everything is unlocked on this plan."
            }
            action={
              <div className="flex items-center gap-2">
                <StatusBadge status={isTrialing ? "trial" : (sub?.status ?? "trial")} />
                <Badge tone="navy">
                  {(sub?.plan_code ?? "trial") === "yearly"
                    ? "Yearly"
                    : (sub?.plan_code ?? "trial") === "monthly"
                      ? "Monthly"
                      : "Trial"}
                </Badge>
              </div>
            }
          />

          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs font-medium text-muted">Renews / ends</dt>
              <dd className="tnum mt-1 text-sm font-semibold">
                {formatDate(sub?.current_period_end ?? sub?.trial_ends_at ?? null)}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs font-medium text-muted">Amount</dt>
              <dd className="tnum mt-1 text-sm font-semibold">
                {sub && sub.amount > 0
                  ? `₦${sub.amount.toLocaleString("en-NG")} / ${sub.interval}`
                  : "Free during trial"}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs font-medium text-muted">
                {isTrialing ? "Trial days left" : "Status"}
              </dt>
              <dd className="tnum mt-1 text-sm font-semibold">
                {isTrialing
                  ? trialDays != null
                    ? `${trialDays} day${trialDays === 1 ? "" : "s"}`
                    : "—"
                  : isCancelled
                    ? "Ends at period end"
                    : isSuspended
                      ? "Suspended"
                      : "Active"}
              </dd>
            </div>
          </dl>

          {confirming && (
            <p className="mt-4 flex items-center gap-2 text-sm text-muted">
              <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Confirming your payment with Paystack…
            </p>
          )}
          {confirmMessage && (
            <div className="mt-4">
              <FormMessage type="success">{confirmMessage}</FormMessage>
            </div>
          )}
          {confirmError && (
            <div className="mt-4">
              <FormMessage>{confirmError}</FormMessage>
            </div>
          )}
          {state.error && (
            <div className="mt-4">
              <FormMessage>{state.error}</FormMessage>
            </div>
          )}
          {cancelState.message && (
            <div className="mt-4">
              <FormMessage type="info">{cancelState.message}</FormMessage>
            </div>
          )}
          {cancelState.error && (
            <div className="mt-4">
              <FormMessage>{cancelState.error}</FormMessage>
            </div>
          )}
        </CardPad>
      </Card>

      {/* Plans */}
      <div className="grid gap-4 sm:grid-cols-2">
        {PLANS.map((plan) => {
          const isCurrent =
            (sub?.plan_code ?? "trial") === plan.code && (isActive || isTrialing);
          return (
            <Card key={plan.code} className={isCurrent ? "border-accent/60 ring-1 ring-accent/30" : ""}>
              <CardPad className="flex h-full flex-col">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{plan.name}</h3>
                  {plan.savingPercent && (
                    <Badge tone="accent">Save {plan.savingPercent}%</Badge>
                  )}
                  {isCurrent && <Badge tone="positive">Current</Badge>}
                </div>

                <p className="mt-3">
                  <span className="tnum text-3xl font-bold tracking-tight">
                    ₦{plan.naira.toLocaleString("en-NG")}
                  </span>
                  <span className="text-sm text-muted"> / {plan.interval}</span>
                </p>
                <p className="mt-1 text-sm text-muted">{plan.blurb}</p>

                <ul className="mt-4 flex-1 space-y-2 text-sm">
                  {[
                    "Every feature unlocked",
                    "Unlimited sales and products",
                    "PDF and Excel export",
                    "Your logo and brand colour",
                  ].map((line) => (
                    <li key={line} className="flex gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-positive" />
                      <span className="text-muted">{line}</span>
                    </li>
                  ))}
                </ul>

                <form action={action} className="mt-5">
                  <input type="hidden" name="plan" value={plan.code} />
                  <Button
                    type="submit"
                    variant={isCurrent ? "secondary" : "primary"}
                    block
                    loading={pending}
                    disabled={isCurrent || isSuspended}
                  >
                    {isCurrent
                      ? "Your current plan"
                      : isSuspended
                        ? "Account suspended"
                        : `Switch to ${plan.name.toLowerCase()}`}
                  </Button>
                </form>
              </CardPad>
            </Card>
          );
        })}
      </div>

      {/* Payment + cancellation */}
      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Payment"
            description="Card, bank transfer or USSD through Paystack. We never see your card details."
          />

          <div className="flex items-start gap-3 rounded-xl bg-surface-2 p-3.5 text-sm">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-positive" />
            <p className="text-muted">
              Payments are processed by Paystack. Your plan updates the moment payment is
              confirmed, and you get a receipt by email.
            </p>
          </div>

          {isActive && !isCancelled && (
            <form
              action={cancelAction}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"
            >
              <div>
                <p className="text-sm font-semibold">Stop auto-renewal</p>
                <p className="text-xs text-muted">
                  You keep access until {formatDate(sub?.current_period_end ?? null)}.
                </p>
              </div>
              <Button type="submit" variant="ghost" size="sm" loading={cancelPending}>
                Cancel plan
              </Button>
            </form>
          )}

          <p className="flex items-center gap-2 text-xs text-faint">
            <CreditCard className="size-3.5" />
            Need an invoice or have a payment issue?{" "}
            <a
              href="mailto:support@bizledger.app"
              className="inline-flex items-center gap-1 font-medium text-accent-ink hover:underline"
            >
              Contact support
              <ExternalLink className="size-3" />
            </a>
          </p>
        </CardPad>
      </Card>

      <p className="text-center text-xs text-faint">
        During your {TRIAL_DAYS}-day trial you are not charged anything. If you do nothing at the
        end, the account simply pauses - your data stays.
      </p>
    </div>
  );
}
