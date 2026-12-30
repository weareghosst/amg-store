import { z } from "zod";
import { sql, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth/session";
import {
  getMobileUser,
  getMobileRequestIp,
  toMobileUser,
} from "@/lib/auth/mobile-session";
import {
  mobileAuthHeaders as headers,
  mobileAuthOptionsResponse,
} from "@/lib/mobile-api";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema, emailSchema } from "@/lib/validation/schemas";
import { stages } from "../../../../../shared/store";
export const OPTIONS = mobileAuthOptionsResponse;
const cart = z
  .record(z.uuid(), z.number().int().min(1).max(99))
  .refine((c) => Object.keys(c).length <= 200);
const schema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("newsletter"), email: emailSchema }),
  z.object({
    op: z.literal("metric"),
    kind: z.enum(["acesso", "produto", "carrinho"]),
    item: z.uuid().optional(),
  }),
  z.object({ op: z.literal("reviews"), id: z.uuid() }),
  z.object({
    op: z.literal("review"),
    id: z.uuid(),
    stars: z.number().int().min(1).max(5),
    body: z.string().trim().min(3).max(400),
  }),
  z.object({ op: z.literal("account") }),
  z.object({
    op: z.literal("profile"),
    name: registerSchema.shape.name,
    phone: registerSchema.shape.phone,
    address: z.string().trim().max(240),
  }),
  z.object({
    op: z.literal("sync"),
    cart,
    favorites: z.array(z.uuid()).max(1000),
    revision: z.number().int().nonnegative(),
  }),
  z.object({
    op: z.literal("quote"),
    cart,
    details: z.object({
      person: z.enum(["Pessoa física", "Pessoa jurídica"]),
      segment: z.enum(["Atacado", "Varejo"]),
      delivery: z.enum(["Entrega", "Retirada"]),
      address: z.string().trim().max(240),
      coupon: z.string().trim().max(32),
      notes: z.string().trim().max(350),
    }),
  }),
]);
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers });
const fail = (error: string, status = 400) => reply({ error }, status);
export async function POST(req: Request) {
  const mobile = req.headers.has("authorization");
  if (
    !mobile &&
    req.headers.get("origin") &&
    !["https://"+req.headers.get("host"),"http://"+req.headers.get("host")].includes(req.headers.get("origin")!)
  )
    return fail("Origem inválida.", 403);
  if (
    req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    Number(req.headers.get("content-length")) > 80000
  )
    return fail("Requisição inválida.");
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Confira os campos e tente novamente.");
  const d = parsed.data;
  const ip = getMobileRequestIp(req);
  const limit =
    { newsletter: 5, quote: 20, review: 10 }[
      d.op as "newsletter" | "quote" | "review"
    ] ?? 240;
  try {
    if (
      !(
        await rateLimit({
          key: "loja:" + d.op + ":" + ip,
          limit,
          windowSeconds: 600,
        })
      ).allowed
    )
      return fail("Aguarde alguns minutos antes de tentar novamente.", 429);
    const db = getDb();
    if (d.op === "newsletter") {
      await db.execute(
        sql`insert into amg.newsletter(email) values(${d.email}) on conflict do nothing`,
      );
      return reply({ ok: true });
    }
    if (d.op === "metric") {
      if (d.kind !== "acesso" && !d.item) return fail("Produto inválido.");
      await db.execute(
        sql`insert into amg.metrics(kind,item) values(${d.kind},${d.item || "loja"}) on conflict(day,kind,item) do update set total=amg.metrics.total+1`,
      );
      return reply({ ok: true });
    }
    if (d.op === "reviews")
      return reply(
        await db.execute(
          sql`select stars,body from amg.reviews where product_id=${d.id} and approved order by created desc limit 20`,
        ),
      );
    const user = mobile ? await getMobileUser(req) : await getCurrentUser();
    const uid = user && z.uuid().safeParse(user.id).success ? user.id : null;
    if (d.op === "quote") {
      if (mobile && !user && req.headers.get("authorization") !== "Guest")
        return fail("Entre novamente para salvar o orçamento.", 401);
      const ids = Object.keys(d.cart);
      if (!ids.length) return fail("O carrinho está vazio.");
      if (d.details.delivery === "Entrega" && d.details.address.length < 6)
        return fail("Informe o CEP e o endereço de entrega.");
      if (d.details.delivery === "Retirada") d.details.address = "";
      if (d.details.coupon) {
        const [coupon] = await db.execute(
          sql`select id from amg.promotions where visible and ends>now() and upper(coupon)=upper(${d.details.coupon}) and (product_id is null or product_id in (${sql.join(
            ids.map((id) => sql`${id}::uuid`),
            sql`,`,
          )})) limit 1`,
        );
        if (!coupon) return fail("Cupom vencido ou não aplicável aos itens.");
      }
      const rows = await db.execute<{
        id: string;
        name: string;
        sku: string | null;
      }>(
        sql`select id,name,sku from products where active and stock>0 and id in (${sql.join(
          ids.map((id) => sql`${id}::uuid`),
          sql`,`,
        )})`,
      );
      if (rows.length !== ids.length)
        return fail(
          "Há itens indisponíveis. Atualize o carrinho antes de continuar.",
        );
      const items = rows.map((p) => ({ ...p, quantity: d.cart[p.id] }));
      const [q] = await db.execute(
        sql`insert into amg.quotes(user_id,items,details,stage) values(${uid},${JSON.stringify(items)}::jsonb,${JSON.stringify(d.details)}::jsonb,${stages[0]}) returning id`,
      );
      return reply(q);
    }
    if (!uid || !user) return fail("Entre na sua conta para continuar.", 401);
    if (d.op === "review") {
      await db.execute(
        sql`insert into amg.reviews(user_id,product_id,stars,body) select ${uid}, id,${d.stars},${d.body} from products where id=${d.id} and active on conflict(user_id,product_id) do update set stars=excluded.stars,body=excluded.body,approved=false,created=now()`,
      );
      return reply({ ok: true });
    }
    if (d.op === "profile") {
      const updated = await db.transaction(async (tx) => {
        const [u] = await tx
          .update(users)
          .set({ name: d.name, phone: d.phone || null, updatedAt: new Date() })
          .where(eq(users.id, uid))
          .returning();
        await tx.execute(
          sql`insert into amg.profiles(user_id,address) values(${uid},${d.address}) on conflict(user_id) do update set address=excluded.address`,
        );
        return u;
      });
      return reply({ user: toMobileUser(updated) });
    }
    await db.execute(
      sql`insert into amg.profiles(user_id) values(${uid}) on conflict do nothing`,
    );
    if (d.op === "sync") {
      const [updated] = await db.execute(
        sql`update amg.profiles set cart=${JSON.stringify(d.cart)}::jsonb,favorites=${JSON.stringify(d.favorites)}::jsonb,revision=revision+1 where user_id=${uid} and revision=${d.revision} returning revision`,
      );
      return updated
        ? reply(updated)
        : fail(
            "A lista mudou em outro dispositivo. Atualize e tente novamente.",
            409,
          );
    }
    const [profile] = await db.execute(
      sql`select address,cart,favorites,revision from amg.profiles where user_id=${uid}`,
    );
    const quotes = await db.execute(
      sql`select id,stage,created,items from amg.quotes where user_id=${uid} order by created desc limit 40`,
    );
    return reply({ ...profile, quotes });
  } catch {
    return fail("Serviço indisponível. Tente novamente em instantes.", 503);
  }
}
