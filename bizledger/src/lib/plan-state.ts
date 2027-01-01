import { formatDate } from "@/lib/format";

export type PlanState =
  | { kind: "jovan"; store: string }
  | { kind: "paid" | "trial" | "ended"; until: string | null; plan: string | null };

/** When new records stop, 7 days after the time runs out. Null while a JOVAN store is connected. */
export interface PlanLimit {
  stops_at: string | null;
  stopped: boolean;
  /** The owner says a bank transfer was sent, and nobody has checked yet. */
  checking?: boolean;
}

interface Facts {
  store: string | null;
  plan: string | null;
  status: string | null;
  periodEnd: string | null;
  trialEnd: string | null;
}

const DAY = 86_400_000;
const time = (v: string | null) => (v ? new Date(v).getTime() : 0);

/** Where a business stands today. Periods end by their date, so nothing has to switch them off. */
export function planState(f: Facts, now = Date.now()): PlanState {
  if (f.store) return { kind: "jovan", store: f.store };
  const paid = f.status === "active" && f.plan !== "trial";
  if (paid && time(f.periodEnd) > now) return { kind: "paid", until: f.periodEnd, plan: f.plan };
  if (time(f.trialEnd) > now) return { kind: "trial", until: f.trialEnd, plan: null };
  return { kind: "ended", until: paid ? f.periodEnd : f.trialEnd, plan: paid ? f.plan : null };
}

/** The line across the top of the app, shown only when a date is close or has passed. */
export function planNotice(s: PlanState, limit: PlanLimit | null = null, now = Date.now()): string | null {
  if (s.kind === "jovan") return null;
  if (s.kind === "ended") {
    const over = s.plan ? `Your plan ended on ${formatDate(s.until)}` : "Your free days have ended";
    if (limit?.checking) return limit.stopped ? `${over}. New records are off until we confirm your transfer.` : `${over}. Your transfer is being checked, and you can keep recording.`;
    if (limit?.stopped) return `${over}, so new records are off.`;
    return limit?.stops_at ? `${over}. New records stop on ${formatDate(limit.stops_at)}.` : `${over}.`;
  }
  const days = Math.ceil((time(s.until) - now) / DAY);
  if (days > (s.kind === "trial" ? 3 : 5)) return null;
  return `${s.kind === "trial" ? "Your free days end" : "Your plan ends"} on ${formatDate(s.until)}.`;
}
