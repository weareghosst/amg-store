export type Category = {
  id: string;
  name: string;
  slug: string;
  position: number;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  description: string;
  sku: string | null;
  priceCents: number;
  comparePriceCents: number | null;
  stock: number;
  categoryId: string | null;
  imageUrl: string | null;
  imageUrls?: string[];
};

export type CatalogResponse = {
  shop?:import("../../shared/store").Shop|null;
  categories: Category[];
  products: Product[];
  whatsappPhone: string;
};

export type AppUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "customer" | "admin";
};

export type AuthSession = {
  token: string;
  user: AppUser;
};
