import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(__dirname, "..", "..");
const MIGRATIONS_DIR = path.join(ROOT, "supabase", "migrations");
const BOOTSTRAP = path.join(__dirname, "bootstrap.sql");

/**
 * A fresh in-memory Postgres with the Supabase-style bootstrap and every
 * migration applied. Each test file gets its own database so tests can run
 * in parallel.
 */
export async function createTestDb(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(fs.readFileSync(BOOTSTRAP, "utf8"));

  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
    try {
      await db.exec(sql);
    } catch (error) {
      throw new Error(`Migration failed: ${file}\n${(error as Error).message}`, { cause: error });
    }
  }
  return db;
}

/**
 * Run `fn` as a specific user: sets auth.uid() and drops to the
 * `authenticated` role so row level security and column grants apply exactly
 * as they would for a real browser session.
 */
export async function asUser<T>(db: PGlite, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('test.uid', $1, false)`, [userId]);
  await db.exec(`set role authenticated`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
  }
}

/** Run `fn` as the platform super user (service side). */
export async function asSuper<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.exec(`reset role`);
  return fn();
}

export async function createUser(
  db: PGlite,
  email: string,
  fullName: string,
): Promise<string> {
  const res = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data)
     values ($1::text, jsonb_build_object('full_name', $2::text))
     returning id`,
    [email, fullName],
  );
  return res.rows[0].id;
}

/** Sign in as a user and create their business in one step. */
export async function createBusinessAs(
  db: PGlite,
  userId: string,
  name: string,
  template = "retail",
): Promise<string> {
  return asUser(db, userId, async () => {
    const res = await db.query<{ result: { id: string } }>(`select create_business($1, $2) as result`, [
      name,
      template,
    ]);
    return res.rows[0].result.id;
  });
}

export async function addMember(
  db: PGlite,
  actorId: string,
  businessId: string,
  userId: string,
  role: "owner" | "manager" | "sales",
): Promise<void> {
  await asUser(db, actorId, async () => {
    await db.query(`insert into public.business_members (business_id, user_id, role) values ($1,$2,$3)`, [
      businessId,
      userId,
      role,
    ]);
  });
}

/** Expect a query to fail; returns the error message. */
export async function expectError(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("Expected an error but the call succeeded");
}
