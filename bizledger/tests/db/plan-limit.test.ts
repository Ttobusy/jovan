import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addMember, asUser, createBusinessAs, createTestDb, createUser, expectError } from "./harness";

let db: PGlite, owner: string, staff: string, biz: string, n = 0;
const OFF = /New records are off/;
const one = async <T,>(sql: string) => (await db.query<T>(sql)).rows[0];
/** Free days ended this many days ago. */
const ended = (days: number) => db.exec(`
  update subscriptions set trial_ends_at=now()-interval '${days} days', current_period_end=now()-interval '${days} days' where business_id='${biz}';
  update businesses set trial_ends_at=now()-interval '${days} days' where id='${biz}'`);
const spend = (who = owner) => asUser(db, who, () => db.exec(`select record_expense('${biz}',500,null,'Fuel')`));
const key = (name: string, hash: string) => db.exec(`insert into api_keys(business_id,name,prefix,key_hash,created_by) values('${biz}','${name}','bl_t','${hash}','${owner}')`);
const link = (hash: string) => db.exec(`select api_store('${hash}','{"id":"s1","name":"Ada Bags","secret":"${"x".repeat(50)}"}')`);
const limit = (who: string) => asUser(db, who, async () => (await one<{ r: { stopped: boolean; stops_at: string | null } }>(`select plan_limit('${biz}') r`)).r);

beforeAll(async () => {
  db = await createTestDb();
  await db.exec(`update plan_rules set enforced_from=now()-interval '1 year'`);
});
beforeEach(async () => {
  n++;
  owner = await createUser(db, `lo${n}@x.test`, "Owner");
  staff = await createUser(db, `ls${n}@x.test`, "Staff");
  biz = await createBusinessAs(db, owner, "Shop");
  await addMember(db, owner, biz, staff, "manager");
});

