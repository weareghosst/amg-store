import "server-only";
import { getDb } from "@/db";
import { sql } from "drizzle-orm";
import type { Shop } from "../../shared/store";
export async function commercialInfo():Promise<Shop["info"]> {
 const [row]=await getDb().execute<{value:Shop["info"]}>(sql`select value from settings where key='commercial'`);
 return row?.value||{};
}
export async function storefront(): Promise<Shop> {
  const db = getDb();
  const [info, banners, alerts, top] = await Promise.all([
    commercialInfo(),
    db.execute<Shop["banners"][number]>(
      sql`select b.id,b.title,b.body,b.coupon,p.slug from amg.promotions b left join products p on b.product_id=p.id where b.visible and b.ends>now() and (b.product_id is null or (p.active and p.stock>0)) order by b.created desc limit 6`,
    ),
    db.execute<Shop["alerts"][number]>(sql`select title,body,slug,sent from (
 select 'Novidade na AMG' as title,p.name as body,p.slug,n.sent_at as sent from product_notifications n join products p on p.id=n.product_id where n.sent_at is not null and p.active
 union all select c.title,c.body,p.slug,c.sent from amg.campaigns c join products p on p.id=c.product_id where c.sent is not null and p.active) a order by sent desc limit 30`),
    db.execute<{ id: string }>(
      sql`select i->>'id' as id from amg.quotes q cross join lateral jsonb_array_elements(q.items) i where q.stage='Concluído' group by 1 order by sum((i->>'quantity')::int) desc limit 8`,
    ),
  ]);
  return {
    info,
    banners: [...banners],
    alerts: [...alerts],
    top: top.map((p) => p.id),
  };
}
