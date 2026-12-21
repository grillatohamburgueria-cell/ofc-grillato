-- ⚠ CORREÇÃO DE DADOS (OPCIONAL) — aplicar só depois de 20261222010000_corrige_gatilhos_estoque.sql
--   e só se o gestor quiser corrigir o HISTÓRICO. Mexe em insumos.estoque_atual.
--
-- O problema: até a migração 20261222010000, a baixa por venda ignorava as linhas da ficha técnica que
-- apontam para outro produto (produto_componente_id: sub-receita, ex. combo que contém um hambúrguer).
-- Os insumos desses componentes nunca saíram do estoque e ficaram fora do CMV teórico.
--
-- O que este arquivo faz: para cada item vendido que passou pelo gatilho ANTIGO, lança a saída que faltou
-- (só a parte dos componentes), com a MESMA data da venda (created_at da baixa original) — assim o CMV
-- teórico e o consumo médio de cada período ficam certos — e desconta do saldo (estoque_atual).
--
-- Limitações (por isso é opcional):
--   - usa a ficha técnica e o custo ATUAIS (não há cópia da ficha da época);
--   - deixa os saldos ainda mais negativos onde já estão negativos; o saldo real só se acerta com uma contagem.
--     Se uma contagem for feita depois de aplicar isto, nada se perde; se a contagem for feita ANTES,
--     NÃO aplique (a contagem já corrigiu o saldo e isto descontaria de novo).
--   - saldo_apos das linhas lançadas = saldo no momento da correção (não o da data da venda).
--
-- Idempotente: cada linha lançada leva a observação marcadora abaixo; item que já tem a correção é pulado.
-- Vendas feitas com o gatilho novo (observação '... (ficha expandida)') nunca entram.
--
-- ───────────── DRY-RUN (rodar antes, só leitura) ─────────────
-- with faltou as (
--   select fe.produto_id, fe.insumo_id, fe.quantidade - coalesce(d.q, 0) as qtd_falta
--     from v_ficha_expandida fe
--     left join (select produto_id, insumo_id, sum(quantidade) q from fichas_tecnicas
--                 where insumo_id is not null group by 1, 2) d
--       on d.produto_id = fe.produto_id and d.insumo_id = fe.insumo_id
--    where not fe.tem_ciclo and fe.quantidade - coalesce(d.q, 0) > 0
-- ), vendas as (
--   select ip.pedido_id, ip.produto_id, ip.quantidade,
--          (select min(m.created_at) from movimentacoes_estoque m
--            where m.referencia_tipo = 'venda' and m.referencia_id = ip.pedido_id
--              and m.observacao = 'Consumo automático por venda') as em
--     from itens_pedido ip
--    where exists (select 1 from movimentacoes_estoque m where m.referencia_tipo = 'venda'
--                   and m.referencia_id = ip.pedido_id and m.observacao = 'Consumo automático por venda')
--      and not exists (select 1 from movimentacoes_estoque m where m.referencia_tipo = 'venda'
--                   and m.referencia_id = ip.pedido_id
--                   and m.observacao in ('Consumo automático por venda (ficha expandida)',
--                                        'Correção: sub-receita não baixada (migração 20261222020000)'))
-- )
-- select i.nome, i.unidade_uso, i.unidade_compra, count(*) as linhas,
--        sum(f.qtd_falta * v.quantidade) as qtd_uso,
--        round(sum(f.qtd_falta * v.quantidade) / coalesce(nullif(i.fator_conversao, 0), 1), 3) as qtd_compra,
--        i.estoque_atual as saldo_hoje,
--        round(i.estoque_atual - sum(f.qtd_falta * v.quantidade) / coalesce(nullif(i.fator_conversao, 0), 1), 3) as saldo_depois,
--        round(sum(f.qtd_falta * v.quantidade) * coalesce(i.custo_unitario, 0), 2) as valor_cmv
--   from vendas v join faltou f on f.produto_id = v.produto_id join insumos i on i.id = f.insumo_id
--  group by i.id order by valor_cmv desc;
-- ─────────────────────────────────────────────────────────────

do $$
declare
  c_marca constant text := 'Correção: sub-receita não baixada (migração 20261222020000)';
  r record; v_saldo numeric; v_n int := 0;
begin
  for r in
    with faltou as (
      select fe.produto_id, fe.insumo_id, fe.quantidade - coalesce(d.q, 0) as qtd_falta
        from v_ficha_expandida fe
        left join (select produto_id, insumo_id, sum(quantidade) q from fichas_tecnicas
                    where insumo_id is not null group by 1, 2) d
          on d.produto_id = fe.produto_id and d.insumo_id = fe.insumo_id
       where not fe.tem_ciclo and fe.quantidade - coalesce(d.q, 0) > 0
    ), vendas as (
      select ip.pedido_id, ip.produto_id, ip.quantidade,
             (select min(m.created_at) from movimentacoes_estoque m
               where m.referencia_tipo = 'venda' and m.referencia_id = ip.pedido_id
                 and m.observacao = 'Consumo automático por venda') as em
        from itens_pedido ip
       where exists (select 1 from movimentacoes_estoque m where m.referencia_tipo = 'venda'
                      and m.referencia_id = ip.pedido_id and m.observacao = 'Consumo automático por venda')
         and not exists (select 1 from movimentacoes_estoque m where m.referencia_tipo = 'venda'
                      and m.referencia_id = ip.pedido_id
                      and m.observacao in ('Consumo automático por venda (ficha expandida)', c_marca))
    )
    select v.pedido_id, v.em, f.insumo_id,
           sum(f.qtd_falta * v.quantidade) as qtd_uso,
           coalesce(nullif(i.fator_conversao, 0), 1) as fator,
           coalesce(i.custo_unitario, 0) as custo
      from vendas v
      join faltou f on f.produto_id = v.produto_id
      join insumos i on i.id = f.insumo_id
     group by v.pedido_id, v.em, f.insumo_id, i.fator_conversao, i.custo_unitario
     order by v.em
  loop
    update insumos
       set estoque_atual = coalesce(estoque_atual, 0) - (r.qtd_uso / r.fator), updated_at = now()
     where id = r.insumo_id
     returning estoque_atual into v_saldo;
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo,
       observacao, custo_unit_momento, valor_total, created_at)
    values
      (r.insumo_id, 'saida_venda', -r.qtd_uso, v_saldo, r.pedido_id, 'venda',
       c_marca, r.custo, round(r.qtd_uso * r.custo, 4), r.em);
    v_n := v_n + 1;
  end loop;
  raise notice 'Correção de sub-receitas: % movimentos lançados', v_n;
end $$;
