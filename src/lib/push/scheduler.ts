import { createRemoteJWKSet, jwtVerify } from "jose";
import { timingSafeEqual } from "node:crypto";

const issuer = "https://token.actions.githubusercontent.com";
const keySet = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const repo = "weareghosst/amg-store";
export async function allowedJob(request: Request) {
  const auth = request.headers.get("authorization") || "";
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const expected = Buffer.from("Bearer " + secret),
      received = Buffer.from(auth);
    if (
      received.length === expected.length &&
      timingSafeEqual(received, expected)
    )
      return true;
  }
  if (!auth.startsWith("Bearer eyJ")) return false;
  try {
    const { payload } = await jwtVerify(auth.slice(7), keySet, {
      issuer,
      audience:
        "https://www.amgcentrodedistribuicao.com.br/api/cron/notifications",
      algorithms: ["RS256"],
      maxTokenAge: "5m",
      requiredClaims: ["exp", "iat"],
    });
    return (
      payload.repository === repo &&
      payload.ref === "refs/heads/main" &&
      payload.workflow_ref ===
        repo + "/.github/workflows/notificacoes.yml@refs/heads/main" &&
      ["schedule", "workflow_dispatch"].includes(String(payload.event_name))
    );
  } catch {
    return false;
  }
}
