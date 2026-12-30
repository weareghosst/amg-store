export function brazilPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return /^55\d{10,11}$/.test(digits)
    ? digits
    : /^\d{10,11}$/.test(digits)
      ? "55" + digits
      : "";
}
export function displayPhone(value: string) {
  return brazilPhone(value).replace(
    /^55(\d{2})(\d{4,5})(\d{4})$/,
    "($1) $2-$3",
  );
}
export function brand(name: string) {
  return name.trim().split(/\s+/)[0];
}
export const fields = {
  hours: "Horário de atendimento",
  minimum: "Pedido mínimo",
  payments: "Formas de pagamento",
  shipping: "Frete e retirada",
  exchanges: "Trocas e devoluções",
};
export const stages = [
  "Solicitado",
  "Em atendimento",
  "Aguardando aprovação",
  "Confirmado",
  "Em separação",
  "Saiu para entrega",
  "Pronto para retirada",
  "Concluído",
  "Cancelado",
] as const;
export type Detail = {
  person: string;
  segment: string;
  delivery: string;
  address: string;
  notes: string;
  coupon: string;
};
export const emptyDetail: Detail = {
  person: "Pessoa física",
  segment: "Varejo",
  delivery: "Retirada",
  address: "",
  notes: "",
  coupon: "",
};
export function extraText(d: Detail) {
  return [
    d.person + " · " + d.segment,
    d.delivery === "Entrega" ? "Entrega em " + d.address : d.delivery,
    d.notes && "Observações: " + d.notes,
    d.coupon && "Cupom para validar: " + d.coupon,
  ]
    .filter(Boolean)
    .join("\n");
}
export type Shop = {
  info: Partial<Record<keyof typeof fields, string>> & { play?: boolean };
  banners: {
    id: string;
    title: string;
    body: string;
    coupon: string | null;
    slug: string | null;
  }[];
  alerts: { title: string; body: string; slug: string; sent: string }[];
  top: string[];
};
export const playUrl =
  "https://play.google.com/store/apps/details?id=br.com.amgdistribuicao.app";
