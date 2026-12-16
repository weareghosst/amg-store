import "server-only";
import { dispatch } from "./dispatch";
import { after } from "next/server";
import { getDb } from "@/db";
import { pushConfigured, sendArrival } from "./firebase";

export async function dispatchArrivals() {
  if (!pushConfigured()) return { sent: 0, failed: 0 };
  return dispatch(getDb(), sendArrival);
}

export function scheduleArrivals() {
  if (!pushConfigured()) return;
  after(async () => {
    try {
      await dispatchArrivals();
    } catch {
      console.error("[push] Verifique a conexão e a instalação de sql/notificacoes.sql.");
    }
  });
}
