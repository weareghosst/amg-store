import { sql } from "drizzle-orm";
import type { Db } from "@/db";
import type { Arrival } from "./firebase";

export async function dispatch(
  db: Pick<Db, "execute">,
  sendArrival: (item: Arrival) => Promise<void>,
) {
  let sent = 0;
  let failed = 0;
  const deadline = Date.now() + 35000;
  do {
    // A reserva expira se a função for interrompida. Nenhuma conexão fica
    // bloqueada enquanto o Firebase responde. Revalidamos o estoque a cada lote.
    const batch = await db.execute<Arrival & { attempts: number }>(sql`
      WITH due AS (
        SELECT p.id, p.name, p.slug FROM product_notifications n
        JOIN products p ON p.id = n.product_id
        WHERE n.next_attempt_at <= now() AND n.attempts < 6
          AND n.created_at >= now() - interval '24 hours'
          AND p.active AND p.stock > 0
        ORDER BY n.next_attempt_at, n.product_id
        LIMIT 5 FOR UPDATE OF n SKIP LOCKED
      )
      UPDATE product_notifications n
      SET attempts = n.attempts + 1,
          next_attempt_at = now() + interval '2 minutes' * (1 << n.attempts)
      FROM due WHERE n.product_id = due.id
      RETURNING due.id, due.name, due.slug, n.attempts
    `);
    if (!batch.length) break;
    await Promise.all(batch.map(async (item) => {
      try {
        await sendArrival(item);
        await db.execute(sql`
          UPDATE product_notifications SET sent_at = now(), next_attempt_at = NULL
          WHERE product_id = ${item.id} AND attempts = ${item.attempts}
        `);
        sent++;
      } catch {
        failed++;
        console.error("[push] Falha ao processar produto", item.id, item.attempts);
      }
    }));
  } while (Date.now() < deadline);
  return { sent, failed };
}
