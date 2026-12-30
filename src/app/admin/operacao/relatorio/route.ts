import { sql } from "drizzle-orm";
import Papa from "papaparse";
import { getDb } from "@/db";
import { requireAdmin } from "@/lib/auth/guards";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  await requireAdmin();
  const type = new URL(req.url).searchParams.get("tipo");
  const query =
    type === "estoque"
      ? sql`select name as nome,sku as codigo,stock as estoque,price_cents as preco_centavos,active as ativo from products order by stock`
      : type === "orcamentos"
        ? sql`select id,created as data,stage as etapa,items::text as itens from amg.quotes order by created desc`
        : type === "newsletter"
          ? sql`select email,joined as inscricao from amg.newsletter order by joined desc`
          : type === "interesse"
            ? sql`select day as dia,kind as evento,p.name as produto,total from amg.metrics m left join products p on p.id::text=m.item order by day desc`
            : null;
  if (!query) return new Response(null, { status: 400 });
  const rows = await getDb().execute(query);
  return new Response(
    "\uFEFF" +
      Papa.unparse([...rows], { delimiter: ";", escapeFormulae: true }),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=amg-" + type + ".csv",
        "Cache-Control": "private, no-store",
      },
    },
  );
}
