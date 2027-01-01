"use client";

import Link from "next/link";
import { useActionState } from "react";
import { confirmEmailLink, requestPasswordReset, setNewPassword, signIn, signUp, type AuthState } from "@/actions/auth";
import { JovanLink } from "@/components/marketing/jovan-link";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Spinner } from "@/components/ui/states";

const initialState: AuthState = {};

export function SignInForm({ next = "/dashboard" }: { next?: string }) {
  const [state, action, pending] = useActionState(signIn, initialState);

  return (
    <Card>
      <CardPad className="space-y-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Welcome back</h1>
          <p className="mt-1 text-sm text-muted">
            {next.startsWith("/from-jovan") ? "Sign in to the BizLedger account linked to your JOVAN store." : "Sign in to record today's sales."}
          </p>
        </div>

        <form action={action} className="space-y-4">
          <input type="hidden" name="next" value={next} />

          <Field label="Email" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@business.com"
              size="lg"
            />
          </Field>

          <Field label="Password" htmlFor="password">
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              placeholder="••••••••"
              size="lg"
            />
          </Field>

          {state.error && <FormMessage>{state.error}</FormMessage>}
          {state.message && <FormMessage type="success">{state.message}</FormMessage>}

          <Button type="submit" size="lg" block loading={pending}>
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        <div className="flex items-center justify-between text-sm">
          <Link href="/forgot-password" className="font-medium text-accent-ink hover:underline">
            Forgot password?
          </Link>
          <Link href="/signup" className="font-medium text-muted hover:text-ink">
            Create an account
          </Link>
        </div>
      </CardPad>
    </Card>
  );
}

export function SignUpForm() {
  const [state, action, pending] = useActionState(signUp, initialState);

  return (
    <Card>
      <CardPad className="space-y-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Start your 14-day free trial</h1>
          <p className="mt-1 text-sm text-muted">
            Create your account in under a minute. No card needed.
          </p>
        </div>

        <div className="rounded-xl bg-slip-mint px-4 py-3 text-slip-ink">
          <p className="font-semibold">₦0 a year with a JOVAN store</p>
          <p className="mt-0.5 text-sm leading-relaxed">
            Connect your store and you get all of BizLedger without the ₦50,000 a year. Your paid orders are written up for you. No store yet?{" "}
            <JovanLink className="font-semibold underline underline-offset-4">Open one free</JovanLink>, then carry on here.
          </p>
        </div>

        <form action={action} className="space-y-4">
          <Field label="Your name" htmlFor="full_name">
            <Input
              id="full_name"
              name="full_name"
              autoComplete="name"
              required
              placeholder="Adaeze Obi"
              size="lg"
            />
          </Field>

          <Field label="Email" htmlFor="email">
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="you@business.com"
              size="lg"
            />
          </Field>

          <Field label="Password" htmlFor="password" hint="At least 8 characters">
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              placeholder="••••••••"
              size="lg"
            />
          </Field>

          {state.error && <FormMessage>{state.error}</FormMessage>}
          {state.message && <FormMessage type="success">{state.message}</FormMessage>}

          <Button type="submit" size="lg" block loading={pending}>
            {pending ? "Creating your account…" : "Create free account"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-accent-ink hover:underline">
            Sign in
          </Link>
        </p>
      </CardPad>
    </Card>
  );
}

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState(requestPasswordReset, initialState);

  return (
    <Card>
      <CardPad className="space-y-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Reset your password</h1>
          <p className="mt-1 text-sm text-muted">We will email you a reset link.</p>
        </div>

        <form action={action} className="space-y-4">
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" required placeholder="you@business.com" size="lg" />
          </Field>

          {state.error && <FormMessage>{state.error}</FormMessage>}
          {state.message && <FormMessage type="success">{state.message}</FormMessage>}

          <Button type="submit" size="lg" block loading={pending}>
            {pending ? <Spinner /> : "Send reset link"}
          </Button>
        </form>

        <p className="text-center text-sm">
          <Link href="/login" className="font-medium text-accent-ink hover:underline">
            Back to sign in
          </Link>
        </p>
      </CardPad>
    </Card>
  );
}

/** A button, not an automatic check: mail scanners open links and would use them up. */
export function ConfirmLinkForm({ tokenHash, type }: { tokenHash: string; type: "email" | "recovery" }) {
  const [state, action, pending] = useActionState(confirmEmailLink, initialState);
  const recovery = type === "recovery";

  return (
    <Card>
      <CardPad className="space-y-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">{recovery ? "Reset your password" : "Confirm your email"}</h1>
          <p className="mt-1 text-sm text-muted">
            {recovery ? "Press the button to choose a new password." : "Press the button to finish creating your account."}
          </p>
        </div>

        <form action={action} className="space-y-4">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <input type="hidden" name="type" value={type} />
          {(state.error || !tokenHash) && <FormMessage>{state.error ?? "This link is incomplete. Open it again from the email."}</FormMessage>}
          <Button type="submit" size="lg" block loading={pending} disabled={!tokenHash}>
            {recovery ? "Choose a new password" : "Confirm my email"}
          </Button>
        </form>

        <p className="text-center text-sm">
          <Link href={recovery ? "/forgot-password" : "/login"} className="inline-flex min-h-11 items-center font-medium text-accent-ink hover:underline">
            {recovery ? "Send a new link" : "Go to sign in"}
          </Link>
        </p>
      </CardPad>
    </Card>
  );
}

export function NewPasswordForm() {
  const [state, action, pending] = useActionState(setNewPassword, initialState);

  return (
    <Card>
      <CardPad className="space-y-4">
        <h1 className="font-display text-3xl font-semibold tracking-tight">Choose a new password</h1>
        <form action={action} className="space-y-4">
          <Field label="New password" htmlFor="password" hint="At least 8 characters">
            <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} size="lg" />
          </Field>
          <Field label="Repeat it" htmlFor="repeat">
            <Input id="repeat" name="repeat" type="password" autoComplete="new-password" required minLength={8} size="lg" />
          </Field>
          {state.error && <FormMessage>{state.error}</FormMessage>}
          <Button type="submit" size="lg" block loading={pending}>
            Save password
          </Button>
        </form>
      </CardPad>
    </Card>
  );
}
