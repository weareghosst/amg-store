import "server-only";
import { JWT } from "google-auth-library";

const topic = "amg-novos-produtos";
let auth: JWT | undefined;

export function pushConfigured() {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim());
}

// A URL, o tópico e o conteúdo dos avisos são definidos pelo servidor.
async function fcm(path: string, body?: unknown) {
  const credentials = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON || "{}",
  );
  const { project_id, client_email, private_key } = credentials;
  if (!project_id || !client_email || !private_key)
    throw new Error("Configuração Firebase incompleta");
  auth ??= new JWT({
    email: client_email,
    key: private_key,
    scopes: ["https://www.googleapis.com/auth/cloud-platform"],
  });
  const { token } = await auth.getAccessToken();
  if (!token) throw new Error("Sem autenticação no Firebase");
  return fetch(
    `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(project_id)}/${path}`,
    {
      method: body ? "POST" : "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
      redirect: "error",
    },
  );
}

export async function changeSubscription(id: string, enabled: boolean) {
  const base = `registrations/${encodeURIComponent(id)}/topicSubscriptions`;
  const response = enabled
    ? await fcm(`${base}?topicName=${topic}`, {})
    : await fcm(`${base}/${topic}`);
  if (response.ok || response.status === (enabled ? 409 : 404)) return;
  throw new Error(`FCM inscrição HTTP ${response.status}`);
}

export type Arrival = { id: string; name: string; slug: string };

export async function sendArrival({ id, name, slug }: Arrival) {
  const title = "Novidade na AMG";
  const body = `${name} já está disponível. Toque para conferir.`;
  return sendMessage({ id, slug, title, body });
}

export async function sendMessage(
  {
    id,
    slug,
    title,
    body,
  }: { id: string; slug: string; title: string; body: string },
  token?: string,
) {
  const response = await fcm("messages:send", {
    message: {
      ...(token ? { token } : { topic }),
      data: { id, slug, title, body },
      android: {
        ttl: "86400s",
        notification: {
          title,
          body,
          tag: id,
          icon: "ic_notification",
          channel_id: "novidades",
        },
      },
      webpush: { headers: { TTL: "86400" } },
    },
  });
  if (!response.ok) throw new Error(`FCM envio HTTP ${response.status}`);
}
