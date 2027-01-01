import { round2 } from "@/lib/accounting/money";
import { can, type Capability, type Role } from "@/lib/permissions";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim());
}

const MAX_MONEY = 1_000_000_000;

/** Postgres raises plain messages ("not enough stock for X..."). */
export function friendlyError(
  message: string | null | undefined,
  fallback = "Something went wrong. Please try again.",
): string {
  const clean = (message ?? "")
    .replace(/^Error:\s*/i, "")
    .replace(/^PostgrestException:\s*/i, "")
    .trim();
  if (!clean) return fallback;
  if (/duplicate key/i.test(clean)) return "That already exists.";
  if (/row-level security|permission denied/i.test(clean)) {
    return "You do not have permission to do that. Ask the owner to upgrade your role.";
  }
  if (/foreign key/i.test(clean)) return "That linked record no longer exists.";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/** Role check that returns a friendly error instead of throwing. */
export function roleError(role: Role | string | null | undefined, capability: Capability): string | null {
  return can(role as Role | null | undefined, capability)
    ? null
    : "You do not have permission to do that. Ask the owner to upgrade your role.";
}

/** Trimmed text field from a form, clipped to `max` characters (null when empty). */
export function readText(formData: FormData, key: string, max = 200): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  return raw.slice(0, max);
}

/** Finite number from a form field; null when blank or not a number. */
export function readNumber(formData: FormData, key: string): number | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (raw === "") return null;
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Money amount: finite, non-negative, rounded to 2 dp; null when blank/invalid. */
export function readMoney(formData: FormData, key: string): number | null {
  const n = readNumber(formData, key);
  if (n === null || n < 0 || n > MAX_MONEY) return null;
  return round2(n);
}

/**
 * A date input (YYYY-MM-DD) as a West Africa Time ISO timestamp. Defaults to noon
 * so a date entered in any timezone stays on the same calendar day.
 */
export function readDate(formData: FormData, key: string, endOfDay = false): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const d = m
    ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), endOfDay ? 22 : 11, endOfDay ? 59 : 0, 0))
    : new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function readBool(formData: FormData, key: string): boolean {
  const v = formData.get(key);
  return v === "on" || v === "true" || v === "1";
}
