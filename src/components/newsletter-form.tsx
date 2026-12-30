"use client";

import {shopRequest} from "../../shared/customer";
import { useState } from "react";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "success" | "error">("idle");

  const [busy,wait]=useState(false);
  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!valid) {
      setStatus("error");
      return;
    }
    wait(true);
    try{await shopRequest({},{op:"newsletter",email});setStatus("success");setEmail("")}
    catch{setStatus("error")}finally{wait(false)}
  }

  return (
    <div>
      <p className="font-bold uppercase tracking-wide text-brand-green">
        Newsletter
      </p>
      <p className="mt-2 text-sm text-white/70">
        Ao assinar, você aceita receber ofertas por e-mail. Peça o cancelamento pelo WhatsApp.
      </p>
      <form
        onSubmit={handleSubmit}
        className="mt-3 flex max-w-sm flex-col gap-2 sm:flex-row"
      >
        <input
          type="email"
          name="newsletterEmail"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            setStatus("idle");
          }}
          placeholder="Seu melhor e-mail"
          className="w-full rounded-lg border border-white/15 bg-white/10 px-3 py-2 text-sm text-white placeholder:text-white/50 focus:border-brand-green focus:outline-none focus:ring-1 focus:ring-brand-green"
        />
        <button
          type="submit" disabled={busy}
          className="shrink-0 rounded-lg bg-brand-green px-4 py-2 text-sm font-semibold text-brand-navy transition hover:brightness-110"
        >
          Assinar
        </button>
      </form>
      {status === "success" && (
        <p className="mt-2 text-sm text-brand-green brightness-150">
          Obrigado! Você foi cadastrado na newsletter.
        </p>
      )}
      {status === "error" && (
        <p className="mt-2 text-sm text-red-300">Confira o e-mail ou tente novamente mais tarde.</p>
      )}
    </div>
  );
}