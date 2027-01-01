"use client";

import { Download, ImagePlus, Info, Loader2 } from "lucide-react";
import { useActionState, useEffect, useState, type ChangeEvent } from "react";
import {
  exportBusinessDataAction,
  updateBusinessAction,
  type SettingsState,
} from "@/actions/settings";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";

const initialState: SettingsState = {};

const CURRENCIES = [
  { code: "NGN", label: "Nigerian Naira (NGN)" },
  { code: "GHS", label: "Ghanaian Cedi (GHS)" },
  { code: "KES", label: "Kenyan Shilling (KES)" },
  { code: "ZAR", label: "South African Rand (ZAR)" },
  { code: "USD", label: "US Dollar (USD)" },
  { code: "GBP", label: "British Pound (GBP)" },
  { code: "EUR", label: "Euro (EUR)" },
];

const SWATCHES = [
  "#0B2545",
  "#0F766E",
  "#1D4ED8",
  "#7C3AED",
  "#B45309",
  "#BE123C",
];

export interface BusinessSettingsData {
  id: string;
  name: string;
  currency: string;
  currency_symbol: string | null;
  tax_rate: number;
  brand_color: string;
  logo_url: string | null;
  receipt_footer: string | null;
  status: string;
  trial_ends_at: string | null;
}

