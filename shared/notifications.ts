// A preferência pertence ao navegador ou à instalação Android, inclusive sem login.
const storageKey = "amg:novidades:v1";

export function savedRegistration() {
  return localStorage.getItem(storageKey);
}

export async function updateRegistration(origin: string, id: string, enabled: boolean) {
  if (!id) throw new Error("Identificador de notificações ausente.");
  const response = await fetch(`${origin}/api/mobile/notifications`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, enabled }),
    signal: AbortSignal.timeout(15000),
  });
  if (response.status !== 204) throw new Error("Inscrição indisponível.");
  if (enabled) localStorage.setItem(storageKey, id);
  else localStorage.removeItem(storageKey);
}
