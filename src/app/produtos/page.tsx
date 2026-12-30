import {brand} from "../../../shared/store";
import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { getDb } from "@/db";
import { categories, products } from "@/db/schema";
import { ProductCard } from "@/components/product-card";
import { correspondeBusca } from "@/lib/search";

export const dynamic = "force-dynamic";

export const metadata = { title: "Produtos" };

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; categoria?: string; marca?:string }>;
}) {
  const params = await searchParams;
  const q = (params.q ?? "").slice(0, 80);
  const categorySlug = (params.categoria ?? "").slice(0, 80);

  let categoryList: (typeof categories.$inferSelect)[] = [];
  let productList: (typeof products.$inferSelect)[] = [];
  try {
    const db = getDb();
    categoryList = await db
      .select()
      .from(categories)
      .orderBy(categories.position);

    productList = await db
      .select()
      .from(products)
      .where(eq(products.active, true))
      .orderBy(desc(products.createdAt), products.slug);
  } catch (err) {
    console.error("[produtos] banco indisponível:", err);
  }


  const brands = Array.from(new Set(productList.map(p=>brand(p.name)))).sort();
  categoryList=categoryList.filter(c=>productList.some(p=>p.categoryId===c.id));
  const activeCategory = categoryList.find((c) => c.slug === categorySlug);
  productList = productList.filter(p=>!params.marca || brand(p.name)===params.marca)
    .filter((produto) => !activeCategory || produto.categoryId === activeCategory.id)
    .filter((produto) =>
      correspondeBusca(
        `${produto.name} ${produto.description} ${produto.sku ?? ""}`,
        q,
      ),
    );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-800">
        {activeCategory ? activeCategory.name : "Todos os produtos"}
      </h1>

      <form method="GET" action="/produtos" className="mt-4 flex flex-wrap gap-2">
        {activeCategory && (
          <input type="hidden" name="categoria" value={activeCategory.slug} />
        )}
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder="Buscar produtos..."
          className="min-w-36 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-blue focus:outline-none"
        />
        <select className="rounded-lg border border-slate-300 bg-white p-2 text-sm" name="marca" aria-label="Marca" defaultValue={params.marca||""}><option value="">Todas as marcas</option>{brands.map(b=><option key={b}>{b}</option>)}</select>
        <button
          type="submit"
          className="rounded-lg bg-brand-blue px-4 py-2 text-sm font-semibold text-white hover:bg-brand-blue-dark"
        >
          Buscar
        </button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href="/produtos"
          className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
            !activeCategory
              ? "bg-brand-blue text-white"
              : "border border-slate-300 bg-white text-slate-600 hover:border-brand-blue"
          }`}
        >
          Todos
        </Link>
        {categoryList.map((c) => (
          <Link
            key={c.id}
            href={`/produtos?categoria=${c.slug}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
              activeCategory?.id === c.id
                ? "bg-brand-blue text-white"
                : "border border-slate-300 bg-white text-slate-600 hover:border-brand-blue"
            }`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {productList.length === 0 ? (
        <p className="mt-10 rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">
          Nenhum produto encontrado.
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {productList.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