describe("the 7-day limit", () => {
  it("lets people carry on for 7 days after the free days, then stops", async () => {
    await spend();
    await ended(6);
    await spend();
    expect((await limit(staff)).stopped).toBe(false);
    await ended(8);
    expect(await expectError(() => spend())).toMatch(OFF);
    expect(await expectError(() => spend(staff))).toMatch(OFF);
    expect((await limit(staff)).stopped).toBe(true);
  });

  it("stops every way in, and keeps everything readable", async () => {
    await asUser(db, owner, () => db.exec(`select seed_sample_data('${biz}'); select create_debt('${biz}','receivable','Tunde',500,now())`));
    await key("Till", `till${n}`);
    await ended(30);
    const tries = [
      `select record_sale('${biz}', (select jsonb_build_array(jsonb_build_object('product_id',id,'name',name,'qty',1,'unit_price',100)) from products where business_id='${biz}' limit 1))`,
      `insert into products(business_id,name,selling_price) values('${biz}','Bag',100)`,
      `update products set selling_price=1 where business_id='${biz}'`,
      `insert into customers(business_id,name) values('${biz}','Ada')`,
      `insert into employees(business_id,name,salary) values('${biz}','Ada',100)`,
      `select create_debt('${biz}','receivable','Tunde',500,now())`,
      `select import_records('${biz}','customers','[{"name":"Ada"}]')`,
      `select api_ingest('till${n}','expense','E1','{"amount":100,"description":"Fuel"}')`,
    ];
    for (const sql of tries) expect(await expectError(() => asUser(db, owner, () => db.exec(sql))), sql).toMatch(OFF);
    const seen = await asUser(db, owner, () => one<{ s: number; d: number }>(`select (select count(*)::int from sales where business_id='${biz}') s, (select count(*)::int from debts where business_id='${biz}') d`));
    expect(seen.s).toBeGreaterThan(0);
    expect(seen.d).toBeGreaterThan(0);
    await asUser(db, owner, () => db.exec(`update businesses set name='Still mine' where id='${biz}'`));
  });

  it("opens again the moment a payment is confirmed, and a shop's refused record can be sent again", async () => {
    await key("Till", `till${n}`);
    await ended(30);
    const send = () => asUser(db, owner, () => db.exec(`select api_ingest('till${n}','expense','E1','{"amount":100,"description":"Fuel"}')`));
    expect(await expectError(send)).toMatch(OFF);
    const ref = await asUser(db, owner, async () => (await one<{ r: { reference: string } }>(`select start_plan_payment('${biz}','monthly') r`)).r.reference);
    await db.exec(`select settle_plan_payment('${ref}','success',500000,'NGN')`);
    await spend();
    await send();
    expect((await one<{ c: number }>(`select count(*)::int c from expenses where business_id='${biz}'`)).c).toBe(2);
  });

  it("never stops a connected JOVAN store, and connecting one lifts the stop", async () => {
    await ended(200);
    expect(await expectError(() => spend())).toMatch(OFF);
    await key("JOVAN", `jovan${n}`);
    await link(`jovan${n}`);
    await spend();
    expect(await limit(owner)).toMatchObject({ stops_at: null, stopped: false });
  });

  it("gives 7 days after JOVAN is disconnected, and turning a key off always works", async () => {
    await ended(200);
    await key("JOVAN", `jovan${n}`);
    await link(`jovan${n}`);
    await db.exec(`insert into products(business_id,name,selling_price,source_id,source_name,source_key_id) select '${biz}','Bag',100,'p1','JOVAN',id from api_keys where key_hash='jovan${n}'`);
    const off = () => asUser(db, owner, () => db.exec(`update api_keys set revoked_at=now() where key_hash='jovan${n}'`));
    await off();
    await spend();
    expect((await limit(owner)).stopped).toBe(false);
    await db.exec(`update api_keys set revoked_at=null where key_hash='jovan${n}'; update products set source_key_id=(select id from api_keys where key_hash='jovan${n}') where business_id='${biz}';
      update subscriptions set jovan_until=now()-interval '8 days' where business_id='${biz}'`);
    expect(await expectError(() => spend())).toMatch(OFF);
    await off();
    expect((await one<{ c: number }>(`select count(*)::int c from products where business_id='${biz}' and source_key_id is not null`)).c).toBe(0);
  });

  it("stops nobody in the first week after it is switched on", async () => {
    await ended(300);
    await db.exec(`update plan_rules set enforced_from=now()+interval '7 days'`);
    try { await spend(); } finally { await db.exec(`update plan_rules set enforced_from=now()-interval '1 year'`); }
  });

  it("cannot be moved by the owner, and tells outsiders nothing", async () => {
    await ended(30);
    const out = await createUser(db, `lz${n}@x.test`, "Out");
    expect(await expectError(() => limit(out))).toMatch(/forbidden/);
    for (const sql of [`update plan_rules set enforced_from=now()+interval '9 years'`, `select plan_stops_at('${biz}')`])
      expect(await expectError(() => asUser(db, owner, () => db.exec(sql))), sql).toMatch(/permission denied/);
    await asUser(db, owner, () => db.exec(`update subscriptions set jovan_until=now()+interval '9 years' where business_id='${biz}'`));
    expect(await expectError(() => spend())).toMatch(OFF);
  });

  it("lets nobody register a store by themselves", async () => {
    await ended(200);
    await key("JOVAN", `jovan${n}`);
    const fake = `select api_store('jovan${n}','{"id":"fake","name":"Fake","secret":"${"x".repeat(50)}"}')`;
    expect(await expectError(() => asUser(db, owner, () => db.exec(fake)))).toMatch(/permission denied/);
    await db.exec("set role anon");
    try { expect(await expectError(() => db.exec(fake))).toMatch(/permission denied/); } finally { await db.exec("reset role"); }
    for (const sql of [`select store_gone('${biz}',gen_random_uuid())`, `select store_to_check('${biz}')`, `insert into shop_stores(business_id,key_id,store_id,name,secret) select '${biz}',id,'f','Fake',repeat('x',50) from api_keys where key_hash='jovan${n}'`])
      expect(await expectError(() => asUser(db, owner, () => db.exec(sql))), sql).toMatch(/permission denied/);
    expect(await expectError(() => spend())).toMatch(OFF);
  });

  it("covers one business per store, and lets go of a store that is gone", async () => {
    await key("JOVAN", `jovan${n}`);
    await link(`jovan${n}`);
    const due = async () => (await one<{ r: { store_id: string; key_id: string } | null }>(`select store_to_check('${biz}') r`)).r;
    expect(await due()).toBeNull();
    await db.exec(`update shop_stores set checked_at=now()-interval '2 days' where business_id='${biz}'`);
    const d = await due();
    expect(d?.store_id).toBe("s1");
    expect(await due()).toBeNull();
    await db.exec(`insert into products(business_id,name,selling_price,source_id,source_name,source_key_id) values('${biz}','Tied',100,'p1','JOVAN','${d!.key_id}'); select store_gone('${biz}','${d!.key_id}')`);
    expect((await one<{ k: string | null }>(`select source_key_id k from products where business_id='${biz}' and name='Tied'`)).k).toBeNull();
    expect((await limit(owner)).stops_at).not.toBeNull();

    await link(`jovan${n}`);
    const second = await createBusinessAs(db, owner, "Second");
    await db.exec(`insert into api_keys(business_id,name,prefix,key_hash,created_by) values('${second}','JOVAN','bl_t','second${n}','${owner}')`);
    await link(`second${n}`);
    expect((await one<{ b: string }>("select string_agg(business_id::text, ',') b from shop_stores")).b).toBe(second);
  });
});
