import { writeFileSync } from "node:fs";

const raw = process.env.GOOGLE_SERVICES_JSON;
let config;
try {
  config = JSON.parse(raw);
} catch {
  // Erros de JSON.parse podem imprimir parte do segredo no log.
  throw new Error("GOOGLE_SERVICES_JSON deve conter o JSON completo do app Android.");
}

const app = Array.isArray(config?.client) && config.client.find((client) =>
  client?.client_info?.android_client_info?.package_name === "br.com.amgdistribuicao.app"
);
if (
  config?.private_key || config?.type === "service_account" ||
  config?.project_info?.project_id !== "amg-distribuicao" ||
  config.project_info.project_number !== "225762429164" ||
  app?.client_info?.mobilesdk_app_id !== "1:225762429164:android:8221d41490d1b7353bfdc9" ||
  !app.api_key?.[0]?.current_key?.trim()
) {
  throw new Error("Use o google-services.json do app Android da AMG no Firebase.");
}

writeFileSync(new URL("../android/app/google-services.json", import.meta.url), raw, { mode: 0o600 });
