import { getDb } from "@/db";
import { sql } from "drizzle-orm";
import { sendMessage } from "./firebase";
export async function runCampaigns() {
  const db = getDb();
  const rows = await db.execute<{
    id: string;
    slug: string;
    title: string;
    body: string;
  }>(sql`
 with due as (select c.id,p.slug from amg.campaigns c join products p on p.id=c.product_id
 where c.sent is null and c.attempts<6 and c.next_attempt<=now() and c.due>now()-interval '24 hours'
 and p.active and p.stock>0 order by c.due limit 5 for update of c skip locked)
 update amg.campaigns c set attempts=attempts+1,next_attempt=now()+interval '5 minutes'
 from due where c.id=due.id returning c.id, c.title,c.body,due.slug`);
  let failed = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await sendMessage(row);
        await db.execute(
          sql`update amg.campaigns set sent=now(),next_attempt=null where id=${row.id}`,
        );
      } catch {
        failed++;
      }
    }),
  );
  return { failed, sent: rows.length - failed };
}
