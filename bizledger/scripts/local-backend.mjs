/**
 * A private, in-memory copy of the backend for trying BizLedger on your own
 * computer. It runs the real migrations and the real security rules, never
 * contacts the live database, and forgets everything when it stops.
 *
 *   npm run dev:local
 *   Sign in with  owner@local.test / local-owner-123  (or staff@local.test / local-staff-123)
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { PGlite } from "@electric-sql/pglite";

const ROOT = path.resolve(import.meta.dirname, "..");
const PORT = Number(process.env.LOCAL_BACKEND_PORT ?? 54399);
const db = new PGlite();

await db.exec(fs.readFileSync(path.join(ROOT, "tests/db/bootstrap.sql"), "utf8"));
const dir = path.join(ROOT, "supabase/migrations");
for (const file of fs.readdirSync(dir).sort()) if (file.endsWith(".sql")) await db.exec(fs.readFileSync(path.join(dir, file), "utf8"));
await db.exec(`create table auth.local_passwords(user_id uuid primary key, hash text not null)`);

const lit = (v) => (v === null || v === undefined ? "null" : `'${String(typeof v === "object" ? JSON.stringify(v) : v).replace(/'/g, "''")}'`);
const id = (v) => `"${String(v).replace(/"/g, '""')}"`;
const hash = (v) => createHash("sha256").update(v).digest("hex");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const secret = randomBytes(16).toString("hex");
const sign = (claims) => { const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}`; return `${body}.${hash(body + secret).slice(0, 43)}`; };
const verify = (token) => {
  const [h, p, s] = String(token ?? "").split(".");
  if (!s || hash(`${h}.${p}${secret}`).slice(0, 43) !== s) return null;
  return JSON.parse(Buffer.from(p, "base64url").toString());
};

const as = (claims, fn) => db.transaction(async (tx) => {
  const role = claims?.role ?? "anon";
  await tx.exec(`select set_config('request.jwt.claims', ${lit({ role, sub: claims?.sub })}, true), set_config('request.jwt.claim.sub', ${lit(claims?.sub ?? "")}, true)`);
  if (role !== "service_role") await tx.exec(`set local role ${role === "authenticated" ? "authenticated" : "anon"}`);
  return fn(tx);
});

/* ---- accounts ---- */
const userOf = async (uid) => {
  const u = (await db.query(`select id, email, raw_user_meta_data as user_metadata, created_at from auth.users where id=${lit(uid)}`)).rows[0];
  return u && { ...u, aud: "authenticated", role: "authenticated", app_metadata: {}, identities: [], email_confirmed_at: u.created_at };
};
const session = async (uid) => {
  const exp = Math.floor(Date.now() / 1000) + 86400;
  return { access_token: sign({ sub: uid, role: "authenticated", aud: "authenticated", exp }), token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: uid, user: await userOf(uid) };
};
const addUser = async (email, password, meta = {}) => {
  const uid = (await db.query(`insert into auth.users(email, raw_user_meta_data) values(${lit(email)}, ${lit(meta)}) returning id`)).rows[0].id;
  await db.exec(`insert into auth.local_passwords values(${lit(uid)}, ${lit(hash(password))})`);
  return uid;
};

/** One-time email links, printed to the terminal instead of being sent. */
const links = new Map();

async function auth(route, method, body, claims, url) {
  if (route === "signup") {
    if ((await db.query(`select 1 from auth.users where email=${lit(body.email)}`)).rows.length) return [422, { code: 422, error_code: "user_already_exists", msg: "User already registered" }];
    return [200, await session(await addUser(body.email, body.password, body.data))];
  }
  if (route === "token") {
    if (url.searchParams.get("grant_type") === "refresh_token") return [200, await session(body.refresh_token)];
    const u = (await db.query(`select u.id from auth.users u join auth.local_passwords p on p.user_id=u.id where u.email=${lit(body.email)} and p.hash=${lit(hash(body.password))}`)).rows[0];
    return u ? [200, await session(u.id)] : [400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }];
  }
  if (route === "user") {
    if (!claims?.sub) return [401, { msg: "invalid token" }];
    if (method === "PUT" && body.password) await db.exec(`update auth.local_passwords set hash=${lit(hash(body.password))} where user_id=${lit(claims.sub)}`);
    return [200, await userOf(claims.sub)];
  }
  if (route === "recover") {
    const u = (await db.query(`select id from auth.users where email=${lit(body.email)}`)).rows[0];
    if (u) { const t = randomBytes(16).toString("hex"); links.set(t, u.id); console.log(`[local email] /auth/confirm?token_hash=${t}&type=recovery`); }
    return [200, {}];
  }
  if (route === "verify") {
    const uid = links.get(body.token_hash);
    links.delete(body.token_hash);
    return uid ? [200, await session(uid)] : [403, { code: 403, error_code: "otp_expired", msg: "Email link is invalid or has expired" }];
  }
  return [route === "logout" ? 204 : 200, route === "logout" ? null : {}];
}

