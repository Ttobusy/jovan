"use server";

import { revalidatePath } from "next/cache";
import { friendlyError, isUuid } from "@/lib/action-utils";
import { requireBusiness } from "@/lib/auth";
import { aiEnabled, runBrain } from "@/lib/bot/brain";
import { runCommands, type CommandResult } from "@/lib/bot/commands";
import { serverBackend } from "@/lib/bot/server";
import type { Args, BotReply, ChatTurn, Proposal, WriteTool } from "@/lib/bot/types";
import { AI_REPLIES_PER_DAY } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

const DAILY_AI_REPLIES = Number(process.env.BOT_DAILY_LIMIT ?? AI_REPLIES_PER_DAY);

/** What the buttons in the app say. The built-in commands handle these exactly, so they cost nothing. */
const BUTTONS = /^(prepare payroll|mark payroll as paid|record my repeating expenses|chase overdue customers|what is low in stock\?|who owes me\?|what sold today\?|how much did i make this month\?)$/i;

export async function nameBotAction(name: string): Promise<{ error?: string }> {
  const context = await requireBusiness();
  const clean = String(name).trim().slice(0, 24);
  if (!clean) return { error: "Give your bot a name." };
  const db = await createClient();
  const { error } = await db
    .from("assistants")
    .upsert({ business_id: context.business.id, user_id: context.user.id, name: clean }, { onConflict: "business_id,user_id" });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/", "layout");
  return {};
}

export async function finishTourAction(): Promise<void> {
  const context = await requireBusiness();
  const db = await createClient();
  await db
    .from("assistants")
    .update({ tour_done_at: new Date().toISOString() })
    .eq("business_id", context.business.id)
    .eq("user_id", context.user.id);
}

export async function askBotAction(input: string, history: ChatTurn[]): Promise<BotReply> {
  const context = await requireBusiness();
  const db = await createClient();
  const backend = serverBackend(context, db);
  const text = String(input).trim().slice(0, 1000);
  const empty: BotReply = { text: "", proposals: [], links: [], mode: "basic" };
  if (!text) return empty;

  let result: CommandResult | null = null;
  if (aiEnabled() && !BUTTONS.test(text)) {
    const { data: allowed } = await db.rpc("take_bot_turn", { p_business_id: context.business.id, p_limit: DAILY_AI_REPLIES });
    if (allowed) {
      const { data: me } = await db
        .from("assistants").select("name").eq("business_id", context.business.id).eq("user_id", context.user.id).maybeSingle();
      try {
        result = await runBrain(backend, me?.name ?? "the task bot", Array.isArray(history) ? history : [], text);
      } catch (error) {
        // The built-in commands still work when the AI service does not.
        console.error("bot", error);
      }
    }
  }

  try {
    result ??= await runCommands(backend, text, (Array.isArray(history) ? history : []).filter((h) => h?.role === "user").slice(-6).map((h) => String(h.text).slice(0, 1000)));
    const proposals: Proposal[] = [];
    for (const draft of result.drafts) {
      const { data, error } = await db
        .from("bot_tasks")
        .insert({ business_id: context.business.id, tool: draft.tool, args: draft.args, title: draft.title, details: draft.details })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      proposals.push({ id: data.id, tool: draft.tool, title: draft.title, details: draft.details, status: "proposed" });
    }
    return { text: result.text, proposals, links: result.links, mode: result.mode };
  } catch (error) {
    console.error("bot", error);
    return { ...empty, text: "I couldn't reach your records just now. Nothing was saved. Please try again." };
  }
}

/**
 * Approve or decline a drafted task. The details come from the database, not
 * from the browser, and a task can only ever run once.
 */
export async function decideTaskAction(id: string, approve: boolean): Promise<{ status: Proposal["status"]; result: string }> {
  const context = await requireBusiness();
  if (!isUuid(id)) return { status: "failed", result: "That task could not be found." };
  const db = await createClient();
  const decided = new Date().toISOString();

  const { data: task, error } = await db
    .from("bot_tasks")
    .update({ status: approve ? "running" : "declined", decided_at: decided })
    .eq("id", id)
    .eq("business_id", context.business.id)
    .eq("status", "proposed")
    .select("id, tool, args")
    .maybeSingle();
  if (error) return { status: "failed", result: friendlyError(error.message) };
  if (!task) return { status: "failed", result: "This was already decided." };
  if (!approve) return { status: "declined", result: "Declined. Nothing was saved." };

  let status: Proposal["status"] = "done";
  let result: string;
  try {
    result = await serverBackend(context, db).execute(task.tool as WriteTool, task.args as Args);
  } catch (e) {
    status = "failed";
    result = friendlyError(e instanceof Error ? e.message : null);
  }
  await db.from("bot_tasks").update({ status, result }).eq("id", id);
  revalidatePath("/", "layout");
  return { status, result };
}

export async function doneReminderAction(id: string): Promise<void> {
  const context = await requireBusiness();
  if (!isUuid(id)) return;
  const db = await createClient();
  await db.from("reminders").update({ done_at: new Date().toISOString() }).eq("id", id).eq("user_id", context.user.id);
  revalidatePath("/dashboard");
}
