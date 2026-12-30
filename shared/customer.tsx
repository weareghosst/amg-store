"use client";
import { useState, useEffect, type FormEvent } from "react";
import { emptyDetail, extraText, type Detail } from "./store";
export type Connection = { origin?: string; token?: string };
type Cart = Record<string, number>;
type Account = {
  revision: number;
  cart: Cart;
  favorites: string[];
  address: string;
  quotes: {
    id: string;
    created: string;
    stage: string;
    items: { name: string; quantity: number }[];
  }[];
};
export async function shopRequest<T>(c: Connection, data: object): Promise<T> {
  const res = await fetch((c.origin || "") + "/api/mobile/loja", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(c.token
        ? { Authorization: "Bearer " + c.token }
        : c.origin
          ? { Authorization: "Guest" }
          : {}),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result)
    throw Error(result?.error || "Não foi possível concluir. Tente novamente.");
  return result;
}
export function metric(origin: string, kind: string, item?: string) {
  if (origin && localStorage.getItem("amg:analytics") !== "yes") return;
  if (!origin && localStorage.getItem("amg-cookie-consent") !== "accepted")
    return;
  void shopRequest({ origin }, { op: "metric", kind, item }).catch(() => {});
}
export function Visit({ origin = "", id }: { origin?: string; id?: string }) {
  useEffect(() => {
    metric(origin, id ? "produto" : "acesso", id);
  }, [origin, id]);
  return null;
}
function reason(e: unknown) {
  return e instanceof Error && e.name === "Error"
    ? e.message
    : "Confira sua conexão e tente novamente.";
}
export function QuoteFields({
  connection,
  cart,
  phone,
  message,
  open,
}: {
  connection: Connection;
  cart: Cart;
  phone: string;
  message: string;
  open: (url: string) => void;
}) {
  const [d, set] = useState<Detail>(emptyDetail);
  const [error, show] = useState("");
  const [busy, lock] = useState(false);
  const [link, save] = useState("");
  const [saved, remember] = useState("");
  const { origin, token } = connection;
  useEffect(() => {
    if (origin && !token) return;
    let alive = true;
    shopRequest<Account>({ origin, token }, { op: "account" })
      .then((a) => {
        if (alive) remember(a.address);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [origin, token]);
  function change(k: keyof Detail, value: string) {
    set({ ...d, [k]: value });
    show("");
    save("");
  }
  async function send() {
    if (!phone || busy) return;
    if (d.delivery === "Entrega" && d.address.trim().length < 6) {
      show("Informe CEP e endereço de entrega.");
      return;
    }
    lock(true);
    show("");
    save("");
    const url = (id: string) =>
      "https://wa.me/" +
      phone +
      "?text=" +
      encodeURIComponent(
        [message, extraText(d), id && "Orçamento #" + id.slice(0, 8)]
          .filter(Boolean)
          .join("\n\n"),
      );
    try {
      const q = await shopRequest<{ id: string }>(connection, {
        op: "quote",
        cart,
        details: d,
      });
      const target = url(q.id);
      save(target);
      show(
        "Orçamento #" +
          q.id.slice(0, 8) +
          " registrado. Confirme o envio no WhatsApp.",
      );
      open(target);
    } catch (e) {
      show(reason(e));
      if (
        !(e instanceof Error) ||
        e.name !== "Error" ||
        e.message.startsWith("Serviço indisponível")
      )
        save(url(""));
    } finally {
      lock(false);
    }
  }
  return (
    <div className="amg-form">
      <details>
        <summary>Personalizar orçamento</summary>
        {(
          [
            ["person", "Cliente", "Pessoa física", "Pessoa jurídica"],
            ["segment", "Compra", "Varejo", "Atacado"],
            ["delivery", "Recebimento", "Retirada", "Entrega"],
          ] as const
        ).map(([k, label, a, b]) => (
          <label key={k}>
            {label}
            <select value={d[k]} onChange={(e) => change(k, e.target.value)}>
              <option>{a}</option>
              <option>{b}</option>
            </select>
          </label>
        ))}
        {d.delivery === "Entrega" && (
          <label>
            CEP e endereço
            <input
              maxLength={240}
              value={d.address}
              onChange={(e) => change("address", e.target.value)}
            />
            {saved && (
              <button type="button" onClick={() => change("address", saved)}>
                Usar endereço salvo
              </button>
            )}
          </label>
        )}
        <label>
          Cupom
          <input
            value={d.coupon}
            maxLength={32}
            onChange={(e) => change("coupon", e.target.value)}
          />
        </label>
        <label>
          Observações
          <textarea
            maxLength={350}
            value={d.notes}
            onChange={(e) => change("notes", e.target.value)}
          />
        </label>
      </details>
      <small>
        {d.person} · {d.segment} · {d.delivery}
      </small>
      <small>
        Ao continuar, a AMG registra a solicitação para atendimento. Valores e
        cupons serão confirmados pela equipe.
      </small>
      <button
        type="button"
        className="amg-send"
        disabled={!phone || busy}
        onClick={send}
      >
        {busy ? "Registrando…" : "Solicitar pelo WhatsApp"}
      </button>
      <span role="status">{error}</span>
      {link && (
        <button type="button" onClick={() => open(link)}>
          Abrir mensagem no WhatsApp
        </button>
      )}
    </div>
  );
}
export function CustomerArea({
  connection,
  profile,
  onUpdate,
}: {
  connection: Connection;
  profile?: { name: string; phone: string | null };
  onUpdate?: (user: unknown) => void;
}) {
  const { origin, token } = connection;
  const [account, set] = useState<Account>();
  const [note, show] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    let alive = true;
    shopRequest<Account>({ origin, token }, { op: "account" })
      .then((a) => {
        if (alive) set(a);
      })
      .catch((e) => show(reason(e)));
    return () => {
      alive = false;
    };
  }, [origin, token]);
  async function update(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!account) return;
    const form = new FormData(e.currentTarget);
    lock(true);
    try {
      const address = String(form.get("address") || "");
      const response = await shopRequest<{ user: unknown }>(connection, {
        op: "profile",
        address,
        name: form.get("name"),
        phone: form.get("phone"),
      });
      set({ ...account, address });
      onUpdate?.(response.user);
      show("Dados salvos.");
    } catch (e) {
      show(reason(e));
    } finally {
      lock(false);
    }
  }
  async function sync(mode: "merge" | "upload" | "download") {
    if (!account) return;
    lock(true);
    try {
      const remote = await shopRequest<Account>(connection, { op: "account" });
      const key = origin ? "amg:cart:v1" : "amg:orcamento:v1";
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      const fav = JSON.parse(
        localStorage.getItem("amg:favorites:v1") || "[]",
      ) as string[];
      const local: Cart = origin
        ? raw
        : Object.fromEntries(Object.keys(raw).map((k) => [k, raw[k].quantity]));
      const cart: Cart = mode === "upload" ? local : { ...remote.cart };
      if (mode === "merge")
        for (const [id, n] of Object.entries(local))
          cart[id] = Math.max(n, cart[id] || 0);
      const favorites =
        mode === "download"
          ? remote.favorites
          : mode === "upload"
            ? fav
            : Array.from(new Set([...remote.favorites, ...fav]));
      const catalog = await fetch(
        (origin || "") + "/api/mobile/catalog?limite=1000",
        { cache: "no-store" },
      );
      if (!catalog.ok) throw Error("Catálogo indisponível.");
      const data = await catalog.json();
      const mapped: Record<string, unknown> = {};
      for (const product of data.products)
        if (cart[product.id])
          mapped[product.id] = { product, quantity: cart[product.id] };
      if (Object.keys(mapped).length !== Object.keys(cart).length)
        throw Error(
          "Há itens indisponíveis na lista. Revise o carrinho antes de sincronizar.",
        );
      if (mode !== "download")
        await shopRequest(connection, {
          op: "sync",
          cart,
          favorites,
          revision: remote.revision,
        });
      localStorage.setItem(key, JSON.stringify(origin ? cart : mapped));
      localStorage.setItem("amg:favorites:v1", JSON.stringify(favorites));
      window.location.reload();
    } catch (e) {
      show(reason(e));
      lock(false);
    }
  }
  return (
    <section className="amg-form amg-panel">
      <h2>Minha área</h2>
      {account && (
        <>
          <details>
            <summary>
              {origin ? "Editar perfil e endereço" : "Endereço de entrega"}
            </summary>
            <form onSubmit={update}>
              <label>
                Nome
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  defaultValue={profile?.name}
                />
              </label>
              <label>
                Telefone
                <input
                  name="phone"
                  type="tel"
                  defaultValue={profile?.phone || ""}
                />
              </label>
              <label>
                CEP e endereço
                <input
                  name="address"
                  maxLength={240}
                  defaultValue={account.address}
                />
              </label>
              <button disabled={busy}>Salvar dados</button>
            </form>
          </details>
          <details>
            <summary>Sincronizar carrinho e favoritos</summary>
            <p>
              Na conta há {Object.keys(account.cart).length} produtos no
              carrinho e {account.favorites.length} favoritos. Juntar mantém a
              maior quantidade de cada produto. Repita no outro aparelho.
            </p>
            <button type="button" disabled={busy} onClick={() => sync("merge")}>
              Juntar listas com a conta
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                confirm(
                  "Substituir as listas da conta pelas deste aparelho?",
                ) && sync("upload")
              }
            >
              Substituir listas da conta
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                confirm("Substituir as listas locais pelas da conta?") &&
                sync("download")
              }
            >
              Restaurar neste aparelho
            </button>
          </details>
          <details>
            <summary>
              Meus orçamentos e pedidos ({account.quotes.length})
            </summary>
            {!account.quotes.length && (
              <p>
                Seus próximos orçamentos aparecerão aqui quando você estiver
                conectado.
              </p>
            )}
            {account.quotes.map((q) => (
              <article key={q.id}>
                <strong>
                  #{q.id.slice(0, 8)} · {q.stage}
                </strong>
                <p>
                  {new Date(q.created).toLocaleDateString("pt-BR")} ·{" "}
                  {q.items.map((i) => i.quantity + "× " + i.name).join(", ")}
                </p>
              </article>
            ))}
          </details>
        </>
      )}
      <span role="status">{note}</span>
    </section>
  );
}
export function Reviews({
  id,
  connection,
}: {
  id: string;
  connection: Connection;
}) {
  const [rows, set] = useState<{ stars: number; body: string }[]>([]);
  const [note, show] = useState("");
  const { origin, token } = connection;
  useEffect(() => {
    let alive = true;
    shopRequest<typeof rows>({ origin, token }, { op: "reviews", id })
      .then((r) => {
        if (alive) set(r);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [origin, token, id]);
  return (
    <section className="amg-form amg-panel">
      <Visit origin={origin} id={id} />
      <h2>Avaliações</h2>
      {rows.length === 0 && (
        <p>Este produto ainda não tem avaliações publicadas.</p>
      )}
      {rows.map((r, i) => (
        <article key={i}>
          <strong aria-label={r.stars + " de 5"}>{"★".repeat(r.stars)}</strong>
          <p>{r.body}</p>
        </article>
      ))}
      <details>
        <summary>Avaliar produto</summary>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            try {
              await shopRequest(connection, {
                op: "review",
                id,
                stars: Number(data.get("stars")),
                body: data.get("body"),
              });
              show("Avaliação recebida para moderação.");
            } catch (err) {
              show(reason(err));
            }
          }}
        >
          <label>
            Nota
            <select name="stars">
              {[5, 4, 3, 2, 1].map((s) => (
                <option key={s} value={s}>
                  {s} de 5
                </option>
              ))}
            </select>
          </label>
          <label>
            Comentário público
            <textarea name="body" minLength={3} maxLength={400} required />
          </label>
          <button>Enviar avaliação</button>
          <span role="status">{note}</span>
        </form>
      </details>
    </section>
  );
}