/* ---- the part of the REST interface the app uses ---- */
const splitTop = (s) => { const out = []; let depth = 0, cur = ""; for (const c of s) { if (c === "(") depth++; if (c === ")") depth--; if (c === "," && !depth) { out.push(cur); cur = ""; } else cur += c; } if (cur.trim()) out.push(cur); return out.map((x) => x.trim()); };
const fks = (await db.query(`select c.conrelid::regclass::text t, a.attname col, c.confrelid::regclass::text ref from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1] where c.contype='f' and array_length(c.conkey,1)=1`)).rows;

function columns(table, select, alias) {
  return splitTop(select || "*").map((part) => {
    const m = /^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/s.exec(part);
    if (!m) { const c = /^(?:(\w+):)?(\w+|\*)$/.exec(part); return c[2] === "*" ? `${alias}.*` : `${alias}.${id(c[2])}${c[1] ? ` as ${id(c[1])}` : ""}`; }
    const fk = fks.find((f) => f.t === table && (f.col === m[2] || f.ref === m[2]));
    if (fk) return `(select to_jsonb(e) from (select ${columns(fk.ref, m[3], "r")} from ${fk.ref} r where r.id=${alias}.${id(fk.col)}) e) as ${id(m[1] ?? m[2])}`;
    const back = fks.find((f) => f.t === m[2] && f.ref === table);
    return `(select coalesce(jsonb_agg(to_jsonb(e)),'[]') from (select ${columns(m[2], m[3], "r")} from ${id(m[2])} r where r.${id(back.col)}=${alias}.id) e) as ${id(m[1] ?? m[2])}`;
  }).join(", ");
}
const OPS = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
function condition(col, expr) {
  const m = /^(not\.)?(\w+)\.(.*)$/s.exec(expr);
  const [, not, op, v] = m;
  const c = id(col);
  let sql;
  if (OPS[op]) sql = `${c} ${OPS[op]} ${lit(v)}`;
  else if (op === "is") sql = `${c} is ${/^(null|true|false)$/.test(v) ? v : "null"}`;
  else if (op === "in") sql = `${c} in (${v.slice(1, -1).split(",").map((x) => lit(x.replace(/^"|"$/g, ""))).join(",") || "null"})`;
  else if (op === "ilike" || op === "like") sql = `${c} ${op} ${lit(v.replace(/\*/g, "%"))}`;
  else if (op === "cs") sql = `${c} @> ${lit(v)}`;
  else throw new Error(`local backend: filter ${op} is not supported`);
  return not ? `not (${sql})` : sql;
}
const where = (url) => {
  const c = [];
  for (const [k, v] of url.searchParams) {
    if (["select", "order", "limit", "offset", "on_conflict", "columns"].includes(k)) continue;
    if (k === "or") c.push(`(${splitTop(v.slice(1, -1)).map((p) => { const i = p.indexOf("."); return condition(p.slice(0, i), p.slice(i + 1)); }).join(" or ")})`);
    else c.push(condition(k, v));
  }
  return c.length ? ` where ${c.join(" and ")}` : "";
};

