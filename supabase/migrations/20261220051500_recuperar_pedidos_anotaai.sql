-- Recupera os pedidos do Anota Aí que não foram lançados desde 18/09/2026.
-- Os gatilhos que recalculam bi_vendas_diarias a cada linha ficam desligados durante a carga
-- e o resumo é recalculado uma única vez no final.
begin;
alter table pedidos disable trigger refresh_bi_after_pedido;
alter table itens_pedido disable trigger refresh_bi_after_item;
alter table order_costs disable trigger refresh_bi_after_order_cost;
select public.fn_importar_evento_anotaai(e.id)
from anotaai_eventos e
where e.recebido_em > '2026-09-18 01:00'
  and not exists (select 1 from pedidos p where p.numero_pedido = e.pedido_ref)
order by e.recebido_em;
alter table pedidos enable trigger refresh_bi_after_pedido;
alter table itens_pedido enable trigger refresh_bi_after_item;
alter table order_costs enable trigger refresh_bi_after_order_cost;
select public.refresh_bi_vendas_diarias();
commit;
