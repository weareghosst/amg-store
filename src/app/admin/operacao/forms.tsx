"use client";
import { useActionState, useState, type ReactNode } from "react";
import { operate } from "./actions";
import { savedRegistration } from "../../../../shared/notifications";
export function Action({
  op,
  children,
  label,
}: {
  op: string;
  children: ReactNode;
  label: string;
}) {
  const [result, submit, busy] = useActionState(operate, "");
  return (
    <form action={submit}>
      <input type="hidden" name="op" value={op} />
      {children}
      <button disabled={busy}>{busy ? "Salvando…" : label}</button>
      <p role="status">{result}</p>
    </form>
  );
}
export function Campaign({
  products,
}: {
  products: { id: string; name: string }[];
}) {
  const [type, set] = useState("Novidade");
  const [result, submit, busy] = useActionState(
    async (state: string, f: FormData) => {
      if (f.get("op") === "test") f.set("token", savedRegistration() || "");
      return operate(state, f);
    },
    "",
  );
  return (
    <form action={submit}>
      <label>
        Modelo
        <select value={type} onChange={(e) => set(e.target.value)}>
          {["Novidade", "Promoção", "Reposição", "Personalizado"].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Produto que abre ao tocar
        <select required name="product">
          <option value="">Escolha um produto em estoque</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div key={type}>
        <label>
          Título
          <input
            required
            minLength={3}
            maxLength={70}
            name="title"
            defaultValue={
              type === "Personalizado"
                ? ""
                : type === "Reposição"
                  ? "Voltou ao estoque!"
                  : type + " na AMG"
            }
          />
        </label>
        <label>
          Mensagem
          <textarea
            required
            name="body"
            minLength={4}
            maxLength={210}
            defaultValue={
              type === "Reposição"
                ? "Seu produto voltou à loja. Toque para conferir."
                : ""
            }
          />
        </label>
      </div>
      <button type="submit" name="op" value="test" disabled={busy}>
        Testar só neste navegador
      </button>
      <p>
        Primeiro ative os avisos na página inicial. O teste não é salvo na
        central.
      </p>
      <label>
        Agendar em horário de Brasília, opcional
        <input type="datetime-local" name="due" />
      </label>
      <small>
        Deixe em branco para envio imediato. Os agendamentos dependem da
        execução periódica do GitHub.
      </small>
      <label>
        Digite ENVIAR para confirmar o disparo a todos os inscritos
        <input name="confirm" autoComplete="off" />
      </label>
      <button type="submit" name="op" value="campaign" disabled={busy}>
        Confirmar campanha
      </button>
      <p role="status">{result}</p>
    </form>
  );
}
