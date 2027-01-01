"use client";

import { useMemo, useState } from "react";
import { importAction } from "@/actions/connect";
import { guessMapping, IMPORT_KINDS, parseCsv, prepareRows, type ImportKind } from "@/lib/import";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Select, Textarea } from "@/components/ui/form";

const MAX = 1000;

async function readFile(file: File): Promise<string[][]> {
  if (file.size > 5_000_000) throw new Error("That file is over 5 MB. Split it and import each part.");
  if (/\.xlsx$/i.test(file.name)) {
    const { default: ExcelJS } = await import("exceljs");
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    const sheet = book.worksheets[0];
    if (!sheet) throw new Error("That workbook has no sheets.");
    const rows: string[][] = [];
    sheet.eachRow((row) => {
      const cells: string[] = [];
      for (let c = 1; c <= sheet.columnCount; c++) {
        const cell = row.getCell(c);
        const v = cell.value && typeof cell.value === "object" && "result" in cell.value ? cell.value.result : cell.value;
        cells.push(v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "number" ? String(v) : cell.text.trim());
      }
      if (cells.some(Boolean)) rows.push(cells);
    });
    return rows;
  }
  if (/\.(xls|pdf|docx?)$/i.test(file.name)) throw new Error("Save it as .xlsx or .csv first, then choose it here.");
  return parseCsv(await file.text());
}

/** Bank files often open with the account name and address. Find the real header. */
function splitHeader(kind: ImportKind, rows: string[][]): { header: string[]; body: string[][] } {
  const needed = IMPORT_KINDS[kind].fields.filter((f) => f.required);
  let best = 0;
  let score = -1;
  rows.slice(0, 25).forEach((r, i) => {
    const s = needed.filter((f) => r.some((c) => c.length < 40 && f.match.test(c))).length;
    if (s > score) [best, score] = [i, s];
  });
  return { header: rows[best] ?? [], body: rows.slice(best + 1) };
}

export function Importer({ kinds }: { kinds: ImportKind[] }) {
  const [kind, setKind] = useState<ImportKind>(kinds[0]);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [paste, setPaste] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const spec = IMPORT_KINDS[kind];
  const split = useMemo(() => (rows ? splitHeader(kind, rows) : null), [rows, kind]);
  const result = useMemo(() => (split ? prepareRows(kind, split.body, map) : null), [split, kind, map]);
  const missing = spec.fields.filter((f) => f.required && !(map[f.key] >= 0));

  const load = (next: string[][], k = kind) => {
    setDone(null);
    if (next.length < 2) return setError("I need a heading row and at least one row under it.");
    if (next.length > MAX + 26) return setError("Import up to 1,000 rows at a time. Split the file and bring in each part.");
    setError(null);
    setRows(next);
    setMap(guessMapping(k, splitHeader(k, next).header));
  };
  const example = `data:text/csv;charset=utf-8,${encodeURIComponent(spec.example)}`;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What are you bringing in?" htmlFor="kind">
          <Select id="kind" value={kind} onChange={(e) => { const k = e.target.value as ImportKind; setKind(k); setDone(null); if (rows) load(rows, k); }}>
            {kinds.map((k) => <option key={k} value={k}>{IMPORT_KINDS[k].label}</option>)}
          </Select>
        </Field>
        <Field label="Your file" htmlFor="file" hint=".xlsx or .csv">
          <input id="file" type="file" accept=".csv,.xlsx,.txt" className="block h-11 w-full text-sm file:mr-3 file:h-11 file:rounded-xl file:border-0 file:bg-field file:px-4 file:font-semibold file:text-white"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              try { load(await readFile(file)); } catch (err) { setRows(null); setError(err instanceof Error ? err.message : "That file could not be read."); }
            }} />
        </Field>
      </div>
      <p className="text-sm text-muted">{spec.hint} <a href={example} download={`${kind}-example.csv`} className="font-semibold text-accent-ink underline underline-offset-4">Download an example file</a></p>

      {!rows && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-accent-ink">Or copy and paste from a spreadsheet</summary>
          <div className="mt-2 space-y-3">
            <Textarea aria-label="Pasted rows" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={spec.example} className="font-mono text-sm" />
            <Button variant="secondary" disabled={!paste.trim()} onClick={() => load(parseCsv(paste))}>Read these rows</Button>
          </div>
        </details>
      )}

      {error && <FormMessage>{error}</FormMessage>}
      {done && <FormMessage type="success">{done}</FormMessage>}

      {rows && split && result && (
        <div className="space-y-5 border-t border-border pt-5">
          <fieldset>
            <legend className="font-semibold">Check that the columns match</legend>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {spec.fields.map((f) => (
                <Field key={f.key} label={f.label} htmlFor={`m-${f.key}`} hint={f.required ? undefined : "Optional"}>
                  <Select id={`m-${f.key}`} value={map[f.key] ?? -1} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}>
                    <option value={-1}>Not in my file</option>
                    {split.header.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
                  </Select>
                </Field>
              ))}
            </div>
          </fieldset>

          {missing.length > 0 ? (
            <FormMessage type="info">Choose a column for {missing.map((f) => f.label.toLowerCase()).join(" and ")}.</FormMessage>
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-border scrollbar-thin">
                <table className="w-full text-sm">
                  <caption className="px-3 py-2 text-left text-muted">First rows, as they will be saved</caption>
                  <thead><tr className="border-y border-border bg-surface-2 text-left">{spec.fields.filter((f) => map[f.key] >= 0).map((f) => <th key={f.key} className="whitespace-nowrap px-3 py-2 font-medium">{f.label}</th>)}</tr></thead>
                  <tbody>{result.ready.slice(0, 5).map((r) => <tr key={r.line} className="border-b border-border last:border-0">{spec.fields.filter((f) => map[f.key] >= 0).map((f) => <td key={f.key} className="max-w-56 truncate px-3 py-2">{f.type === "date" ? r.values[f.key]?.slice(0, 10) : f.type === "money" && r.values[f.key] ? Number(r.values[f.key]).toLocaleString("en-NG") : r.values[f.key]}</td>)}</tr>)}</tbody>
                </table>
              </div>
              {(result.problems.length > 0 || result.blank > 0) && (
                <div className="text-sm">
                  {result.blank > 0 && <p className="text-muted">{result.blank} {result.blank === 1 ? "row has" : "rows have"} no amount and will be left out.</p>}
                  {result.problems.length > 0 && <p className="mt-1 font-semibold text-negative">{result.problems.length} {result.problems.length === 1 ? "row" : "rows"} can&apos;t be used:</p>}
                  <ul className="mt-1 space-y-0.5 text-muted">{result.problems.slice(0, 5).map((p) => <li key={p.line}>{p.problem}</li>)}</ul>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              loading={busy}
              disabled={missing.length > 0 || result.ready.length === 0 || result.ready.length > MAX}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const r = await importAction(kind, result.ready.map((x) => x.values));
                  if (r.error) setError(`${r.error} Nothing was imported.`);
                  else {
                    setDone(`${r.imported} ${r.imported === 1 ? "row" : "rows"} imported${r.skipped ? `. ${r.skipped} already existed and were left alone` : ""}.`);
                    setRows(null);
                    setPaste("");
                  }
                } catch {
                  setError("The connection dropped. Check your records before importing again.");
                }
                setBusy(false);
              }}
            >
              Import {result.ready.length} {result.ready.length === 1 ? "row" : "rows"}
            </Button>
            <Button variant="ghost" onClick={() => setRows(null)}>Choose another file</Button>
          </div>
        </div>
      )}
    </div>
  );
}
