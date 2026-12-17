import { useEffect, useState } from "react";
import { Capacitor, ExceptionCode, type PluginListenerHandle } from "@capacitor/core";
import { PushNotifications as push } from "@capacitor/push-notifications";
import { savedRegistration, updateRegistration } from "../../shared/notifications";
import { API_URL } from "./api";
import { BellIcon } from "./icons";

const available = import.meta.env.AMG_FIREBASE && Capacitor.getPlatform() === "android";
const introKey = "amg:convite-avisos:v1";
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

export function useProductAlerts() {
  const [enabled, setEnabled] = useState(() => available && Boolean(savedRegistration()));
  const [inviting, setInviting] = useState(() => available && !enabled && !localStorage.getItem(introKey));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (enabled) void push.checkPermissions().then(({ receive }) => {
      if (receive !== "granted") setMessage(blocked);
    }).catch(() => setMessage(failure));
  }, [enabled]);

  function dismiss() {
    localStorage.setItem(introKey, "seen");
    setInviting(false);
  }

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      await pending?.catch(() => undefined);
      const id = savedRegistration();
      if (id) {
        await updateRegistration(API_URL, id, false);
        localStorage.setItem(introKey, "seen");
        setEnabled(false);
        await push.unregister();
      } else {
        const { receive } = await push.requestPermissions();
        localStorage.setItem(introKey, "seen");
        if (receive !== "granted") {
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

  if (!available) return { invitation: null, settings: null };

  const action = (
    <button type="button" className="login-button" disabled={busy} aria-pressed={enabled} onClick={toggle}>
      {busy ? "Aguarde…" : enabled ? "Desativar avisos" : "Ativar avisos"}
    </button>
  );

  if (inviting) {
    const answered = enabled || message === blocked;
    const title = enabled ? "Avisos ativados!" : message === blocked ? "Avisos desativados" : "Agora a AMG tem notificações!";
    return {
      invitation: (
        <aside className="alert-invite" aria-labelledby="invite-title">
          <BellIcon className="invite-bell" />
          <div role="status">
            <h2 id="invite-title">{title}</h2>
            <p>{message || (enabled
              ? "Você vai receber um aviso a cada produto novo. Para desativar, vá até Novidades."
              : "Quer receber um aviso no celular sempre que chegar um produto novo?")}</p>
          </div>
          <div className="invite-actions">
            {!answered && action}
            <button type="button" disabled={busy} className={answered ? "login-button" : "invite-later"} onClick={dismiss}>
              {answered ? "Entendi" : "Agora não"}
            </button>
          </div>
        </aside>
      ),
      settings: null,
    };
  }

  const settings = (
    <aside className="product-alerts">
      <div>
        <strong>Avisos de novos produtos</strong>
        <p role="status">{message || (enabled ? "Avisos ativados neste aparelho." : "Receba um aviso a cada produto novo disponível.")}</p>
      </div>
      {action}
    </aside>
  );
  return { invitation: null, settings };
}
