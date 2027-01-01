import { describe, expect, it } from "vitest";
import { guessMapping, parseCsv, prepareRows, toDate, toMoney } from "@/lib/import";
import { resolveRange, startOfMonth } from "@/lib/period";

describe("import", () => {
  it("reads quoted commas, quotes and line breaks", () =>
    expect(parseCsv('a,b\r\n"1,200","say ""hi""\nthere"\r\n')).toEqual([["a", "b"], ["1,200", 'say "hi"\nthere']]));
  it.each([["₦1,250.50", "1250.5"], ["(300)", "-300"], ["abc", null], ["", null]])("money %s", (a, b) => expect(toMoney(a)).toBe(b));
  it.each([["03/12/2026", "2026-12-03"], ["2026-12-03", "2026-12-03"], ["3-Dec-26", "2026-12-03"], ["31/02/2026", null], ["soon", null]])(
    "date %s", (a, b) => expect(toDate(a)).toBe(b));
  it("turns a bank statement into expenses and skips money coming in", () => {
    const [head, ...rows] = parseCsv("Trans Date,Narration,Debit,Credit,Balance\n01/12/2026,POS charge,50.00,,900\n02/12/2026,Transfer in,,5000,5900\nbad,Fuel,100,,0");
    const map = guessMapping("expenses", head);
    expect(map).toMatchObject({ date: 0, description: 1, amount: 2 });
    const r = prepareRows("expenses", rows, map);
    expect([r.ready.length, r.blank, r.problems.length]).toEqual([1, 1, 1]);
    expect(r.problems[0]).toMatchObject({ line: 4 });
  });
});

describe("the business day", () => {
  it("starts at midnight in Lagos", () => {
    const r = resolveRange({ period: "today" });
    expect(new Date(r.from).getUTCHours()).toBe(23);
    expect(startOfMonth(new Date("2026-12-31T23:30:00Z")).toISOString()).toBe("2026-12-31T23:00:00.000Z");
  });
});