async function rest(route, req, body, claims, url) {
  const prefer = req.headers.prefer ?? "";
  const single = (req.headers.accept ?? "").includes("pgrst.object");
  return as(claims, async (tx) => {
    if (route.startsWith("rpc/")) {
      const args = Object.entries(body ?? {}).map(([k, v]) => `${id(k)} => ${lit(v)}`).join(", ");
      return [200, (await tx.query(`select to_jsonb(public.${id(route.slice(4))}(${args})) as r`)).rows[0].r];
    }
    const table = route;
    const select = url.searchParams.get("select");
    const returning = prefer.includes("return=representation");
    const many = (rows) => single ? (rows.length === 1 ? [200, rows[0]] : [406, { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: `The result contains ${rows.length} rows` }]) : [200, rows];
    const ret = returning ? ` returning ${columns(table, select, id(table))}` : "";
    const run = async (sql) => returning ? many((await tx.query(`with x as (${sql}${ret}) select to_jsonb(x) r from x`)).rows.map((r) => r.r)) : (await tx.query(sql), [204, null]);

    if (req.method === "POST") {
      const rows = Array.isArray(body) ? body : [body];
      const cols = [...new Set(rows.flatMap(Object.keys))].map(id).join(",");
      const keys = url.searchParams.get("on_conflict");
      const upsert = prefer.includes("merge-duplicates") && keys ? ` on conflict (${keys}) do update set ${cols.split(",").map((c) => `${c}=excluded.${c}`).join(",")}` : "";
      const out = await run(`insert into ${id(table)} (${cols}) select ${cols} from jsonb_populate_recordset(null::${id(table)}, ${lit(rows)})${upsert}`);
      return [out[0] === 204 ? 201 : out[0], out[1]];
    }
    if (req.method === "PATCH") {
      const cols = Object.keys(body).map(id);
      return run(`update ${id(table)} set ${cols.map((c) => `${c}=(select ${c} from jsonb_populate_record(null::${id(table)}, ${lit(body)}))`).join(",")}${where(url)}`);
    }
    if (req.method === "DELETE") return run(`delete from ${id(table)}${where(url)}`);

    let headers = {};
    if (prefer.includes("count=exact")) headers = { "content-range": `0-0/${(await tx.query(`select count(*)::int c from ${id(table)}${where(url)}`)).rows[0].c}` };
    if (req.method === "HEAD") return [200, null, headers];
    const order = url.searchParams.get("order");
    const by = order ? ` order by ${order.split(",").map((o) => { const [c, ...d] = o.split("."); return `t.${id(c)} ${d.includes("desc") ? "desc" : "asc"}${d.includes("nullslast") ? " nulls last" : d.includes("nullsfirst") ? " nulls first" : ""}`; }).join(",")}` : "";
    const lim = (url.searchParams.get("limit") ? ` limit ${Number(url.searchParams.get("limit"))}` : "") + (url.searchParams.get("offset") ? ` offset ${Number(url.searchParams.get("offset"))}` : "");
    const rows = (await tx.query(`select to_jsonb(x) r from (select ${columns(table, select, "t")} from ${id(table)} t${where(url)}${by}${lim}) x`)).rows.map((r) => r.r);
    return [...many(rows), headers];
  });
}

