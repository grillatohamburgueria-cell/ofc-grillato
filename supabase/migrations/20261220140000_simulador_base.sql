-- Ponto de partida do simulador (versão aplicada como simulador_base_itens_plano).
-- iFood: cada antecipação semanal (quarta) casada com os pedidos de segunda a domingo da semana anterior.
-- Direto: pedidos dos 42 dias que terminam 10 dias atrás. Custos: plano de custos fixos (itens) e extrato dos últimos 90 dias.
create or replace function public.fn_simulador_base()
returns jsonb language sql stable security invoker set search_path = public, extensions as $$
with jan as (select current_date - 52 as ini, current_date - 10 as fim),
ped as (
  select p.canal, count(*) n, sum(p.total) pago, sum(p.desconto) desconto, sum(p.subtotal + p.taxa_entrega) bruto,
         sum((select coalesce(sum(i.cmv_total_snapshot), 0) from itens_pedido i where i.pedido_id = p.id)) cmv
  from pedidos p, jan
  where (p.data_pedido at time zone 'America/Sao_Paulo')::date between jan.ini and jan.fim and p.status = 'concluido'
  group by p.canal
),
semanas as (
  select e.data as pago_em, sum(e.valor) as repasse
  from extrato_bancario e
  where e.valor > 0 and e.data >= current_date - 63 and fn_norm_extrato(e.descricao) ~ 'ANTECIPACAO SEMANAL'
  group by e.data
),
ifood_sem as (
  select count(distinct s.pago_em) semanas, (select sum(repasse) from semanas) repasse,
         count(p.id) pedidos, sum(p.total) pago, sum(p.desconto) desconto, sum(p.subtotal + p.taxa_entrega) bruto,
         sum((select coalesce(sum(i.cmv_total_snapshot), 0) from itens_pedido i where i.pedido_id = p.id)) cmv
  from semanas s
  join pedidos p on p.canal = 'ifood' and p.status = 'concluido'
   and (p.data_pedido at time zone 'America/Sao_Paulo')::date between s.pago_em - 9 and s.pago_em - 3
),
mov90 as (
  select e.grupo, -sum(e.valor) total from extrato_bancario e join contas_bancarias c on c.id = e.conta_bancaria_id
  where e.data >= current_date - 90 and e.valor < 0
    and (not c.pessoal or e.grupo in ('insumos','embalagens','entregas','folha','custo_fixo','marketing','divida','imposto','equipamentos'))
  group by e.grupo
)
select jsonb_build_object(
  'janela', jsonb_build_object('ini', (select ini from jan), 'fim', (select fim from jan)),
  'ifood', (select jsonb_build_object('pedidos', n, 'pago', pago, 'desconto', desconto, 'bruto', bruto, 'cmv', cmv) from ped where canal = 'ifood'),
  'anotaai', (select jsonb_build_object('pedidos', n, 'pago', pago, 'desconto', desconto, 'bruto', bruto, 'cmv', cmv) from ped where canal = 'anotaai'),
  'ifood_semanal', (select jsonb_build_object('semanas', semanas, 'repasse', repasse, 'pedidos', pedidos, 'pago', pago, 'desconto', desconto, 'bruto', bruto, 'cmv', cmv) from ifood_sem),
  'custos_fixos_plano', (select coalesce(sum(valor), 0) from plano_custos_fixos where ativo),
  'plano_itens', (select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc), '[]'::jsonb) from plano_custos_fixos where ativo),
  'mov90', (select coalesce(jsonb_object_agg(coalesce(grupo, 'sem_grupo'), total), '{}'::jsonb) from mov90),
  'premissas', (select coalesce(jsonb_object_agg(chave, valor), '{}'::jsonb) from plano_premissas)
);
$$;
revoke execute on function public.fn_simulador_base() from public, anon;
grant execute on function public.fn_simulador_base() to authenticated;
