import { useEffect, useState } from "react";
import { Capacitor, ExceptionCode, type PluginListenerHandle } from "@capacitor/core";
import { PushNotifications as push } from "@capacitor/push-notifications";
import { savedRegistration, updateRegistration } from "../../shared/notifications";
import { API_URL } from "./api";

const available = import.meta.env.AMG_FIREBASE && Capacitor.getPlatform() === "android";
const blocked = "Permita as notificações da AMG nas configurações do Android.";
const failure = "Não foi possível atualizar os avisos. Confira a conexão e tente de novo.";

// Inicializar uma única vez, inclusive quando uma notificação abre o app fechado.
export function listenForProducts() {
  if (!available) return;
  void push.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const slug = notification.data?.slug;
    if (typeof slug === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      window.location.hash = `/produto/${slug}`;
    }
  });
  if (savedRegistration()) void syncToken().catch(() => undefined);
}

async function getToken() {
  const listeners: PluginListenerHandle[] = [];
  let timer: number | undefined;
  try {
    let resolve!: (token: string) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<string>((ok, fail) => { resolve = ok; reject = fail; });
    listeners.push(await push.addListener("registration", ({ value }) => resolve(value)));
    listeners.push(await push.addListener("registrationError", () => reject(new Error(failure))));
    timer = window.setTimeout(() => reject(new Error(failure)), 15000);
    await push.register();
    return await promise;
  } finally {
    window.clearTimeout(timer);
    await Promise.all(listeners.map((listener) => listener.remove()));
  }
}

let pending: Promise<void> | undefined;
function syncToken() {
  if (!pending) {
    pending = (async () => {
      if ((await push.checkPermissions()).receive !== "granted") throw new Error(blocked);
      try {
        await push.createChannel({ id: "novidades", name: "Novos produtos", importance: 4 });
      } catch (error) {
        // No Android 7 (API 24 e 25) os avisos funcionam sem canais.
        if ((error as { code?: string } | null)?.code !== ExceptionCode.Unavailable) throw error;
      }
      const token = await getToken();
      if (token !== savedRegistration()) await updateRegistration(API_URL, token, true);
    })().finally(() => { pending = undefined; });
  }
  return pending;
}

export function ProductAlerts() {
  const [enabled, setEnabled] = useState(() => available && Boolean(savedRegistration()));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (enabled) void push.checkPermissions().then(({ receive }) => {
      if (receive !== "granted") setMessage(blocked);
    }).catch(() => setMessage(failure));
  }, [enabled]);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      await pending?.catch(() => undefined);
      const id = savedRegistration();
      if (id) {
        await updateRegistration(API_URL, id, false);
        setEnabled(false);
        await push.unregister();
      } else {
        if ((await push.requestPermissions()).receive !== "granted") {
          setMessage(blocked);
          return;
        }
        await syncToken();
        setEnabled(true);
      }
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }

  if (!available) return null;
  return (
    <aside className="product-alerts">
      <div>
        <strong>Avisos de novos produtos</strong>
        <p role="status">{message || (enabled ? "Avisos ativados neste aparelho." : "Receba um aviso a cada produto novo disponível.")}</p>
      </div>
      <button type="button" className="login-button" disabled={busy} aria-pressed={enabled} onClick={toggle}>
        {busy ? "Aguarde…" : enabled ? "Desativar avisos" : "Ativar avisos"}
      </button>
    </aside>
  );
}
