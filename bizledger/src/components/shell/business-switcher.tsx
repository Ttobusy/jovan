"use client";

import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { switchBusiness } from "@/actions/session";
import { cn } from "@/lib/cn";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { initials } from "@/lib/format";

interface Membership {
  id: string;
  name: string;
  role: Role;
}

export function BusinessSwitcher({
  memberships,
  currentId,
  currentName,
  compact = false,
}: {
  memberships: Membership[];
  currentId: string;
  currentName: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  if (memberships.length === 0) return null;

  function choose(formData: FormData) {
    startTransition(async () => {
      await switchBusiness(formData);
      setOpen(false);
    });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={isPending}
        className={cn(
          "flex h-11 max-w-[10rem] items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-semibold transition-colors hover:bg-surface-2 sm:max-w-xs",
          isPending && "opacity-60",
        )}
      >
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-navy text-[10px] font-bold text-white">
          {initials(currentName)}
        </span>
        <span className="truncate">{compact ? currentName.split(" ")[0] : currentName}</span>
        <ChevronsUpDown className="ml-auto size-4 shrink-0 text-faint" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} aria-hidden />
          <div
            role="listbox"
            className="absolute left-0 top-[calc(100%+0.5rem)] z-50 w-72 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
          >
            <p className="border-b border-border px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-faint">
              Your businesses
            </p>
            <ul className="max-h-72 overflow-y-auto p-1.5">
              {memberships.map((m) => (
                <li key={m.id}>
                  <form action={choose}>
                    <input type="hidden" name="business_id" value={m.id} />
                    <button
                      type="submit"
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-navy text-[11px] font-bold text-white">
                        {initials(m.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{m.name}</span>
                        <span className="block text-xs text-muted">{ROLE_LABELS[m.role]}</span>
                      </span>
                      {m.id === currentId && <Check className="size-4 shrink-0 text-accent" />}
                    </button>
                  </form>
                </li>
              ))}
            </ul>
            <div className="border-t border-border p-1.5">
              <a
                href="/onboarding"
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-accent-ink transition-colors hover:bg-accent-soft"
                onClick={() => setOpen(false)}
              >
                <Plus className="size-4" />
                Add another business
              </a>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
