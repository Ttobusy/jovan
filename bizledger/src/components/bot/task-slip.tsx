"use client";

import { useState } from "react";
import type { Proposal } from "@/lib/bot/types";

/** A drafted task on carbon paper. It waits until a person stamps it. */
export function TaskSlip({
  task,
  onDecide,
}: {
  task: Proposal;
  onDecide: (id: string, approve: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const decide = async (approve: boolean) => {
    setBusy(true);
    await onDecide(task.id, approve);
    setBusy(false);
  };
  const done = task.status === "done";

  return (
    <div className="slip slip-in overflow-hidden px-4 pt-3.5 tnum text-[13px]" data-status={task.status}>
      <p className="font-sans text-[15px] font-semibold">{task.title}</p>
      <dl className="mt-2 space-y-1">
        {task.details.map((d, i) => (
          <div key={i} className="leader">
            <dt className="min-w-0 break-words">{d.label}</dt>
            <i aria-hidden />
            <dd className="max-w-[60%] break-words text-right font-medium">{d.value}</dd>
          </div>
        ))}
      </dl>

      {task.status === "proposed" || task.status === "running" ? (
        <div className="mt-3 flex gap-2 font-sans">
          <button
            type="button"
            disabled={busy || task.status === "running"}
            onClick={() => decide(true)}
            className="h-11 flex-1 rounded-xl bg-field text-sm font-semibold text-white transition-colors hover:bg-field-700 disabled:opacity-60"
          >
            {busy ? "Saving…" : "Approve"}
          </button>
          <button
            type="button"
            disabled={busy || task.status === "running"}
            onClick={() => decide(false)}
            className="h-11 rounded-xl border border-[#a9b8b0] px-4 text-sm font-semibold hover:bg-[#f1f4f1] disabled:opacity-60"
          >
            Decline
          </button>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-3 font-sans" role="status">
          {done && <span className="stamp stamp-in shrink-0 text-base">Approved</span>}
          <p className={`text-sm ${task.status === "failed" ? "font-medium text-[#b4271f]" : ""}`}>{task.result}</p>
        </div>
      )}
    </div>
  );
}
