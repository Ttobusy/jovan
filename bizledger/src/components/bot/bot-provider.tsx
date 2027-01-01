"use client";

import { ArrowUp, Pencil, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { BotReply, ChatTurn, Proposal } from "@/lib/bot/types";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { renameFrom } from "@/lib/bot/phrases";
import { BotMark } from "./bot-mark";
import { TaskSlip } from "./task-slip";
import { Tour } from "./tour";

interface Message {
  id: number;
  role: "user" | "bot";
  text: string;
  proposals: Proposal[];
  links: BotReply["links"];
}

interface BotApi {
  name: string;
  open: () => void;
  ask: (text: string) => void;
  startTour: () => void;
}

const Context = createContext<BotApi | null>(null);
export function useBot(): BotApi {
  const api = useContext(Context);
  if (!api) throw new Error("useBot needs BotProvider");
  return api;
}

export interface BotProviderProps {
  /** Null until the person names it. */
  name: string | null;
  tourDone: boolean;
  /** Drafts still waiting from an earlier visit. */
  waiting?: Proposal[];
  /** The page the tour runs on. */
  home: string;
  suggestions: string[];
  send: (text: string, history: ChatTurn[]) => Promise<BotReply>;
  decide: (id: string, approve: boolean) => Promise<{ status: Proposal["status"]; result: string }>;
  rename: (name: string) => Promise<{ error?: string }>;
  finishTour: () => void;
  children: ReactNode;
}

const LINK = "flex min-h-11 items-center justify-between gap-3 rounded-xl bg-slip-mint px-3.5 py-2 text-sm font-semibold text-slip-ink hover:brightness-95";

const LATER_KEY = "bl-bot-later";
const never = () => () => {};
const wasPutOff = () => {
  try {
    return localStorage.getItem(LATER_KEY) === "1";
  } catch {
    return false;
  }
};

let nextId = 1;

export function BotProvider({ name: savedName, tourDone, waiting = [], home, suggestions, send, decide, rename, finishTour, children }: BotProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [name, setName] = useState(savedName);
  // Ask for a name once, on the home page only. After "Later" the pencil and the chat still offer it.
  const putOff = useSyncExternalStore(never, wasPutOff, () => true);
  const [namingChoice, setNaming] = useState<boolean | null>(null);
  const naming = namingChoice ?? (!savedName && !putOff && pathname === home);
  const [isOpen, setOpen] = useState(false);
  const [touring, setTouring] = useState(Boolean(savedName) && !tourDone);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>(() =>
    waiting.length
      ? [{ id: 0, role: "bot", text: waiting.length === 1 ? "This one is still waiting for you." : "These are still waiting for you.", proposals: waiting, links: [] }]
      : [],
  );
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const latest = useRef(messages);
  const working = useRef(false);
  useEffect(() => {
    latest.current = messages;
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [messages, busy, isOpen]);

  const open = useCallback(() => {
    opener.current = document.activeElement as HTMLElement | null;
    setOpen(true);
    // Not on touch screens, where focus would throw the keyboard over the chat.
    if (window.matchMedia("(pointer: fine)").matches) requestAnimationFrame(() => input.current?.focus());
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    opener.current?.focus?.();
  }, []);

  const ask = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      open();
      if (!text || working.current) return;
      working.current = true;
      setBusy(true);
      setDraft("");
      const history = latest.current.map((m): ChatTurn => {
        const slips = m.proposals.map((p) => `[${p.title}: ${p.status}]`).join(" ");
        return { role: m.role, text: [m.text, slips].filter(Boolean).join("\n") };
      });
      setMessages((all) => [...all, { id: nextId++, role: "user", text, proposals: [], links: [] }]);
      let reply: BotReply;
      const newName = renameFrom(text);
      try {
        if (newName) {
          const { error } = await rename(newName);
          if (!error) setName(newName);
          reply = { text: error ?? `Done. I'm ${newName} now.`, proposals: [], links: [], mode: "basic" };
        } else reply = await send(text, history);
      } catch {
        reply = { text: "I couldn't reach BizLedger just now. Nothing was saved. Check your connection and try again.", proposals: [], links: [], mode: "basic" };
      }
      setMessages((all) => [...all, { id: nextId++, role: "bot", text: reply.text, proposals: reply.proposals, links: reply.links }]);
      working.current = false;
      setBusy(false);
    },
    [open, rename, send],
  );

  const settle = useCallback(
    async (id: string, approve: boolean) => {
      let outcome: { status: Proposal["status"]; result: string };
      try {
        outcome = await decide(id, approve);
      } catch {
        outcome = { status: "failed", result: "The connection dropped. Check your records before trying again." };
      }
      setMessages((all) => all.map((m) => ({ ...m, proposals: m.proposals.map((p) => (p.id === id ? { ...p, ...outcome } : p)) })));
    },
    [decide],
  );

  const startTour = useCallback(() => {
    setOpen(false);
    if (pathname !== home) router.push(home);
    setTouring(true);
  }, [home, pathname, router]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, close]);

  const shown = name ?? "Task bot";
  const api = useMemo(() => ({ name: shown, open, ask, startTour }), [shown, open, ask, startTour]);
  const waitingCount = messages.reduce((n, m) => n + m.proposals.filter((p) => p.status === "proposed").length, 0);

  return (
    <Context.Provider value={api}>
      {children}

      {/* Desktop opener. On phones the bot sits in the bottom bar. */}
      {!isOpen && (
        <button
          type="button"
          onClick={open}
          data-tour="bot"
          className="no-print fixed bottom-6 right-6 z-30 hidden h-14 items-center gap-3 rounded-xl bg-field pl-3 pr-5 text-sm font-semibold text-white shadow-lg shadow-black/20 transition-transform hover:-translate-y-0.5 lg:flex"
        >
          <BotMark name={shown} />
          Ask {shown}
          {waitingCount > 0 && <span className="rounded-full bg-stamp px-2 py-0.5 text-xs">{waitingCount} waiting</span>}
        </button>
      )}

      <section
        aria-label={`Chat with ${shown}`}
        inert={!isOpen}
        className={cn(
          "no-print fixed inset-0 z-50 flex flex-col bg-field text-white transition-[transform,visibility] duration-300 ease-out sm:left-auto sm:w-[26rem] sm:shadow-2xl",
          isOpen ? "visible translate-x-0" : "invisible translate-y-full sm:translate-x-full sm:translate-y-0",
        )}
      >
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-white/15 px-4">
          <BotMark name={shown} size={36} />
          <h2 className="min-w-0 flex-1 truncate font-display text-lg font-semibold">{shown}</h2>
          <button type="button" onClick={() => setNaming(true)} aria-label="Change the bot's name" className="flex size-11 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white">
            <Pencil className="size-4" />
          </button>
          <button type="button" onClick={close} aria-label="Close chat" className="flex size-11 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white">
            <X className="size-5" />
          </button>
        </header>

        <div ref={log} role="log" aria-live="polite" className="flex-1 space-y-4 overflow-y-auto px-4 py-5 scrollbar-thin">
          <p className="max-w-[88%] text-[15px] leading-relaxed">
            Tell me what happened, or what to change: a sale, a price, new stock, someone&apos;s pay. I write it up and you approve it. I can&apos;t move money, and nothing is saved until you say so.
          </p>
          {messages.map((m) => (
            <div key={m.id} className={cn("space-y-3", m.role === "user" && "flex justify-end")}>
              {m.text && (
                <p className={cn("whitespace-pre-line text-[15px] leading-relaxed", m.role === "user" ? "max-w-[85%] rounded-xl bg-field-700 px-3.5 py-2.5" : "max-w-[92%]")}>{m.text}</p>
              )}
              {m.proposals.map((p) => (
                <TaskSlip key={p.id} task={p} onDecide={settle} />
              ))}
              {m.links.length > 0 && (
                <ul className="space-y-2">
                  {m.links.map((l) => (
                    <li key={l.href}>
                      {l.href.startsWith("/") ? (
                        <Link href={l.href} onClick={() => setOpen(false)} className={LINK}>
                          <span className="min-w-0 truncate">{l.label}</span>
                          <span className="shrink-0">Go there</span>
                        </Link>
                      ) : (
                        <a href={l.href} target="_blank" rel="noreferrer" className={LINK}>
                          <span className="min-w-0 truncate">{l.label}</span>
                          <span className="shrink-0">Open WhatsApp</span>
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {busy && <p className="animate-pulse text-[15px] text-white/80">Writing it up…</p>}
        </div>

        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2 px-4 pb-3">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className="min-h-11 rounded-xl border border-white/30 px-3.5 text-left text-sm font-medium hover:bg-white/10">
                {s}
              </button>
            ))}
            {!name && (
              <button type="button" onClick={() => setNaming(true)} className="min-h-11 rounded-xl border border-white/30 px-3.5 text-sm font-medium hover:bg-white/10">
                Give me a name
              </button>
            )}
            <button type="button" onClick={() => ask("What can you do?")} className="min-h-11 rounded-xl border border-white/30 px-3.5 text-sm font-medium hover:bg-white/10">
              What can you do?
            </button>
            <button type="button" onClick={startTour} className="min-h-11 rounded-xl border border-white/30 px-3.5 text-sm font-medium hover:bg-white/10">
              Show me around
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
          className="flex shrink-0 items-end gap-2 border-t border-white/15 p-3"
          style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
        >
          <label htmlFor="bot-input" className="sr-only">Message {shown}</label>
          <textarea
            id="bot-input"
            ref={input}
            rows={1}
            value={draft}
            maxLength={1000}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                ask(draft);
              }
            }}
            placeholder="Spent 5,000 on fuel"
            className="max-h-32 min-h-12 flex-1 resize-none rounded-xl bg-paper px-3.5 py-3 text-base text-slip-ink placeholder:text-[#5d7067] focus:outline-none focus:ring-2 focus:ring-slip-mint"
          />
          <button type="submit" disabled={busy || !draft.trim()} aria-label="Send" className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-stamp text-white disabled:opacity-50">
            <ArrowUp className="size-5" />
          </button>
        </form>
      </section>

      <NameDialog
        open={naming}
        current={name}
        onClose={() => {
          setNaming(false);
          try {
            if (!name) localStorage.setItem(LATER_KEY, "1");
          } catch {}
        }}
        onSave={async (value) => {
          const result = await rename(value);
          if (result.error) return result.error;
          const first = !name;
          setName(value);
          setNaming(false);
          if (first && !tourDone) startTour();
          return null;
        }}
      />

      {touring && !naming && pathname === home && (
        <Tour
          name={shown}
          onEnd={(finished) => {
            setTouring(false);
            finishTour();
            if (finished) {
              open();
              setDraft(suggestions[0] ?? "");
            }
          }}
        />
      )}
    </Context.Provider>
  );
}

function NameDialog({ open, current, onClose, onSave }: { open: boolean; current: string | null; onClose: () => void; onSave: (name: string) => Promise<string | null> }) {
  const [value, setValue] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} size="sm" title={current ? "Rename your bot" : "Name your task bot"} description={current ? undefined : "It writes up your sales, expenses and payroll for you to approve. What should it be called?"}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const clean = value.trim();
          if (!clean) return setError("Type a name first.");
          setBusy(true);
          setError(await onSave(clean));
          setBusy(false);
        }}
      >
        <div className="flex items-end gap-3">
          <BotMark name={value || "?"} size={44} />
          <Field label="Name" htmlFor="bot-name" className="flex-1">
            <Input id="bot-name" autoFocus autoComplete="off" maxLength={24} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Kemi" />
          </Field>
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <div className="flex gap-2">
          <Button type="submit" loading={busy} className="flex-1">{current ? "Save" : "Save and show me around"}</Button>
          <Button type="button" variant="ghost" onClick={onClose}>{current ? "Cancel" : "Later"}</Button>
        </div>
      </form>
    </Modal>
  );
}
