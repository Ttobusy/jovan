"use client";

import { useState, useTransition } from "react";
import { addMemberAction, removeMemberAction, updateMemberRoleAction, type SettingsState } from "@/actions/settings";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";

type Member = { user_id: string; role: string; full_name: string | null; email: string | null };

export function TeamForms({ members }: { members: Member[] }) {
  const [state, setState] = useState<SettingsState>({});
  const [pending, start] = useTransition();
  const run = (action: (f: FormData) => Promise<SettingsState>, form: FormData) =>
    start(async () => setState(await action(form)));
  const formFor = (id: string, extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("user_id", id);
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };

  return (
    <div className="space-y-5 border-t border-border pt-4">
      {members.length > 0 && (
        <ul className="space-y-3">
          {members.map((m) => {
            const name = m.full_name || m.email || "Team member";
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
                <Select
                  aria-label={`Role for ${name}`}
                  defaultValue={m.role}
                  disabled={pending}
                  className="w-36"
                  onChange={(e) => run(updateMemberRoleAction, formFor(m.user_id, { role: e.target.value }))}
                >
                  <option value="manager">Manager</option>
                  <option value="sales">Sales staff</option>
                </Select>
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(`Remove ${name} from this business? Their past records stay.`)) run(removeMemberAction, formFor(m.user_id));
                  }}
                >
                  Remove
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <form action={(f) => run(addMemberAction, f)} className="grid items-end gap-3 sm:grid-cols-[1fr_10rem_auto]">
        <Field label="Their email" htmlFor="member-email">
          <Input id="member-email" name="email" type="email" required autoComplete="off" />
        </Field>
        <Field label="Role" htmlFor="member-role">
          <Select id="member-role" name="role" defaultValue="sales">
            <option value="sales">Sales staff</option>
            <option value="manager">Manager</option>
          </Select>
        </Field>
        <Button type="submit" loading={pending}>Add person</Button>
      </form>
      <p className="text-sm text-muted">
        They create a free account first. Sales staff can sell and see stock; costs, profit and payroll stay hidden from them.
      </p>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.message && <FormMessage type="success">{state.message}</FormMessage>}
    </div>
  );
}
