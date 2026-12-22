"use client";

import { Ban, CalendarPlus, PlayCircle } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { extendTrial, setBusinessStatus, type AdminState } from "@/actions/admin";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Spinner } from "@/components/ui/states";

const initialState: AdminState = {};

/** Per-row controls: suspend / reinstate, and grant extra trial days. */
export function AdminActions({ business }: { business: { id: string; name: string; status: string } }) {
  const [open, setOpen] = useState<"none" | "suspend" | "trial">("none");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const suspended = business.status === "suspended";

  async function run(fn: () => Promise<AdminState>) {
    setPending(true);
    setMessage(null);
    setError(null);
    try {
      const result = await fn();
      if (result.error) setError(result.error);
      else {
        setMessage(result.message ?? "Done.");
        setOpen("none");
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex justify-end gap-1.5">
      {message && (
        <span className="sr-only" role="status">
          {message}
        </span>
      )}

      <Button
        variant="ghost"
        size="sm"
        onClick={() => setOpen("trial")}
        title="Grant extra trial days"
      >
        <CalendarPlus className="size-4" />
        <span className="hidden sm:inline">Trial</span>
      </Button>

      <Button
        variant={suspended ? "accent-outline" : "danger"}
        size="sm"
        onClick={() => setOpen("suspend")}
        title={suspended ? "Let this business record sales again" : "Block this business from writing"}
      >
        {suspended ? <PlayCircle className="size-4" /> : <Ban className="size-4" />}
        <span className="hidden sm:inline">{suspended ? "Reinstate" : "Suspend"}</span>
      </Button>

      <Modal
        open={open === "suspend"}
        onClose={() => setOpen("none")}
        title={suspended ? `Reinstate ${business.name}?` : `Suspend ${business.name}?`}
        description={
          suspended
            ? "Its users will be able to record sales, expenses and payments again."
            : "Everyone in this business keeps read access but cannot record or change anything until it is reinstated."
        }
        size="sm"
      >
        <div className="space-y-4">
          {error && <FormMessage>{error}</FormMessage>}
          <div className="flex gap-2.5">
            <Button
              variant={suspended ? "primary" : "danger"}
              block
              loading={pending}
              onClick={() => run(() => setBusinessStatus(business.id, suspended ? "active" : "suspended"))}
            >
              {suspended ? "Reinstate" : "Suspend"}
            </Button>
            <Button variant="secondary" block onClick={() => setOpen("none")} disabled={pending}>
              Cancel
            </Button>
          </div>
        </div>
      </Modal>

      <TrialModal
        open={open === "trial"}
        onClose={() => setOpen("none")}
        business={business}
        onSubmit={(days) => run(() => extendTrial(business.id, days))}
        pending={pending}
        error={error}
      />
    </div>
  );
}

function TrialModal({
  open,
  onClose,
  business,
  onSubmit,
  pending,
  error,
}: {
  open: boolean;
  onClose: () => void;
  business: { id: string; name: string };
  onSubmit: (days: number) => void;
  pending: boolean;
  error: string | null;
}) {
  const [days, setDays] = useState("7");

  return (
    <Modal open={open} onClose={onClose} title={`Extend ${business.name}'s trial`} size="sm">
      <form
        action={(formData) => {
          const value = Number(String(formData.get("days") ?? "7"));
          onSubmit(Number.isFinite(value) ? value : 7);
        }}
        className="space-y-4"
      >
        <Field label="Extra days" htmlFor="days" hint="0 – 365">
          <Input
            id="days"
            name="days"
            type="number"
            min={0}
            max={365}
            value={days}
            onChange={(e) => setDays(e.target.value)}
            required
          />
        </Field>
        {error && <FormMessage>{error}</FormMessage>}
        <div className="flex gap-2.5">
          <Button type="submit" block loading={pending}>
            {pending ? <Spinner /> : "Grant days"}
          </Button>
          <Button type="button" variant="secondary" block onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
