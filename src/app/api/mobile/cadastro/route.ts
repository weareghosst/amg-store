import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { hashPassword } from "@/lib/auth/password";
import {
  generateCaptchaText,
  hashCaptchaAnswer,
  normalizeCaptchaInput,
  renderCaptchaSvg,
} from "@/lib/captcha";
import {
  createMobileSession,
  getMobileRequestIp,
  toMobileUser,
} from "@/lib/auth/mobile-session";
import {
  mobileAuthHeaders as headers,
  mobileAuthOptionsResponse,
} from "@/lib/mobile-api";
import { rateLimit } from "@/lib/rate-limit";
import { registerSchema, firstZodError } from "@/lib/validation/schemas";
import { z } from "zod";
export const OPTIONS = mobileAuthOptionsResponse;
function error(error: string, status = 400) {
  return Response.json({ error }, { status, headers });
}
export async function GET(req: Request) {
  if (
    !(
      await rateLimit({
        key: "challenge:" + getMobileRequestIp(req),
        limit: 20,
        windowSeconds: 600,
      })
    ).allowed
  )
    return error("Aguarde para tentar novamente.", 429);
  const text = generateCaptchaText();
  const [challenge] = await getDb().execute<{ id: string }>(
    sql`with expired as (delete from amg.challenges where expires<now()) insert into amg.challenges(answer) values(${hashCaptchaAnswer(text)}) returning id`,
  );
  return Response.json(
    {
      id: challenge.id,
      image:
        "data:image/svg+xml;base64," +
        Buffer.from(renderCaptchaSvg(text)).toString("base64"),
    },
    { headers },
  );
}
export async function POST(req: Request) {
  const ip = getMobileRequestIp(req);
  if (
    !(await rateLimit({ key: "signup:" + ip, limit: 15, windowSeconds: 900 }))
      .allowed
  )
    return error("Aguarde para tentar novamente.", 429);
  const parsed = registerSchema
    .extend({ id: z.uuid(), captcha: z.string().max(20) })
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(firstZodError(parsed.error));
  const { email, name, phone, password, id, captcha } = parsed.data;
  const db = getDb();
  const [ok] = await db.execute(
    sql`with used as (delete from amg.challenges where id=${id} returning answer,expires) select 1 from used where expires>now() and answer=${hashCaptchaAnswer(normalizeCaptchaInput(captcha))}`,
  );
  if (!ok) return error("Código incorreto ou vencido. Tente novamente.");
  for (const rule of [
    { key: "register:ip:" + ip, limit: 3, windowSeconds: 900 },
    { key: "register:email:" + email, limit: 3, windowSeconds: 3600 },
    { key: "register:global", limit: 20, windowSeconds: 3600 },
  ]) {
    if (!(await rateLimit(rule)).allowed)
      return error("Limite de cadastros atingido. Tente mais tarde.", 429);
  }
  const [user] = await db
    .insert(users)
    .values({
      email,
      name,
      phone: phone || null,
      passwordHash: await hashPassword(password),
    })
    .onConflictDoNothing()
    .returning();
  if (!user)
    return error(
      "Não foi possível criar a conta. Se já tem cadastro, tente entrar ou recuperar a senha.",
    );
  return Response.json(
    {
      token: await createMobileSession(user.id, req),
      user: toMobileUser(user),
    },
    { headers },
  );
}