export function BusinessForm({
  business,
  canEdit,
}: {
  business: BusinessSettingsData;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState(updateBusinessAction, initialState);
  const [name, setName] = useState(business.name);
  const [currency, setCurrency] = useState(business.currency);
  const [symbol, setSymbol] = useState(business.currency_symbol ?? "");
  const [taxRate, setTaxRate] = useState(String(business.tax_rate ?? 0));
  const [brandColor, setBrandColor] = useState(business.brand_color || "#0B2545");
  const [logoUrl, setLogoUrl] = useState(business.logo_url ?? "");
  const [receiptFooter, setReceiptFooter] = useState(business.receipt_footer ?? "");
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  useEffect(() => {
    if (!canEdit) return;
    document.documentElement.style.setProperty("--accent", brandColor);
  }, [brandColor, canEdit]);

  async function uploadLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (!file.type.startsWith("image/")) {
      setLogoError("Choose an image file (PNG or JPG).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setLogoError("Logo must be 2 MB or smaller.");
      return;
    }
    setLogoBusy(true);
    try {
      const supabase = createClient();
      const path = `branding/${business.id}/logo.png`;
      const { error } = await supabase.storage.from("branding").upload(path, file, {
        contentType: file.type,
        upsert: true,
      });
      if (error) throw error;
      const { data } = supabase.storage.from("branding").getPublicUrl(path);
      setLogoUrl(data.publicUrl);
    } catch {
      setLogoError(
        "Logo upload is not available yet - the branding storage folder may not be set up. You can paste a https:// logo link instead, or leave the logo blank.",
      );
    } finally {
      setLogoBusy(false);
    }
  }

  const safeLogo = /^https?:\/\/\S+$/i.test(logoUrl) ? logoUrl : null;
  const moneySample = (value: number) =>
    `${symbol || "₦"}${value.toLocaleString("en-NG", { minimumFractionDigits: 2 })}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {!canEdit && (
        <FormMessage type="info">
          Only the business owner can change business details, branding and tax. You can still
          view them here.
        </FormMessage>
      )}

      <Card>
        <CardPad className="space-y-4">
          <CardHeader title="Business details" description="Shown on your receipts and reports." />
          <form action={action} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Business name" htmlFor="business-name">
                <Input
                  id="business-name"
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  disabled={!canEdit}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>

              <Field label="Currency" htmlFor="business-currency">
                <Select
                  id="business-currency"
                  name="currency"
                  disabled={!canEdit}
                  value={currency}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCurrency(next);
                    const defaults: Record<string, string> = {
                      NGN: "₦", GHS: "₵", KES: "KSh", ZAR: "R",
                      USD: "$", GBP: "£", EUR: "€",
                    };
                    setSymbol(defaults[next] ?? next);
                  }}
                >
                  {CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Currency symbol" htmlFor="business-symbol" hint="Shown before amounts">
                <Input
                  id="business-symbol"
                  name="currency_symbol"
                  maxLength={4}
                  disabled={!canEdit}
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                />
              </Field>

              <Field
                label="Tax rate (%)"
                htmlFor="business-tax"
                hint="Added to every sale"
              >
                <Input
                  id="business-tax"
                  name="tax_rate"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="0.01"
                  disabled={!canEdit}
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="tnum"
                />
              </Field>
            </div>

            <div className="space-y-2.5">
              <p className="text-sm font-medium">Brand colour</p>
              <div className="flex flex-wrap items-center gap-2">
                {SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setBrandColor(swatch)}
                    aria-label={`Use ${swatch}`}
                    aria-pressed={brandColor.toUpperCase() === swatch}
                    className="size-10 rounded-xl border-2 border-transparent transition-transform active:scale-95 disabled:cursor-not-allowed"
                    style={{
                      backgroundColor: swatch,
                      borderColor: brandColor.toUpperCase() === swatch ? "#0b2545" : "transparent",
                    }}
                  />
                ))}
                <label className="inline-flex h-10 items-center gap-2 rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold">
                  Custom
                  <input
                    type="color"
                    disabled={!canEdit}
                    value={brandColor}
                    onChange={(e) => setBrandColor(e.target.value.toUpperCase())}
                    aria-label="Pick a custom brand colour"
                    className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                </label>
                <input type="hidden" name="brand_color" value={brandColor} />
                <code className="text-xs font-semibold text-muted">{brandColor}</code>
              </div>
              <p className="text-xs text-muted">
                Used on your receipts and highlights. This preview applies it right away.
              </p>
            </div>

            <div className="space-y-2.5">
              <Field label="Logo" htmlFor="business-logo" hint="Optional, https:// link">
                <Input
                  id="business-logo"
                  name="logo_url"
                  disabled={!canEdit}
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://…"
                  maxLength={500}
                />
              </Field>
              {canEdit && (
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink hover:bg-surface-2">
                  <ImagePlus className="size-4" />
                  {logoBusy ? "Uploading…" : "Upload logo (max 2 MB)"}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={uploadLogo}
                    disabled={logoBusy}
                    className="sr-only"
                  />
                </label>
              )}
              {logoBusy && (
                <p className="inline-flex items-center gap-1.5 text-xs text-muted">
                  <Loader2 className="size-3.5 animate-spin" /> Uploading logo…
                </p>
              )}
              {logoError && (
                <p role="status" className="text-xs leading-relaxed text-warning">
                  {logoError}
                </p>
              )}
              {safeLogo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safeLogo}
                  alt="Your business logo"
                  className="h-16 w-auto rounded-xl border border-border bg-white object-contain p-1.5"
                />
              )}
            </div>

            <Field
              label="Receipt footer"
              htmlFor="business-footer"
              hint="Optional - printed at the bottom of every receipt"
            >
              <Textarea
                id="business-footer"
                name="receipt_footer"
                maxLength={300}
                disabled={!canEdit}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                placeholder="e.g. Thank you for shopping with us! Returns within 7 days with receipt."
                className="min-h-20"
              />
            </Field>

            {state.error && <FormMessage>{state.error}</FormMessage>}
            {state.message && !state.error && (
              <FormMessage type="success">{state.message}</FormMessage>
            )}

            {canEdit && (
              <div className="flex justify-end">
                <Button type="submit" loading={pending || logoBusy}>
                  {pending ? "Saving…" : "Save business details"}
                </Button>
              </div>
            )}
          </form>
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-4">
          <CardHeader title="Receipt preview" description="How your customers will see it." />
          <div className="mx-auto max-w-sm overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="h-1.5 w-full" style={{ backgroundColor: brandColor }} aria-hidden />
            <div className="space-y-4 p-5 text-sm">
              <div className="flex items-center gap-3">
                {safeLogo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={safeLogo}
                    alt=""
                    className="size-11 rounded-lg border border-border bg-white object-contain p-1"
                  />
                ) : (
                  <span
                    className="flex size-11 items-center justify-center rounded-lg text-sm font-bold text-white"
                    style={{ backgroundColor: brandColor }}
                    aria-hidden
                  >
                    {name.slice(0, 2).toUpperCase() || "BL"}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate font-bold">{name || "Your business"}</p>
                  <p className="text-xs text-muted">Sales receipt</p>
                </div>
              </div>
              <div className="space-y-1.5 border-y border-border py-3">
                <div className="flex justify-between gap-3">
                  <span className="text-muted">Sample item × 1</span>
                  <span className="tnum font-medium">{moneySample(2500)}</span>
                </div>
                {Number(taxRate) > 0 && (
                  <div className="flex justify-between gap-3 text-xs text-muted">
                    <span>Tax ({taxRate}%)</span>
                    <span className="tnum">{moneySample(2500 * (Number(taxRate) / 100))}</span>
                  </div>
                )}
              </div>
              <div className="flex justify-between font-bold">
                <span>Total</span>
                <span className="tnum">{moneySample(2500 * (1 + (Number(taxRate) || 0) / 100))}</span>
              </div>
              <p className="border-t border-border pt-3 text-center text-xs text-muted">
                {receiptFooter || "Thank you for your business."}
              </p>
            </div>
          </div>
        </CardPad>
      </Card>

      <Card>
        <CardPad className="space-y-3">
          <CardHeader
            title="Account status"
            description="Read-only information about this business."
          />
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm">
              <dt className="text-xs font-semibold uppercase tracking-wide text-faint">Status</dt>
              <dd className="mt-1 font-semibold capitalize">{business.status}</dd>
            </div>
            <div className="rounded-xl bg-surface-2 px-3.5 py-3 text-sm">
              <dt className="text-xs font-semibold uppercase tracking-wide text-faint">
                Free trial ends
              </dt>
              <dd className="mt-1 font-semibold">
                {business.trial_ends_at ? formatDate(business.trial_ends_at) : "—"}
              </dd>
            </div>
          </dl>
          {canEdit && <ExportDataButton />}
        </CardPad>
      </Card>
    </div>
  );
}

function ExportDataButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="inline-flex items-center gap-1.5 text-xs text-muted">
        <Info className="size-3.5" aria-hidden />
        Keep a copy of your records whenever you like. Businesses are never deleted from here -
        only a super-admin can suspend an account.
      </p>
      <Button
        type="button"
        variant="secondary"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            const json = await exportBusinessDataAction();
            const blob = new Blob([json], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `bizledger-export-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            URL.revokeObjectURL(url);
          } catch (err) {
            setError((err as Error).message || "Could not export your data. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <Download className="size-4" />
        {busy ? "Preparing export…" : "Export my data (JSON)"}
      </Button>
      {error && <FormMessage>{error}</FormMessage>}
    </div>
  );
}
