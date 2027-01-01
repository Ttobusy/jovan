import type { Args, Detail, WriteTool } from "./types";

export interface Draft {
  tool: WriteTool;
  args: Args;
  title: string;
  details: Detail[];
}

/** Raised when the bot needs something from the person. The message is shown as is. */
export class BotQuestion extends Error {}

export const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};
export const str = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);

export const amountOf = (v: unknown, what: string) => {
  const n = num(v);
  if (!(n > 0) || n > 1_000_000_000) throw new BotQuestion(`How much was ${what}?`);
  return n;
};
export const needText = (v: unknown, question: string) => {
  const s = str(v, 120);
  if (!s) throw new BotQuestion(question);
  return s;
};

/** Find by exact name, then by the start of a word, then anywhere in the name. */
export function matchByName<T extends { name: string }>(rows: T[], query: string): T[] {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const exact = rows.filter((r) => r.name.toLowerCase() === q);
  if (exact.length) return exact;
  const word = rows.filter((r) => r.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)));
  return word.length ? word : rows.filter((r) => r.name.toLowerCase().includes(q));
}

export function one<T extends { name: string }>(rows: T[], query: string, what: string): T {
  if (!query) throw new BotQuestion("Which one do you mean? Tell me the name.");
  const hits = matchByName(rows, query);
  if (hits.length === 1) return hits[0];
  if (hits.length === 0) throw new BotQuestion(`I can't find ${what} called “${query}”. Check the spelling, or add it first.`);
  throw new BotQuestion(`More than one match for “${query}”: ${hits.slice(0, 4).map((h) => h.name).join(", ")}. Which one?`);
}
