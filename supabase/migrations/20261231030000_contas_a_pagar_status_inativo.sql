-- Permite marcar uma conta a pagar como "inativo" (pausada): custos fixos do plano
-- que ainda não entraram em prática não aparecem como vencidos nem entram no caixa.
alter table public.contas_a_pagar drop constraint if exists contas_a_pagar_status_check;
alter table public.contas_a_pagar add constraint contas_a_pagar_status_check
  check (status = any (array['aberto'::text, 'pago'::text, 'atrasado'::text, 'cancelado'::text, 'inativo'::text]));
