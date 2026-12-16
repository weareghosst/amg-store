"use client";

import { useEffect, useState } from "react";
import { savedRegistration, updateRegistration } from "../../shared/notifications";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
};
const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;

async function messagingClient() {
  const [app, sdk] = await Promise.all([import("@firebase/app"), import("@firebase/messaging")]);
  if (!(await sdk.isSupported())) throw new Error("Navegador incompatível");
  const client = sdk.getMessaging(app.initializeApp(config, "amg-push"));
  return { sdk, client };
}

let pending: Promise<void> | undefined;
function subscribe() {
  pending ??= registerBrowser().finally(() => { pending = undefined; });
  return pending;
}

async function registerBrowser() {
  const { sdk, client } = await messagingClient();
  await navigator.serviceWorker.register("/amg-push.js");
  const serviceWorkerRegistration = await navigator.serviceWorker.ready;
  let registration = "";
  const stop = sdk.onRegistered(client, (id) => { registration = id; });
  try {
    await sdk.register(client, { vapidKey, serviceWorkerRegistration });
    if (registration !== savedRegistration()) await updateRegistration("", registration, true);
  } finally {
    stop();
  }
}

async function unsubscribe(id: string) {
  await updateRegistration("", id, false);
  // O tópico já foi removido no servidor, mesmo se o navegador revogou a permissão.
  try {
    const { sdk, client } = await messagingClient();
    await sdk.unregister(client);
  } catch { /* já desativado para este tópico */ }
}

const failure = "Não foi possível atualizar os avisos. Confira a conexão e tente de novo.";
const blocked = "Para receber avisos, permita as notificações nas configurações do navegador.";

export function ProductAlerts() {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!window.isSecureContext || !("Notification" in window) || !("PushManager" in window)
      || !("serviceWorker" in navigator) || !vapidKey || !Object.values(config).every(Boolean)) return;
    let mounted = true;
    async function restore() {
      const id = savedRegistration();
      if (id && Notification.permission === "granted") await subscribe();
      if (mounted) setEnabled(Boolean(id));
    }
    void restore().catch(() => {
      if (mounted) {
        try {
          setEnabled(Boolean(savedRegistration()));
          setMessage(failure);
        } catch {
          // Sem acesso ao armazenamento, o navegador não pode manter a opção.
          setEnabled(null);
        }
      }
    });
    return () => { mounted = false; };
  }, []);

  async function toggle() {
    setBusy(true);
    setMessage("");
    try {
      const id = savedRegistration();
      if (id) {
        await unsubscribe(id);
        setEnabled(false);
      } else if ((await Notification.requestPermission()) === "granted") {
        await subscribe();
        setEnabled(true);
      } else {
        setMessage(blocked);
      }
    } catch {
      setMessage(failure);
    } finally {
      setBusy(false);
    }
  }

  if (enabled === null) return null;
  return (
    <aside className="mb-5 flex flex-wrap items-center gap-4 rounded-2xl border border-blue-100 bg-blue-50 px-5 py-4">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-6 w-6 text-brand-blue">
        <path d="M5 11a7 7 0 1 1 14 0c0 3 1 4 2 6H3c1-2 2-3 2-6ZM9 20q3 4 6 0" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="min-w-44 flex-1 text-sm">
        <p className="font-bold text-brand-navy">Avisos de novos produtos</p>
        <p className="text-slate-700">{enabled ? "Avisos ativados neste navegador." : "Receba um aviso a cada produto novo disponível."}</p>
        <p role="status" className="text-brand-blue-dark">{message || (enabled && Notification.permission !== "granted" ? blocked : "")}</p>
      </div>
      <button type="button" disabled={busy} onClick={toggle} aria-pressed={enabled}
        className="rounded-lg bg-brand-blue px-4 py-3 text-sm font-semibold text-white hover:bg-brand-blue-dark disabled:opacity-60">
        {busy ? "Aguarde…" : enabled ? "Desativar avisos" : "Ativar avisos"}
      </button>
    </aside>
  );
}
