"use server";
import { assertAdmin } from "@/lib/auth/guards";
import { getDb } from "@/db";
import { products } from "@/db/schema";
import { sql, eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { fields, stages } from "../../../../shared/store";
import { sendMessage, pushConfigured } from "@/lib/push/firebase";
import { runCampaigns } from "@/lib/push/campaigns";
import Papa from "papaparse";
import { productFormSchema } from "@/lib/validation/schemas";

export async function operate(_state: string, data: FormData) {
  await assertAdmin();
  const db = getDb();
  const get = (key: string) => String(data.get(key) || "").trim();
  const validate = (k: string, max: number, min = 0) =>
    z.string().min(min).max(max).parse(get(k));
  const uuid = (key: string) => z.uuid().parse(get(key));
  const op = get("op");
  let result = "Alterações salvas.";
  try {
    switch (op) {
      case "info": {
        const value = {
          ...Object.fromEntries(
            Object.keys(fields).map((k) => [k, validate(k, 480)]),
          ),
          play: data.has("play"),
        };
        await db.execute(
          sql`insert into settings(key,value) values('commercial',${JSON.stringify(value)}::jsonb) on conflict(key) do update set value=excluded.value,updated_at=now()`,
        );
        break;
      }
      case "stage": {
        await db.execute(
          sql`update amg.quotes set stage=${z.enum(stages).parse(get("stage"))},updated=now() where id=${uuid("id")}`,
        );
        break;
      }
      case "unsubscribe":
        await db.execute(
          sql`delete from amg.newsletter where email=${get("email").toLowerCase()}`,
        );
        result = "Inscrição removida.";
        break;
      case "moderate": {
        const user = uuid("user"),
          product = uuid("product");
        await db.execute(
          get("decision") === "approve"
            ? sql`update amg.reviews set approved=true where product_id=${product} and user_id=${user} and body=${get("body")}`
            : sql`delete from amg.reviews where product_id=${product} and user_id=${user} and body=${get("body")}`,
        );
        break;
      }
      case "hide":
        await db.execute(
          sql`update amg.promotions set visible=false where id=${uuid("id")}`,
        );
        break;
      case "cancel":
        await db.execute(
          sql`update amg.campaigns set next_attempt=null where id=${uuid("id")} and sent is null`,
        );
        result =
          "Novas tentativas canceladas. Um envio já iniciado pode ser concluído.";
        break;
      case "promo": {
        const title = validate("title", 70, 3),
          body = validate("body", 210, 4),
          coupon = validate("coupon", 32).toUpperCase() || null;
        const ends = z.coerce.date().parse(get("ends") + "T23:59:59-03:00");
        if (ends.getTime() <= Date.now())
          return "Escolha a data de hoje ou uma data futura.";
        await db.execute(
          sql`insert into amg.promotions(title,body,coupon,product_id,ends) values(${title},${body},${coupon},${get("product") ? uuid("product") : null},${ends.toISOString()})`,
        );
        break;
      }
      case "test":
      case "campaign": {
        if (!pushConfigured())
          return "Firebase não configurado neste ambiente.";
        const [product] = await db
          .select()
          .from(products)
          .where(eq(products.id, uuid("product")));
        if (!product?.active || product.stock <= 0)
          return "Selecione um produto disponível.";
        const title = validate("title", 70, 3),
          body = validate("body", 210, 4);
        if (op === "test") {
          const token = get("token");
          if (!/^[a-zA-Z0-9_:-]{22,4096}$/.test(token))
            return "Ative os avisos neste navegador na página inicial antes do teste.";
          await sendMessage(
            { id: crypto.randomUUID(), slug: product.slug, title, body },
            token,
          );
          return "Teste aceito pelo Firebase para este navegador.";
        }
        if (get("confirm") !== "ENVIAR")
          return "Confirme o envio aos inscritos.";
        const due = get("due")
          ? z.coerce.date().parse(get("due") + ":00-03:00")
          : new Date();
        if (due.getTime() < Date.now() - 60000)
          return "Horário passado. Use o horário de Brasília.";
        const [row] = await db.execute(
          sql`insert into amg.campaigns(title,body,product_id,due,next_attempt) values(${title},${body},${product.id},${due.toISOString()},${due.toISOString()}) returning id`,
        );
        result =
          "Aviso agendado para o próximo processamento após o horário escolhido.";
        if (due.getTime() <= Date.now()) {
          await runCampaigns();
          const [c] = await db.execute(
            sql`select sent from amg.campaigns where id=${row.id}`,
          );
          result = c?.sent
            ? "Envio aceito pelo Firebase."
            : "Aviso na fila. Confira o histórico de tentativas.";
        }
        break;
      }
      case "import": {
        const file = data.get("csv");
        if (!(file instanceof File) || file.size > 600000)
          return "Selecione um CSV de até 600 KB.";
        const parsed = Papa.parse<Record<string, string>>(await file.text(), {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (h) => h.trim().toLowerCase(),
        });
        if (
          parsed.errors.length ||
          !parsed.data.length ||
          parsed.data.length > 500
        )
          return "Confira o formato CSV. O limite é de 500 linhas.";
        const rows = parsed.data.map((r) =>
          productFormSchema.parse({
            name: r.nome,
            slug: r.slug,
            sku: r.codigo || "",
            description: r.descricao || "",
            priceCents: Number(r.preco_centavos || 0),
            comparePriceCents: null,
            stock: Number(r.estoque || 0),
            active: false,
            imageUrl: r.imagem || "",
            categoryId: null,
          }),
        );
        if (
          rows.some(
            (r) => r.slug.length > 120 || r.imageUrl?.startsWith("data:"),
          )
        )
          return "Confira os endereços e as fotos.";
        const added = await db
          .insert(products)
          .values(rows)
          .onConflictDoNothing({ target: products.slug })
          .returning({ id: products.id });
        result =
          added.length +
          " rascunhos importados. Revise estoque e categoria antes de ativar. Duplicados foram ignorados.";
        break;
      }
      default:
        return "Operação inválida.";
    }
  } catch (e) {
    return e instanceof z.ZodError
      ? "Dados inválidos. Confira os campos e os limites."
      : "Não foi possível concluir. Confira o painel antes de repetir.";
  }
  revalidatePath("/admin/operacao");
  revalidatePath("/");
  return result;
}
