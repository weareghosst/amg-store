import Link from "next/link";
import QRCode from "qrcode";
import { fields, playUrl, type Shop } from "../../shared/store";
import { commercialInfo, storefront } from "@/lib/shop";
import { ProductCard } from "./product-card";
import type { Product } from "@/db/schema";
export async function Merchandising({ products }: { products: Product[] }) {
  const shop = await storefront().catch(() => null);
  if (!shop) return null;
  const qr = shop.info.play ? await QRCode.toDataURL(playUrl) : undefined;
  const best = shop.top
    .map((id) => products.find((p) => p.id === id && p.stock > 0))
    .filter((p): p is Product => Boolean(p))
    .slice(0, 4);
  const offers = products
    .filter(
      (p) =>
        p.stock > 0 &&
        p.priceCents > 0 &&
        Number(p.comparePriceCents) > p.priceCents,
    )
    .slice(0, 4);
  return (
    <div className="mx-auto max-w-6xl px-4">
      {shop.banners.map((b) => (
        <section
          key={b.id}
          className="my-4 rounded-2xl bg-gradient-to-r from-brand-navy to-brand-blue p-6 text-white"
        >
          <h2 className="text-xl font-black">{b.title}</h2>
          <p className="mt-2">{b.body}</p>
          {b.coupon && <p className="mt-2 font-bold">Cupom {b.coupon}</p>}
          {b.slug && (
            <Link
              className="mt-4 inline-block rounded-lg bg-white px-4 py-2 font-bold text-brand-navy"
              href={"/produtos/" + b.slug}
            >
              Ver produto →
            </Link>
          )}
        </section>
      ))}
      {shop.info.play && (
        <a
          href={playUrl}
          className="amg-panel flex items-center justify-between gap-4"
        >
          <span>
            <strong className="block text-lg">AMG no Android</strong>Baixe na
            Google Play e receba avisos de novos produtos.
          </span>
          {/* O QR é gerado no servidor, sem consulta externa. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qr}
            alt="QR Code da AMG na Google Play"
            width={112}
            height={112}
          />
        </a>
      )}
      {(
        [
          ["Ofertas da semana", offers],
          ["Mais vendidos", best],
        ] as const
      ).map(
        ([name, items]) =>
          items.length > 0 && (
            <section key={name} className="my-6">
              <h2 className="mb-4 text-xl font-bold">{name}</h2>
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {items.map((p) => (
                  <ProductCard product={p} key={p.id} />
                ))}
              </div>
            </section>
          ),
      )}
      {shop.alerts.length > 0 && (
        <details className="amg-panel">
          <summary className="cursor-pointer font-bold">Últimos avisos</summary>
          {shop.alerts.map((a) => (
            <Link
              className="block border-b py-3"
              key={a.sent + a.slug}
              href={"/produtos/" + a.slug}
            >
              {new Date(a.sent).toLocaleDateString("pt-BR")} · {a.title} —{" "}
              {a.body}
            </Link>
          ))}
        </details>
      )}
    </div>
  );
}
export async function Help() {
  const info: Shop["info"] | null = await commercialInfo().catch(() => null);
  return (
    <section className="amg-form amg-panel">
      <h2>Perguntas frequentes</h2>
      <details>
        <summary>Como confirmo a compra?</summary>
        <p>
          Envie o orçamento no WhatsApp. A equipe confirma estoque, valores e
          entrega antes de fechar o pedido.
        </p>
      </details>
      {Object.entries(fields).map(([k, label]) => (
        <details key={k}>
          <summary>{label}</summary>
          <p>
            {info?.[k as keyof typeof fields] ||
              "Consulte a equipe da AMG pelo WhatsApp antes de confirmar o pedido."}
          </p>
        </details>
      ))}
    </section>
  );
}
