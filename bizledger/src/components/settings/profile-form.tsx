"use client";

import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { useActionState, useState, type FormEvent } from "react";
import { updateProfileAction, type SettingsState } from "@/actions/settings";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";

const initialState: SettingsState = {};

export function ProfileForm({
  fullName,
  email,
  phone,
  memberships,
  accountId,
}: {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  memberships: Array<{ name: string; role: string }>;
  accountId: string;
}) {
  const [state, action, pending] = useActionState(updateProfileAction, initialState);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Card>
        <CardPad className="space-y-4">
          <CardHeader title="Your details" description="Shown on receipts and to your teammates." />
          <form action={action} className="space-y-4">
            <Field label="Full name" htmlFor="profile-name">
              <Input
                id="profile-name"
                name="full_name"
                required
                maxLength={120}
                defaultValue={fullName ?? ""}
                placeholder="Your name"
                autoComplete="name"
              />
            </Field>

            <Field label="Email" htmlFor="profile-email" hint="Used to sign in">
              <Input id="profile-email" value={email ?? ""} disabled readOnly />
            </Field>

            <Field label="Phone" htmlFor="profile-phone" hint="Optional">
              <Input
                id="profile-phone"
                name="phone"
                type="tel"
                maxLength={40}
                defaultValue={phone ?? ""}
                placeholder="e.g. 0803 123 4567"
                autoComplete="tel"
              />
            </Field>

            {state.error && <FormMessage>{state.error}</FormMessage>}
            {state.message && !state.error && (
              <FormMessage type="success">{state.message}</FormMessage>
            )}

            <div className="flex justify-end">
              <Button type="submit" loading={pending}>
                {pending ? "Saving…" : "Save your details"}
              </Button>
            </div>
          </form>
        </CardPad>
      </Card>

      <PasswordForm />

      <Card>
        <CardPad className="space-y-4">
          <CardHeader
            title="Your account ID"
            description="Share this ID with your business owner so they can add you to their team."
          />
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-2 p-3.5">
            <code className="min-w-0 flex-1 break-all text-xs font-semibold text-ink">
              {accountId}
            </code>
            <CopyButton value={accountId} />
          </div>

          <div>
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
              <ShieldCheck className="size-4 text-muted" aria-hidden />
              Businesses you belong to
            </p>
            <ul className="space-y-2">
              {memberships.length === 0 ? (
                <li className="text-sm text-muted">None yet.</li>
              ) : (
                memberships.map((m) => (
                  <li
                    key={m.name}
                    className="flex items-center justify-between gap-3 rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm"
                  >
                    <span className="truncate font-medium">{m.name}</span>
                    <span className="shrink-0 text-xs font-semibold text-muted">
                      {ROLE_LABELS[m.role as Role] ?? m.role}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </CardPad>
      </Card>
    </div>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function changePassword(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (password.length < 8) {
      setError("Choose a password of at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setPassword("");
      setConfirm("");
      setMessage("Your password has been changed.");
    } catch (err) {
      setError((err as Error).message || "Could not change your password right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardPad className="space-y-4">
        <CardHeader
          title="Change password"
          description="Use at least 8 characters you do not use anywhere else."
        />
        <form onSubmit={changePassword} className="space-y-4">
          <Field label="New password" htmlFor="new-password">
            <Input
              id="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          <Field label="Confirm new password" htmlFor="confirm-password">
            <Input
              id="confirm-password"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </Field>
          {error && <FormMessage>{error}</FormMessage>}
          {message && !error && <FormMessage type="success">{message}</FormMessage>}
          <div className="flex justify-end">
            <Button type="submit" variant="secondary" loading={busy}>
              <KeyRound className="size-4" />
              {busy ? "Updating…" : "Update password"}
            </Button>
          </div>
        </form>
      </CardPad>
    </Card>
  );
}

export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-2"
    >
      {copied ? <Check className="size-3.5 text-positive" /> : <Copy className="size-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
