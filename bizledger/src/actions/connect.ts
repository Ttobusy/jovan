"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { friendlyError, isUuid, roleError } from "@/lib/action-utils";
import { requireBusiness } from "@/lib/auth";
import { IMPORT_KINDS, type ImportKind } from "@/lib/import";
import { createClient } from "@/lib/supabase/server";

export async function importAction(
  kind: ImportKind,
  rows: Array<Record<string, string>>,
): Promise<{ error?: string; imported?: number; skipped?: number }> {
  const context = await requireBusiness();
  const spec = IMPORT_KINDS[kind];
  if (!spec) return { error: "Choose what you are importing." };
  const denied = roleError(context.role, kind === "employees" ? "payroll.manage" : "import.run");
  if (denied) return { error: denied };
  if (!Array.isArray(rows) || rows.length === 0) return { error: "There are no rows to import." };
  const db = await createClient();
  const { data, error } = await db.rpc("import_records", { p_business_id: context.business.id, p_kind: kind, p_rows: rows });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/", "layout");
  return data as { imported: number; skipped: number };
}

/** The full key is returned once and never stored. We keep only its hash. */
export async function createKeyAction(name: string): Promise<{ error?: string; key?: string }> {
  const context = await requireBusiness();
  const denied = roleError(context.role, "keys.manage");
  if (denied) return { error: denied };
  const label = String(name).trim().slice(0, 60);
  if (!label) return { error: "Name the connection, for example “Website”." };
  const key = `bl_${randomBytes(24).toString("base64url")}`;
  const db = await createClient();
  const { error } = await db.from("api_keys").insert({
    business_id: context.business.id,
    name: label,
    prefix: key.slice(0, 8),
    key_hash: createHash("sha256").update(key).digest("hex"),
  });
  if (error) return { error: friendlyError(error.message) };
  revalidatePath("/connect");
  return { key };
}

export async function revokeKeyAction(form: FormData): Promise<void> {
  const context = await requireBusiness();
  const id = String(form.get("id") ?? "");
  if (roleError(context.role, "keys.manage") || !isUuid(id)) return;
  const db = await createClient();
  await db.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).eq("business_id", context.business.id);
  revalidatePath("/connect");
}
