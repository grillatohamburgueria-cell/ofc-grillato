-- Corrige a baixa automática: o pagamento da equipe vinculado a uma conta
-- que o extrato marcou como paga também passa a pago.
create or replace function public.fn_baixar_contas_pelo_extrato()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with cand as (
    select distinct on (c.id) c.id as conta_id, e.id as extrato_id, e.data
    from contas_a_pagar c
    join extrato_bancario e
      on e.valor < 0 and abs(-e.valor - c.valor) <= 0.05
     and e.data between c.data_vencimento - 5 and c.data_vencimento + 10
     and coalesce(e.grupo, '') not in ('transferencia_interna')
    where c.status in ('aberto', 'atrasado') and c.extrato_id is null
      and coalesce(c.forma_pagamento, '') not ilike '%cart%'
      and not exists (select 1 from contas_a_pagar x where x.extrato_id = e.id)
    order by c.id, abs(e.data - c.data_vencimento), e.id
  ), unicos as (
    select distinct on (extrato_id) * from cand order by extrato_id, conta_id
  ), upd as (
    update contas_a_pagar c set status = 'pago', data_pagamento = u.data, extrato_id = u.extrato_id, pago_automaticamente = true, updated_at = now()
    from unicos u where c.id = u.conta_id
    returning 1
  ) select count(*) into n from upd;
  -- Pagamentos da equipe
  with cand as (
    select distinct on (p.id) p.id as pag_id, e.id as extrato_id, e.data
    from pagamentos_equipe p
    join extrato_bancario e on e.valor < 0 and abs(-e.valor - p.valor) <= 0.05
     and e.data between p.data_prevista - 3 and p.data_prevista + 7
    where p.status = 'aberto' and p.extrato_id is null
      and not exists (select 1 from pagamentos_equipe x where x.extrato_id = e.id)
      and not exists (select 1 from contas_a_pagar x where x.extrato_id = e.id)
    order by p.id, abs(e.data - p.data_prevista), e.id
  ), upd as (
    update pagamentos_equipe p set status = 'pago', data_pagamento = c.data, extrato_id = c.extrato_id
    from cand c where p.id = c.pag_id returning 1
  ) select n + count(*) into n from upd;
  -- Pagamento da equipe ligado a uma conta já paga acompanha a conta.
  with upd as (
    update pagamentos_equipe p set status = 'pago',
      data_pagamento = coalesce(p.data_pagamento, c.data_pagamento),
      extrato_id = coalesce(p.extrato_id, c.extrato_id)
    from contas_a_pagar c
    where p.conta_a_pagar_id = c.id and c.status = 'pago' and p.status = 'aberto'
    returning 1
  ) select n + count(*) into n from upd;
  return n;
end $$;
revoke execute on function public.fn_baixar_contas_pelo_extrato() from public, anon;
grant execute on function public.fn_baixar_contas_pelo_extrato() to authenticated, service_role;

select public.fn_baixar_contas_pelo_extrato();
