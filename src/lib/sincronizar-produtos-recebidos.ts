import "server-only";

import { eq, inArray } from "drizzle-orm";

import { getDb } from "@/db";
import { categories, products, settings } from "@/db/schema";
import {
  categoriasRecebidas,
  produtosRecebidos,
} from "@/data/produtos-recebidos";

const CHAVE_VERSAO = "catalogo_produtos_recebidos_versao";
const VERSAO_ATUAL = "2026-10-13-quarta-leva";

export interface ResultadoSincronizacao {
  adicionados: number;
  atualizados: number;
  jaEstavaAtualizado: boolean;
}

export async function sincronizarProdutosRecebidos(): Promise<ResultadoSincronizacao> {
  const db = getDb();
  const [versaoSalva] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, CHAVE_VERSAO))
    .limit(1);

  if (versaoSalva?.value === VERSAO_ATUAL) {
    return { adicionados: 0, atualizados: 0, jaEstavaAtualizado: true };
  }

  await db
    .insert(categories)
    .values(
      categoriasRecebidas.map(({ name, slug, position }) => ({
        name,
        slug,
        position,
      })),
    )
    .onConflictDoNothing({ target: categories.slug });

  const categoryRows = await db
    .select({ id: categories.id, slug: categories.slug })
    .from(categories)
    .where(inArray(categories.slug, categoriasRecebidas.map((item) => item.slug)));
  const categoryIdBySlug = new Map(
    categoryRows.map((category) => [category.slug, category.id]),
  );

  const inserted = await db
    .insert(products)
    .values(
      produtosRecebidos.map((product) => ({
        name: product.name,
        slug: product.slug,
        description: product.description,
        priceCents: 0,
        stock: 0,
        categoryId: categoryIdBySlug.get(product.categoriaSlug) ?? null,
        imageUrl: product.imageUrl,
        active: false,
      })),
    )
    .onConflictDoNothing({ target: products.slug })
    .returning({ slug: products.slug });

  await db
    .insert(settings)
    .values({ key: CHAVE_VERSAO, value: VERSAO_ATUAL })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: VERSAO_ATUAL, updatedAt: new Date() },
    });


  return {
    adicionados: inserted.length,
    atualizados: 0,
    jaEstavaAtualizado: false,
  };
}
