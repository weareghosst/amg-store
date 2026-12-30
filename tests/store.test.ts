import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  brazilPhone,
  displayPhone,
  emptyDetail,
  extraText,
} from "../shared/store";
test("o DDI é acrescentado uma vez e o DDD 55 é preservado", () => {
  for (const raw of ["+55 11 96363-4729", "(11) 96363-4729", "5511963634729"]) {
    assert.equal(brazilPhone(raw), "5511963634729");
    assert.equal(displayPhone(raw), "(11) 96363-4729");
  }
  assert.equal(brazilPhone("55987654321"), "5555987654321");
  assert.equal(brazilPhone(""), "");
});
test("retirada não inclui endereço e a entrega mantém os dados do orçamento", () => {
  const d = {
    ...emptyDetail,
    address: "Rua de teste 24",
    notes: "Uma caixa",
    coupon: "AMG",
  };
  assert.doesNotMatch(extraText(d), /Rua de teste/);
  assert.match(
    extraText({ ...d, delivery: "Entrega" }),
    /Rua de teste 24[\s\S]*Uma caixa[\s\S]*AMG/,
  );
});
test("migração preserva os produtos e protege os dados comerciais", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "create table users(id uuid primary key); create table products(id uuid primary key default gen_random_uuid(),stock int); insert into products(stock) values(3)",
  );
  await db.exec(readFileSync("sql/loja.sql", "utf8"));
  assert.equal((await db.query<{stock:number}>("select stock from products")).rows[0].stock, 3);
  const tables = await db.query<{relrowsecurity:boolean}>(
    "select relrowsecurity from pg_class where relnamespace='amg'::regnamespace and relkind='r'",
  );
  assert.equal(tables.rows.length, 9);
  assert.ok(tables.rows.every((row) => row.relrowsecurity));
  await db.exec(
    "insert into amg.newsletter(email) values ('teste@example.test'); create role visitante; set role visitante",
  );
  await assert.rejects(
    db.query("select * from amg.newsletter"),
    /permission denied/,
  );
});
