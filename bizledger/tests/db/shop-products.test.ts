import { createHash } from "node:crypto";
import { beforeAll, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createBusinessAs, createTestDb, createUser, expectError } from "./harness";

let db: PGlite, owner: string, biz: string, other: string;
const anon = async <T>(sql: string, params: unknown[]) => {
  await db.query(`select set_config('test.uid','',false)`);
  await db.exec("set role anon");
  try { return (await db.query<{ r: T }>(sql, params)).rows[0].r; } finally { await db.exec("reset role"); }
};
type Result = { results: { id: string; ok?: boolean; error?: string }[] };
const push = (items: unknown, key = "k1", off = false) => anon<Result>("select api_products($1,$2::jsonb,$3) as r", [key, JSON.stringify(items), off]);
const ingest = (kind: string, ext: string, body: unknown, key = "k1") => anon<Record<string, unknown>>("select api_ingest($4,$1,$2,$3::jsonb) as r", [kind, ext, JSON.stringify(body), key]);
const bag = { id: "p1", version: 10, listed: true, name: "Ankara Bag", type: "product", price: 7500, old_price: 9000, stock: 5, category: "Bags", image: "https://x.test/a.webp", description: "Hand made" };
const get = async (id = "p1") => (await db.query<Record<string, unknown>>("select *, stock_qty::float stock, selling_price::float price from products where business_id=$1 and source_id=$2", [biz, id])).rows[0];
const mine = (sql: string, params: unknown[] = []) => asUser(db, owner, () => db.query(sql, params));

beforeAll(async () => {
  db = await createTestDb();
  owner = await createUser(db, "o@s.test", "Owner");
  const stranger = await createUser(db, "x@s.test", "Stranger");
  biz = await createBusinessAs(db, owner, "Bag Shop", "services");
  other = await createBusinessAs(db, stranger, "Other Shop", "services");
  await db.query("insert into api_keys(business_id,name,prefix,key_hash,created_by) values($1,'JOVAN','bl_1','k1',$2),($1,'JOVAN','bl_2','k2',$2)", [biz, owner]);
  await db.query("delete from products where business_id in ($1,$2)", [biz, other]);
});

it("lists a product exactly as the shop does, once", async () => {
  await push([bag]); await push([bag]);
  expect(await get()).toMatchObject({ name: "Ankara Bag", price: 7500, stock: 5, image_url: "https://x.test/a.webp", description: "Hand made", is_active: true });
  expect((await db.query("select 1 from products")).rows.length).toBe(1);
  expect((await db.query("select 1 from categories where business_id=$1 and name='Bags' and kind='product'", [biz])).rows.length).toBe(1);
});

it("follows a change and ignores an older one that arrives late", async () => {
  await push([{ ...bag, version: 12, name: "Ankara Tote", price: 8000, stock: 3 }]);
  await push([{ ...bag, version: 11, stock: 9 }]);
  expect(await get()).toMatchObject({ name: "Ankara Tote", price: 8000, stock: 3 });
});

it("lets the owner set the cost but not the listing", async () => {
  await mine("update products set cost_price=3000, low_stock_threshold=1 where source_id='p1'");
  await mine("update products set stock_qty=99 where source_id='p1'");
  expect((await get()).stock).toBe(3);
  expect(await expectError(() => mine("update products set selling_price=1 where source_id='p1'"))).toMatch(/comes from JOVAN. Change it there/);
});

it("records a sale against the product, with its cost, without taking stock twice", async () => {
  // The last three were ordered, so the shop already shows none left.
  await push([{ ...bag, version: 13, name: "Ankara Tote", price: 8000, stock: 0 }]);
  const r = await ingest("sale", "o1", { items: [{ source_id: "p1", name: "Old name", qty: 2, unit_price: 8000 }, { source_id: "p1", name: "Old name", qty: 1, unit_price: 8000 }], match_names: true });
  const sale = (await db.query<{ total: number; cost: number }>("select total::float total, cost_total::float cost from sales where id=$1", [r.sale_id])).rows[0];
  expect(sale).toEqual({ total: 24000, cost: 9000 });
  expect((await get()).stock).toBe(0);
  await ingest("cancel_sale", "o1", {});
  expect((await get()).stock).toBe(0);
});

it("hides an unlisted product and brings it back", async () => {
  await push([{ ...bag, version: 20, listed: false }]);
  expect((await get()).is_active).toBe(false);
  await push([{ ...bag, version: 21, stock: 4 }]);
  expect(await get()).toMatchObject({ is_active: true, stock: 4 });
  await push([{ ...bag, id: "draft", listed: false }]);
  expect(await get("draft")).toBeUndefined();
});

it("joins a product already typed in under the same name", async () => {
  await mine("insert into products(business_id,name,cost_price,selling_price,stock_qty) values($1,'Silk Scarf',900,2000,7)", [biz]);
  await push([{ id: "p2", version: 1, name: "silk scarf", price: 2500, stock: 6 }]);
  expect(await get("p2")).toMatchObject({ price: 2500, stock: 6, cost_price: "900.00" });
  expect((await db.query("select 1 from products where lower(name)='silk scarf'")).rows.length).toBe(1);
});

it("one bad product does not stop the others, and unsafe images are dropped", async () => {
  const r = await push([{ id: "bad", version: 1, name: " ", price: 1 }, { id: "bad2", version: 1, name: "X", price: "abc" }, { id: "p3", version: 1, name: "Braiding", type: "service", price: 5000, image: "javascript:alert(1)" }]);
  expect(r.results.map((x) => Boolean(x.error))).toEqual([true, true, false]);
  expect(await get("p3")).toMatchObject({ type: "service", track_stock: false, image_url: null });
});

