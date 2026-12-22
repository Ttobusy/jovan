"use client";

import {
  Building2,
  HeartPulse,
  Scissors,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  Wrench,
} from "lucide-react";
import { useActionState } from "react";
import { createBusinessAction, type BusinessState } from "@/actions/business";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card, CardPad } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";

const TEMPLATES = [
  {
    id: "retail",
    name: "Shop & retail",
    description: "Buy stock, sell it over the counter, keep an eye on what is left.",
    icon: ShoppingBag,
  },
  {
    id: "restaurant",
    name: "Restaurant & food",
    description: "Plates, drinks, ingredients and daily takings.",
    icon: UtensilsCrossed,
  },
  {
    id: "salon",
    name: "Salon & beauty",
    description: "Services by session, plus the products you sell.",
    icon: Scissors,
  },
  {
    id: "pharmacy",
    name: "Pharmacy",
    description: "Drug stock, batch quantities and expiry-aware reordering.",
    icon: HeartPulse,
  },
  {
    id: "services",
    name: "Services & repairs",
    description: "Jobs, call-out fees and the parts you fit.",
    icon: Wrench,
  },
] as const;

const initialState: BusinessState = {};

export function BusinessSetupForm({ canAddSample = true }: { canAddSample?: boolean }) {
  const [state, action, pending] = useActionState(createBusinessAction, initialState);

  return (
    <Card>
      <CardPad className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Set up your business</h1>
          <p className="mt-1 text-sm text-muted">
            Pick what you do. We will load the right categories, units and starter products - you
            can change everything later.
          </p>
        </div>

        <form action={action} className="space-y-6">
          <fieldset className="space-y-2.5">
            <legend className="mb-1 text-sm font-medium">What kind of business is it?</legend>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {TEMPLATES.map((template, index) => (
                <TemplateOption
                  key={template.id}
                  id={template.id}
                  name={template.name}
                  description={template.description}
                  icon={template.icon}
                  defaultChecked={index === 0}
                />
              ))}
            </div>
          </fieldset>

          <Field label="Business name" htmlFor="name">
            <Input
              id="name"
              name="name"
              required
              placeholder="e.g. Chidi Stores"
              size="lg"
              autoComplete="organization"
            />
          </Field>

          {canAddSample && (
            <label className="flex items-start gap-3 rounded-xl border border-border bg-surface-2 p-3.5 text-sm">
              <input
                type="checkbox"
                name="sample"
                defaultChecked
                className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]"
              />
              <span>
                <span className="font-semibold">Load sample data</span>
                <span className="block text-muted">
                  A few products and sales so you can see how everything works. Delete it any time
                  from Settings.
                </span>
              </span>
            </label>
          )}

          {state.error && <FormMessage>{state.error}</FormMessage>}

          <Button type="submit" size="lg" block loading={pending}>
            {pending ? "Setting things up…" : "Create my business"}
          </Button>
        </form>

        <p className="text-center text-xs text-faint">
          14-day free trial. No card required.
        </p>
      </CardPad>
    </Card>
  );
}

function TemplateOption({
  id,
  name,
  description,
  icon: Icon,
  defaultChecked,
}: {
  id: string;
  name: string;
  description: string;
  icon: typeof ShoppingBag;
  defaultChecked?: boolean;
}) {
  return (
    <label
      className={cn(
        "group relative flex cursor-pointer gap-3 rounded-xl border border-border-strong bg-surface p-3.5 transition-all",
        "hover:border-accent/60 hover:bg-accent-soft/40 has-[:checked]:border-accent has-[:checked]:bg-accent-soft",
      )}
    >
      <input
        type="radio"
        name="template"
        value={id}
        defaultChecked={defaultChecked}
        className="peer sr-only"
      />
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted peer-checked:bg-accent peer-checked:text-white">
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{name}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
      </span>
      <Sparkles className="ml-auto size-3.5 shrink-0 text-accent opacity-0 peer-checked:opacity-100" />
    </label>
  );
}

export function AddBusinessForm() {
  const [state, action, pending] = useActionState(createBusinessAction, initialState);

  return (
    <form action={action} className="space-y-5">
      <Field label="Business name" htmlFor="name">
        <Input id="name" name="name" required placeholder="e.g. Chidi Stores" size="lg" />
      </Field>

      <fieldset className="space-y-2.5">
        <legend className="mb-1 text-sm font-medium">Type of business</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {TEMPLATES.map((template, index) => (
            <TemplateOption
              key={template.id}
              id={template.id}
              name={template.name}
              description={template.description}
              icon={template.icon}
              defaultChecked={index === 0}
            />
          ))}
        </div>
      </fieldset>

      <div className="flex items-center gap-2 text-sm text-muted">
        <Building2 className="size-4" />
        A separate business keeps its own sales, stock and reports.
      </div>

      {state.error && <FormMessage>{state.error}</FormMessage>}

      <Button type="submit" size="lg" block loading={pending}>
        {pending ? "Creating…" : "Add business"}
      </Button>
    </form>
  );
}
