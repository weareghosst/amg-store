-- Aplicar no Postgres depois de sincronizar o catálogo inicial.
BEGIN;
LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE IF NOT EXISTS public.product_notifications (
  product_id uuid PRIMARY KEY REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz
);
ALTER TABLE public.product_notifications ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS product_notifications_due_idx
  ON public.product_notifications (next_attempt_at);

-- Reserva os produtos disponíveis ANTES da instalação, sem enviar retroativamente.
-- A chave única também impede novos avisos ao republicar ou repor o mesmo item.
INSERT INTO public.product_notifications(product_id, next_attempt_at)
  SELECT id, NULL FROM public.products WHERE active AND stock > 0
  ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.enqueue_product_notification() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO public.product_notifications(product_id) VALUES (NEW.id)
    ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS product_first_available ON public.products;
CREATE TRIGGER product_first_available
  AFTER INSERT OR UPDATE OF active, stock ON public.products
  FOR EACH ROW WHEN (NEW.active AND NEW.stock > 0)
  EXECUTE FUNCTION public.enqueue_product_notification();
COMMIT;