/* ---- a pretend Paystack: no money, no network ---- */
const PAY_KEY = "sk_test_local";
const APP = `http://localhost:${process.env.PORT ?? 3000}`;
const sales = new Map();
async function paystack(req, url, raw) {
  const [, , a, b, ref] = url.pathname.split("/");
  const json = (code, data, message) => [code, { "content-type": "application/json" }, JSON.stringify({ status: code === 200, message, data })];
  if (a === "pay") {
    const t = sales.get(b);
    if (!t) return [404, {}, "No such payment"];
    const pick = url.searchParams.get("do");
    if (!pick) return [200, { "content-type": "text/html; charset=utf-8" }, `<!doctype html><meta name=viewport content="width=device-width"><title>Pretend payment</title><style>body{font:18px/1.5 system-ui;max-width:26rem;margin:12vh auto;padding:0 20px}a{display:block;margin:10px 0;padding:14px 18px;border:2px solid #10231c;border-radius:10px;color:#10231c;text-decoration:none;font-weight:600}a:first-of-type{background:#10231c;color:#fff}</style><h1>Pretend payment page</h1><p>No money moves here. On the live site, Paystack's own page opens instead.</p><p><b>NGN ${(t.amount / 100).toLocaleString("en-NG")}</b></p><a href="?do=paid">Pay it</a><a href="?do=transfer">Pay by transfer that lands 15 seconds later</a><a href="?do=short">Pay the wrong amount</a><a href="?do=declined">Have the card declined</a><a href="?do=left">Leave without paying</a>`];
    t.status = { paid: "success", short: "success", declined: "failed", left: "abandoned", transfer: "pending" }[pick] ?? "abandoned";
    if (pick === "short") t.amount = 10000;
    if (pick === "transfer") { t.channel = "bank_transfer"; setTimeout(() => { t.status = "success"; t.paid_at = new Date().toISOString(); }, 15000); }
    if (t.status === "success") {
      t.paid_at = new Date().toISOString();
      const body = JSON.stringify({ event: "charge.success", data: { ...t } });
      fetch(`${APP}/api/billing/webhook`, { method: "POST", body, headers: { "x-paystack-signature": createHmac("sha512", PAY_KEY).update(body).digest("hex") } }).catch(() => {});
    }
    return [302, { location: `${t.callback}?trxref=${b}&reference=${b}` }, ""];
  }
  if (req.headers.authorization !== `Bearer ${PAY_KEY}`) return json(401, null, "Invalid key");
  if (b === "initialize") {
    const p = JSON.parse(raw);
    if (sales.has(p.reference)) return json(400, null, "Duplicate Transaction Reference");
    sales.set(p.reference, { domain: "test", status: "abandoned", reference: p.reference, amount: p.amount, currency: p.currency, channel: "card", paid_at: null, callback: p.callback_url });
    return json(200, { authorization_url: `http://127.0.0.1:${PORT}/paystack/pay/${p.reference}`, reference: p.reference });
  }
  const t = sales.get(ref);
  return t ? json(200, t, "Verification successful") : json(400, null, "Transaction reference not found");
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const cors = { "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range" };
  if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
  let raw = ""; for await (const c of req) raw += c;
  if (url.pathname.startsWith("/paystack/")) { const [code, head, text] = await paystack(req, url, raw); return res.writeHead(code, head).end(text); }
  // Moves dates and the like while testing. This database is pretend and only answers this computer.
  if (url.pathname === "/__test/sql" && req.method === "POST") return db.exec(raw).then((r) => res.writeHead(200).end(JSON.stringify(r.at(-1)?.rows ?? [])), (e) => res.writeHead(400).end(e.message));
  let out;
  try {
    const body = raw ? JSON.parse(raw) : undefined;
    const claims = verify((req.headers.authorization ?? "").replace(/^Bearer /i, ""));
    const [, area, , ...rest_] = url.pathname.split("/");
    const route = rest_.join("/");
    out = area === "auth" ? await auth(route, req.method, body, claims, url) : area === "rest" ? await rest(route, req, body, claims, url) : [404, { message: "File uploads are not available locally" }];
  } catch (e) {
    if (!/^(P0001|42501|28000|23)/.test(e.code ?? "")) console.error("local backend:", req.method, url.pathname, e.message);
    out = [400, { code: e.code ?? "XX000", message: e.message, details: e.detail ?? null, hint: null }];
  }
  res.writeHead(out[0], { ...cors, ...out[2], "content-type": "application/json" }).end(out[1] === null ? undefined : JSON.stringify(out[1]));
}).listen(PORT, "127.0.0.1");

/* ---- a sample business ---- */
const owner = await addUser("owner@local.test", "local-owner-123", { full_name: "Local Owner" });
const staff = await addUser("staff@local.test", "local-staff-123", { full_name: "Local Staff" });
// Confirms bank transfers at /admin.
const admin = await addUser("admin@local.test", "local-admin-123", { full_name: "Local Admin" });
await db.query(`update profiles set is_super_admin=true where id=${lit(admin)}`);
await as({ role: "authenticated", sub: owner }, async (tx) => {
  const biz = (await tx.query(`select create_business('Sample Stores','retail') r`)).rows[0].r.id;
  await tx.query(`select seed_sample_data(${lit(biz)})`);
  await tx.exec(`insert into business_members(business_id,user_id,role) values(${lit(biz)},${lit(staff)},'sales');
    insert into employees(business_id,name,job_title,salary) values(${lit(biz)},'Ada Obi','Cashier',80000),(${lit(biz)},'Bayo Ade','Store keeper',65000);
    select create_debt(${lit(biz)},'receivable','Tunde Bello',34500,now()-interval '9 days','+2348098765432');
    select record_expense(${lit(biz)},12000,null,'Internet',now()-interval '32 days','monthly');`);
});

const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: sign({ role: "anon" }),
  SUPABASE_SERVICE_ROLE_KEY: sign({ role: "service_role" }),
  PAYSTACK_SECRET_KEY: PAY_KEY,
  PAYSTACK_API_URL: `http://127.0.0.1:${PORT}/paystack`,
  NEXT_PUBLIC_JOVAN_URL: "http://localhost:3100",
  NEXT_PUBLIC_APP_URL: `http://localhost:${process.env.PORT ?? 3000}`,
};
const [cmd = "dev", ...extra] = process.argv.slice(2);
const next = path.join(ROOT, "node_modules/next/dist/bin/next");
const run = (args) => new Promise((ok) => spawn(process.execPath, [next, ...args], { cwd: ROOT, env, stdio: "inherit" }).on("exit", ok));
if (cmd === "start") { const code = await run(["build"]); if (code) process.exit(code); }
process.exit(await run([cmd, ...extra]));
