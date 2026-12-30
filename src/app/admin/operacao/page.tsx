import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { requireAdmin } from "@/lib/auth/guards";
import {
  fields,
  stages,
  extraText,
  type Detail,
  type Shop,
} from "../../../../shared/store";
import { Action, Campaign } from "./forms";
function date(value: string) {
  return new Date(value).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });
}
export default async function Operation() {
  await requireAdmin();
  const db = getDb();
  const [
    items,
    stats,
    metrics,
    quotes,
    campaigns,
    productsLog,
    promos,
    reviews,
    config,
  ] = await Promise.all([
    db.execute<{ id: string; name: string }>(
      sql`select id,name from products where active and stock>0 order by name`,
    ),
    db.execute(
      sql`select (select count(*) from amg.devices) devices,(select count(*) from amg.newsletter) newsletter,(select count(*) from amg.quotes where stage='Solicitado') waiting,coalesce((select sum(total) from amg.metrics where kind='acesso' and day>=current_date-29),0) visits`,
    ),
    db.execute(
      sql`select p.name,sum(m.total) filter(where kind='produto') views,sum(m.total) filter(where kind='carrinho') adds from amg.metrics m join products p on m.item=p.id::text where day>=current_date-29 group by p.id order by sum(m.total) desc limit 20`,
    ),
    db.execute<{
      id: string;
      stage: string;
      created: string;
      name: string;
      details: Detail;
      items: { name: string; quantity: number }[];
    }>(
      sql`select q.*,u.name from amg.quotes q left join users u on u.id=q.user_id order by q.created desc limit 150`,
    ),
    db.execute(
      sql`select c.*,p.name,c.due<now()-interval '24 hours' as expired from amg.campaigns c join products p on p.id=c.product_id order by c.due desc limit 50`,
    ),
    db.execute(
      sql`select n.*,p.name,n.created_at<now()-interval '24 hours' as expired from product_notifications n join products p on p.id=n.product_id where sent_at is not null or next_attempt_at is not null order by n.created_at desc limit 50`,
    ),
    db.execute(
      sql`select * from amg.promotions where visible and ends>now() order by created desc`,
    ),
    db.execute(
      sql`select r.*,p.name from amg.reviews r join products p on p.id=r.product_id order by approved,created desc limit 80`,
    ),
    db.execute<{ value: Shop["info"] }>(
      sql`select value from settings where key='commercial'`,
    ),
  ]);
  const info = config[0]?.value || {};
  return (
    <main className="amg-form">
      <h1 className="text-2xl font-black">Central da loja</h1>
      <div className="my-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Acessos em 30 dias", stats[0].visits],
          ["Solicitações novas", stats[0].waiting],
          ["Dispositivos inscritos", stats[0].devices],
          ["E-mails cadastrados", stats[0].newsletter],
        ].map(([label, n]) => (
          <div
            className="rounded-xl bg-blue-950 p-4 text-white"
            key={String(label)}
          >
            <strong className="block text-2xl">{String(n)}</strong>
            {String(label)}
          </div>
        ))}
      </div>
      <small>
        Contagem de inscrições registradas desde a atualização. Um cliente pode
        ter vários aparelhos. Acessos não representam pessoas únicas.
      </small>
      <details open>
        <summary>Orçamentos e pedidos</summary>
        <p>
          Solicitações são registradas antes de abrir o WhatsApp. Confira a
          mensagem do cliente antes de confirmar o pedido. Alterar a etapa não
          altera o saldo.
        </p>
        {!quotes.length && <p>Nenhum orçamento registrado.</p>}
        {quotes.map((q) => (
          <article key={q.id}>
            <strong>
              #{q.id.slice(0, 8)} · {q.name || "Visitante"} · {date(q.created)}
            </strong>
            <p>{q.items.map((i) => i.quantity + "× " + i.name).join(", ")}</p>
            <p className="whitespace-pre-line">{extraText(q.details)}</p>
            <Action op="stage" label="Atualizar etapa">
              <input type="hidden" name="id" value={q.id} />
              <select name="stage" aria-label="Etapa" defaultValue={q.stage}>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Action>
          </article>
        ))}
      </details>
      <details>
        <summary>Notificações e agendamento</summary>
        <Campaign products={items.map((p) => ({ id: p.id, name: p.name }))} />
        <h2>Campanhas</h2>
        {campaigns.map((c) => (
          <article key={String(c.id)}>
            <strong>
              {String(c.title)} · {String(c.name)}
            </strong>
            <p>{String(c.body)}</p>
            {c.sent
              ? "Aceito pelo Firebase em " + date(String(c.sent))
              : !c.next_attempt
                ? "Cancelado"
                : Number(c.attempts) >= 6 || c.expired
                  ? "Tentativas encerradas"
                  : "Na fila · " +
                    date(String(c.due)) +
                    " · tentativas " +
                    String(c.attempts)}
            {!c.sent && !!c.next_attempt && (
              <Action op="cancel" label="Cancelar próximas tentativas">
                <input type="hidden" name="id" value={String(c.id)} />
              </Action>
            )}
          </article>
        ))}
        <h2>Avisos automáticos</h2>
        {!productsLog.length && <p>Sem avisos recentes.</p>}
        {productsLog.map((n) => (
          <p key={String(n.product_id)}>
            {String(n.name)} ·{" "}
            {n.sent_at
              ? "Aceito em " + date(String(n.sent_at))
              : Number(n.attempts) >= 6 || n.expired
                ? "Tentativas encerradas"
                : "Pendente"}{" "}
            · {String(n.attempts)} tentativa(s)
          </p>
        ))}
      </details>
      <details>
        <summary>Banners, promoções e cupons</summary>
        <Action op="promo" label="Publicar banner">
          <label>
            Título
            <input name="title" required maxLength={70} />
          </label>
          <label>
            Mensagem e condições
            <textarea name="body" required maxLength={210} />
          </label>
          <label>
            Produto opcional
            <select name="product">
              <option value="">Todos</option>
              {items.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cupom opcional, desconto confirmado no atendimento
            <input name="coupon" maxLength={32} />
          </label>
          <label>
            Válido até
            <input name="ends" type="date" required />
          </label>
        </Action>
        {promos.map((p) => (
          <article key={String(p.id)}>
            <strong>
              {String(p.title)} · {String(p.coupon || "Sem cupom")}
            </strong>
            <p>
              {String(p.body)} · {date(String(p.ends))}
            </p>
            <Action op="hide" label="Encerrar">
              <input type="hidden" name="id" value={String(p.id)} />
            </Action>
          </article>
        ))}
      </details>
      <details>
        <summary>Atendimento, frete e aplicativo</summary>
        <Action op="info" label="Salvar configurações">
          {Object.entries(fields).map(([k, label]) => (
            <label key={k}>
              {label}
              <textarea
                name={k}
                maxLength={480}
                defaultValue={info[k as keyof typeof fields] || ""}
                placeholder="Consultar pelo WhatsApp"
              />
            </label>
          ))}
          <label className="flex items-center gap-2">
            <input
              style={{ width: 20 }}
              type="checkbox"
              name="play"
              defaultChecked={info.play}
            />
            Mostrar banner e QR Code após a publicação na Google Play
          </label>
        </Action>
      </details>
      <details>
        <summary>
          Avaliações dos clientes ({reviews.filter((r) => !r.approved).length}{" "}
          pendentes)
        </summary>
        {reviews.map((r) => (
          <article key={String(r.product_id) + String(r.user_id)}>
            <strong>
              {String(r.name)} · {String(r.stars)}/5
            </strong>
            <p>{String(r.body)}</p>
            <Action op="moderate" label="Confirmar">
              <input type="hidden" name="user" value={String(r.user_id)} />
              <input
                type="hidden"
                name="product"
                value={String(r.product_id)}
              />
              <input type="hidden" name="body" value={String(r.body)} />
              <select aria-label="Moderação" name="decision">
                <option value="approve">Publicar</option>
                <option value="remove">Excluir</option>
              </select>
            </Action>
          </article>
        ))}
      </details>
      <details>
        <summary>Relatórios, estoque e importação</summary>
        <h2>Interesse por produto · 30 dias</h2>
        {metrics.map((m, i) => (
          <article key={i}>
            {String(m.name)} · {Number(m.views)} visualizações ·{" "}
            {Number(m.adds)} adições ao carrinho
          </article>
        ))}
        {["estoque", "orcamentos", "interesse", "newsletter"].map((report) => (
          <a
            className="amg-link"
            key={report}
            href={"/admin/operacao/relatorio?tipo=" + report}
          >
            CSV · {report}
          </a>
        ))}
        <Action op="unsubscribe" label="Cancelar inscrição">
          <label>
            E-mail solicitado pelo cliente
            <input required name="email" type="email" />
          </label>
        </Action>
        <h2>Importar planilha CSV</h2>
        <p>
          Até 500 novos itens, como rascunhos. Use ponto e vírgula, preço em
          centavos e endereços de imagem HTTPS.
        </p>
        <a className="amg-link" download href="/modelo-amg.csv">
          Baixar modelo
        </a>
        <Action op="import" label="Importar rascunhos">
          <input type="file" required name="csv" accept=".csv" />
        </Action>
      </details>
    </main>
  );
}