it("archives a deleted product, and its late orders still find it", async () => {
  await push([{ id: "p2", version: 9, deleted: true }]);
  expect(await get("p2")).toMatchObject({ is_active: false, source_key_id: null });
  const r = await ingest("sale", "o2", { items: [{ source_id: "p2", name: "Silk Scarf", qty: 10, unit_price: 2500 }] });
  expect((await db.query<{ c: number }>("select cost_total::float c from sales where id=$1", [r.sale_id])).rows[0].c).toBe(9000);
});

it("signs a pass only for the owner, and never shows the secret", async () => {
  const secret = "s".repeat(43), store = { id: "3f0f0a52-6f0e-4c39-9a53-0c5f0f3c8c11", name: "Ada Bags", secret };
  const link = (key: string, s: unknown) => db.query("select api_store($1,$2::jsonb) as r", [key, JSON.stringify(s)]);
  const pass = (who: string, b = biz) => asUser(db, who, async () => (await db.query<{ t: string | null }>("select shop_ticket($1) t", [b])).rows[0].t);
  expect(await pass(owner)).toBeNull();
  expect(await expectError(() => link("nope", store))).toMatch(/invalid api key/);
  expect(await expectError(() => link("k1", { ...store, secret: "short" }))).toMatch(/check constraint/);
  await link("k1", store);
  const t = (await pass(owner))!;
  const [id, exp, nonce, sig] = t.split(".");
  const sha = (x: string) => createHash("sha256").update(x).digest("hex");
  expect(sig).toBe(sha(secret + sha(secret + [id, exp, nonce].join("."))));
  expect(Number(exp) - Date.now() / 1000).toBeLessThanOrEqual(61);
  expect(await pass(owner)).not.toBe(t);
  const manager = await createUser(db, "m@s.test", "Manager");
  await db.query("insert into business_members(business_id,user_id,role) values($1,$2,'manager')", [biz, manager]);
  expect(await expectError(() => pass(manager))).toMatch(/forbidden/);
  expect(await expectError(() => pass(owner, other))).toMatch(/forbidden/);
  expect(await expectError(() => mine("select secret from shop_stores"))).toMatch(/permission denied/);
  expect((await mine("select name from shop_stores")).rows).toEqual([{ name: "Ada Bags" }]);
  expect(await asUser(db, manager, async () => (await db.query("select name from shop_stores")).rows.length)).toBe(0);
});

it("hands products back on disconnect or when the key is turned off", async () => {
  await push(null, "k1", true);
  await mine("update products set selling_price=1 where source_id='p1'");
  expect((await db.query("select 1 from shop_stores")).rows.length).toBe(0);
  await push([{ ...bag, version: 1 }], "k2");
  expect((await get()).price).toBe(7500);
  await mine("update api_keys set revoked_at=now() where key_hash='k2'");
  await mine("update products set name='Mine now' where source_id='p1'");
  expect((await get()).name).toBe("Mine now");
  expect(await expectError(() => push([bag], "k2"))).toMatch(/invalid api key/);
});

it("keeps two businesses' order and product numbers apart", async () => {
  await db.query("insert into api_keys(business_id,name,prefix,key_hash,created_by) values($1,'Salon website','bl_3','web',$2),($1,'Till','bl_4','till',$2),($1,'till','bl_5','till2',$2)", [biz, owner]);
  const one = (name: string, extra = {}) => [{ id: "1", name, price: 4000, ...extra }];
  await push(one("Box braids", { type: "service" }), "web");
  await push(one("Hair cream", { stock: 8 }), "till");
  const named = async () => (await db.query("select name, source_name, track_stock, stock_qty::float stock from products where business_id=$1 and source_id='1' order by name", [biz])).rows;
  expect(await named()).toEqual([{ name: "Box braids", source_name: "Salon website", track_stock: false, stock: 0 }, { name: "Hair cream", source_name: "Till", track_stock: true, stock: 8 }]);
  const sale = (key: string) => ingest("sale", "1001", { items: [{ source_id: "1", name: "Item", qty: 1, unit_price: 4000 }] }, key);
  const a = await sale("web"), b = await sale("till");
  expect(a.duplicate ?? b.duplicate).toBeUndefined();
  expect(a.sale_id).not.toBe(b.sale_id);
  // A replacement key with the same name is the same till: nothing is recorded twice.
  expect(await sale("till2")).toMatchObject({ duplicate: true, sale_id: b.sale_id });
  await push(one("Hair cream 250ml", { stock: 5 }), "till2");
  expect((await named())[1]).toMatchObject({ name: "Hair cream 250ml", stock: 5 });
  await ingest("cancel_sale", "1001", {}, "web");
  expect((await db.query("select status from sales where id=$1", [b.sale_id])).rows[0]).not.toMatchObject({ status: "void" });
  // JOVAN's own numbers stay one record whatever the key is called.
  await ingest("expense", "jovan:JV-1:commission", { amount: 100 });
  expect(await ingest("expense", "jovan:JV-1:commission", { amount: 100 }, "web")).toMatchObject({ duplicate: true });
});

it("takes a product without a stock number, and says what is missing", async () => {
  const r = await push([{ id: "n1", name: "Room, one night", price: 30000 }, { id: "n2", name: "No price" }], "web");
  expect(r.results[1].error).toBe("each product needs a price");
  expect((await db.query("select track_stock from products where source_id='n1'")).rows).toEqual([{ track_stock: false }]);
});

it("touches nobody else's products and keeps cost hidden", async () => {
  expect((await db.query("select 1 from products where business_id=$1", [other])).rows.length).toBe(0);
  await mine("select image_url, description, source_id from products limit 1");
  expect(await expectError(() => mine("select cost_price from products limit 1"))).toMatch(/permission denied/);
});
