import { useState } from "react";
import { Browser } from "@capacitor/browser";
import { Share } from "@capacitor/share";
import { fields, playUrl, type Shop } from "../../shared/store";
import { API_URL } from "./api";
import type { AuthSession } from "./types";
export function saveSession(session: AuthSession) {
  localStorage.setItem("amg:auth:v1", JSON.stringify(session));
  window.location.reload();
}
export function SignUp() {
  const [visible, change] = useState(false);
  const [challenge, set] = useState<{ id: string; image: string }>();
  const [error, show] = useState("");
  const [busy, lock] = useState(false);
  const path = API_URL + "/api/mobile/cadastro";
  async function load() {
    set(undefined);
    try {
      const res = await fetch(path, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        show(data.error);
        return;
      }
      set(data);
    } catch {
      show("Não foi possível carregar a verificação. Confira a conexão.");
    }
  }
  if (!visible)
    return (
      <button
        type="button"
        className="forgot-link"
        onClick={() => {
          change(true);
          void load();
        }}
      >
        Criar conta
      </button>
    );
  return (
    <form
      className="amg-form amg-panel"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!challenge || busy) return;
        lock(true);
        show("");
        const form = e.currentTarget;
        try {
          const res = await fetch(path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...Object.fromEntries(new FormData(form)),
              id: challenge.id,
            }),
          });
          const data = await res.json();
          if (res.ok) {
            saveSession(data);
            return;
          }
          show(data.error);
          (form.elements.namedItem("captcha") as HTMLInputElement).value = "";
          await load();
        } catch {
          show("Confira sua conexão e tente novamente.");
          await load();
        } finally {
          lock(false);
        }
      }}
    >
      <h2>Criar conta na AMG</h2>
      <label>
        Nome ou razão social
        <input
          name="name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={120}
        />
      </label>
      <label>
        E-mail
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Telefone com DDD
        <input name="phone" type="tel" autoComplete="tel-national" />
      </label>
      <label>
        Senha de pelo menos 8 caracteres
        <input
          name="password"
          type="password"
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          required
        />
      </label>
      {challenge && <img src={challenge.image} alt="Código de verificação" />}
      <button type="button" onClick={() => void load()}>
        Trocar código
      </button>
      <label>
        Copie o código
        <input name="captcha" required autoComplete="off" />
      </label>
      <span role="status">{error}</span>
      <button disabled={busy || !challenge}>Concluir cadastro</button>
      <button type="button" onClick={() => change(false)}>
        Cancelar
      </button>
    </form>
  );
}
export function Tools({ shop }: { shop?: Shop | null }) {
  const [dark, set] = useState(
    document.documentElement.dataset.theme === "dark",
  );
  const [stats, allow] = useState(
    localStorage.getItem("amg:analytics") === "yes",
  );
  return (
    <div className="amg-form amg-panel">
      <h2>Preferências</h2>
      <button
        aria-pressed={dark}
        type="button"
        onClick={() => {
          const theme = dark ? "light" : "dark";
          document.documentElement.dataset.theme = theme;
          localStorage.setItem("amg:theme", theme);
          set(!dark);
        }}
      >
        {dark ? "Modo claro" : "Modo escuro"}
      </button>
      <button
        type="button"
        onClick={() =>
          void Share.share({
            title: "AMG Distribuição",
            text: "Conheça os produtos da AMG",
            url: shop?.info.play ? playUrl : API_URL,
            dialogTitle: "Compartilhar AMG",
          }).catch(() => {})
        }
      >
        Compartilhar AMG
      </button>
      <button
        type="button"
        onClick={() => void Browser.open({ url: API_URL + "/privacidade" })}
      >
        Privacidade
      </button>
      <label style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <input
          style={{ width: 20 }}
          type="checkbox"
          checked={stats}
          onChange={(e) => {
            allow(e.target.checked);
            localStorage.setItem(
              "amg:analytics",
              e.target.checked ? "yes" : "no",
            );
          }}
        />
        Permitir estatísticas de navegação
      </label>
      <details>
        <summary>Atendimento e perguntas frequentes</summary>
        <p>
          Monte seu orçamento e envie pelo WhatsApp. A equipe confirma a
          disponibilidade antes de fechar o pedido.
        </p>
        {Object.entries(fields).map(([k, v]) => (
          <article key={k}>
            <strong>{v}</strong>
            <p>
              {shop?.info[k as keyof typeof fields] ||
                "Consulte pelo WhatsApp."}
            </p>
          </article>
        ))}
      </details>
    </div>
  );
}
export function Updates({ shop }: { shop?: Shop | null }) {
  if (!shop) return null;
  return (
    <div className="amg-form amg-updates">
      {shop.banners.map((b) => (
        <article className="amg-panel" key={b.id}>
          <h2>{b.title}</h2>
          <p>{b.body}</p>
          {b.coupon && (
            <p>
              Cupom <strong>{b.coupon}</strong>
            </p>
          )}
          {b.slug && (
            <a className="amg-link" href={"#/produto/" + b.slug}>
              Ver produto
            </a>
          )}
        </article>
      ))}
      <details>
        <summary>Central de avisos</summary>
        {!shop.alerts.length && (
          <p>Os próximos avisos publicados pela AMG aparecerão aqui.</p>
        )}
        {shop.alerts.map((a) => (
          <article key={a.sent + a.slug}>
            <small>{new Date(a.sent).toLocaleDateString("pt-BR")}</small>
            <h2>{a.title}</h2>
            <p>{a.body}</p>
            <a className="amg-link" href={"#/produto/" + a.slug}>
              Ver produto
            </a>
          </article>
        ))}
      </details>
    </div>
  );
}
