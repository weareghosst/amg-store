import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import type { Db } from "../src/db";
import { dispatch } from "../src/lib/push/dispatch";

test("catálogo, ativação, concorrência e reenvio no Postgres local", async (t) => {
  const pg = new PGlite();
  t.after(() => pg.close());
  const dialect = new PgDialect();
  const db = {
    async execute(query: SQL) {
      const { sql, params } = dialect.sqlToQuery(query);
      return (await pg.query(sql, params)).rows;
    },
  } as unknown as Pick<Db, "execute">;
  const migration = readFileSync("sql/notificacoes.sql", "utf8");
  await pg.exec(`
    CREATE TABLE products (id uuid primary key default gen_random_uuid(),
      slug text unique, name text default 'Produto', stock integer, active boolean);
    INSERT INTO products(slug, stock, active) VALUES ('antigo', 1, true);
  `);
  await pg.exec(migration);
  const seen: string[] = [];
  const drain = () => dispatch(db, async ({ slug }) => { seen.push(slug); });
  await pg.exec(`
    UPDATE products SET stock = 4;
    INSERT INTO products(slug,stock,active) VALUES
      ('novo', 3, true), ('rascunho', 2, false), ('zerado', 0, true),
      ('removido',1,true), ('pausado',1,true);
    DELETE FROM products WHERE slug = 'removido';
    UPDATE products SET active=false WHERE slug = 'pausado';
  `);
  await pg.exec(`
    BEGIN;
      INSERT INTO products(slug,stock,active) VALUES ('desfeito', 1, true);
    ROLLBACK;
  `);
  await pg.exec(migration);
  await Promise.all([drain(), drain()]);
  assert.deepEqual(seen, ["novo"]);
  await pg.exec(`
    UPDATE products SET name = 'Editado', stock = 0;
    UPDATE products SET stock = 2, active = true;
    INSERT INTO products(slug,stock,active) SELECT 'lote-'||i,1,true FROM generate_series(1,12) i;
  `);
  await Promise.all([drain(), drain()]);
  assert.equal(seen.length, 16);
  assert.equal(new Set(seen).size, 16);
  assert.ok(["pausado", "rascunho", "zerado"].every((slug) => seen.includes(slug)));
  await pg.exec("INSERT INTO products(slug,stock,active) VALUES ('falha',1,true)");
  const failed = await dispatch(db, async () => { throw new Error("falha simulada"); });
  assert.deepEqual(failed, { sent: 0, failed: 1 });
  assert.equal((await drain()).sent, 0);
  await pg.exec("UPDATE product_notifications SET next_attempt_at=now() WHERE next_attempt_at IS NOT NULL");
  assert.equal((await drain()).sent, 1);
  assert.equal(seen.at(-1), "falha");
  assert.equal((await drain()).sent, 0);
});

test("o navegador exibe o aviso e só abre um produto da própria loja", async () => {
  type Event = { waitUntil: (p: Promise<unknown>) => void; data?: unknown; notification?: unknown };
  const listeners: Record<string, (event: Event) => void> = {};
  const opened: string[] = [];
  const notices: { title: string; data: { slug: string } }[] = [];
  const self = {
    location: { origin: "https://loja.example" },
    addEventListener(name: string, cb: (event: Event) => void) { listeners[name] = cb; },
    clients: { matchAll: async () => [], openWindow: async (url: string) => opened.push(url) },
    registration: {
      showNotification: async (title: string, options: { data: { slug: string } }) =>
        notices.push({ title, data: options.data }),
    },
  };
  runInNewContext(readFileSync("public/amg-push.js", "utf8"), { self, URL });
  const tasks: Promise<unknown>[] = [];
  const waitUntil = (p: Promise<unknown>) => tasks.push(p);
  const data = { slug: "coala-260-ml", title: "Novidade na AMG", id: "123" };
  listeners.push({ data: { json: () => ({ data }) }, waitUntil });
  listeners.push({ data: { json: () => ({ data: { slug: "../externo" } }) }, waitUntil });
  await Promise.all(tasks);
  assert.equal(notices.length, 1);
  assert.equal(notices[0].title, data.title);
  for (const item of [notices[0].data, { slug: "//externo.example" }]) {
    listeners.notificationclick({ notification: { data: item, close() {} }, waitUntil });
  }
  await Promise.all(tasks);
  assert.deepEqual(opened, ["https://loja.example/produtos/coala-260-ml"]);
});

test("inscrição só muda no dispositivo depois da confirmação do servidor", async (t) => {
  const { savedRegistration, updateRegistration } = await import("../shared/notifications");
  const store = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  });
  let status = 502;
  const requests: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(path, "/api/mobile/notifications");
    requests.push(JSON.parse(String(init.body)));
    return new Response(null, { status });
  });
  const id = "f-teste-12345678901234";
  await assert.rejects(updateRegistration("", id, true));
  assert.equal(savedRegistration(), null);
  status = 204;
  await updateRegistration("", id, true);
  assert.equal(savedRegistration(), id);
  status = 429;
  await assert.rejects(updateRegistration("", id, false));
  assert.equal(savedRegistration(), id);
  status = 204;
  await updateRegistration("", id, false);
  assert.equal(savedRegistration(), null);
  assert.deepEqual(requests, [true, true, false, false].map(enabled => ({ id, enabled })));
});
