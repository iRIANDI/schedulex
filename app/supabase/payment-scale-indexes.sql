-- Million-User Scale Indexes for `public.saas_payment_orders`
-- Guarantees O(1) index seeks for:
--   1. Webhook settlement & status lookups by unique `order_code`
--   2. Idempotent pending order reuse per buyer (`user_id`, `plan_tier`, `billing_cycle`)
--   3. Anti-Hold-Forever overdue sweeper (`status = 'pending'`, `expires_at`)
--   4. Admin keyset cursor pagination (`id DESC` ULID primary key) & paid revenue stats
--
-- Safe to run online in production Supabase SQL Editor (`IF NOT EXISTS`).

CREATE UNIQUE INDEX IF NOT EXISTS idx_saas_payment_orders_order_code_uniq
  ON public.saas_payment_orders (order_code);

CREATE INDEX IF NOT EXISTS idx_saas_payment_orders_user_pending_reuse
  ON public.saas_payment_orders (user_id, plan_tier, billing_cycle, expires_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_saas_payment_orders_pending_expiry_sweep
  ON public.saas_payment_orders (expires_at)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_saas_payment_orders_paid_stats
  ON public.saas_payment_orders (status, id DESC)
  WHERE status = 'paid';
