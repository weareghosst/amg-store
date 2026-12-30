import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { z } from "zod";
import { getRequestIp } from "@/lib/auth/session";
import { mobileAuthHeaders, mobileAuthOptionsResponse } from "@/lib/mobile-api";
import { rateLimit } from "@/lib/rate-limit";
import { changeSubscription, pushConfigured } from "@/lib/push/firebase";

export const OPTIONS = mobileAuthOptionsResponse;
const schema = z
  .object({
    id: z
      .string()
      .min(22)
      .max(4096)
      .regex(/^[A-Za-z0-9_:-]+$/),
    enabled: z.boolean(),
  })
  .strict();

function reply(status: number) {
  return new Response(null, { status, headers: mobileAuthHeaders });
}

export async function POST(request: Request) {
  if (!pushConfigured()) return reply(503);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return reply(415);
  if (Number(request.headers.get("content-length")) > 5000) return reply(413);
  const result = schema.safeParse(await request.json().catch(() => null));
  if (!result.success) return reply(400);
  try {
    const { allowed } = await rateLimit({
      key: `push:${await getRequestIp()}`,
      limit: 60,
      windowSeconds: 60,
    });
    if (!allowed) return reply(429);
    await changeSubscription(result.data.id, result.data.enabled);
    const digest = createHash("sha256").update(result.data.id).digest("hex");
    try {
      await getDb().execute(
        result.data.enabled
          ? sql`insert into amg.devices(digest) values(${digest}) on conflict(digest) do update set seen=now()`
          : sql`delete from amg.devices where digest=${digest}`,
      );
    } catch {
      console.error("[push] Contagem indisponível.");
    }
    return reply(204);
  } catch {
    // Não registrar tokens, chaves nem URLs da requisição FCM.
    console.error("[push] Não foi possível atualizar a inscrição.");
    return reply(502);
  }
}
