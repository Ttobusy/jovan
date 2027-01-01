"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, signIn, signUp, type AuthState } from "@/actions/auth";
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
          <p className="mt-1 text-sm text-muted">Sign in to record today&apos;s sales.</p>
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
