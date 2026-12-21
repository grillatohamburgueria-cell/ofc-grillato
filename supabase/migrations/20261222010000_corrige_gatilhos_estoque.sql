-- Corrige os gatilhos de estoque (venda e nota fiscal) e documenta as unidades de movimentacoes_estoque.
-- Idempotente: só CREATE OR REPLACE / COMMENT / CREATE OR REPLACE VIEW. Não altera dados.
--
-- ═══════════ Convenção de unidades (vale daqui para frente) ═══════════
--   insumos.estoque_atual ........ UNIDADE DE COMPRA (kg, cx, pct...)
--   insumos.custo_unitario ....... R$ por UNIDADE DE USO (g, ml, un)
--   insumos.fator_conversao ...... unidades de USO em 1 unidade de COMPRA (1 kg = 1000 g)
--   fichas_tecnicas.quantidade ... UNIDADE DE USO (por 1 unidade do produto)
--   itens_nota_fiscal.quantidade . UNIDADE DE USO; valor_unitario = R$ por unidade de USO
--                                  (é o que commit_nf_entrada e app_receber_nf gravam: qtd × fator)
--   movimentacoes_estoque:
--     quantidade ......... saida_venda e saida_perda: UNIDADE DE USO (negativa na saída)
--                          entrada, ajuste, ajuste_inventario: UNIDADE DE COMPRA
--                          (para somar tudo numa unidade só use a view v_movimentacoes_estoque_compra)
--     saldo_apos ......... sempre UNIDADE DE COMPRA (igual a estoque_atual)
--     custo_unit_momento . R$ por UNIDADE DE USO (nas novas entradas também)
--     valor_total ........ R$ do movimento (é o que o CMV usa; não depende de unidade)
--
--   Por que não passar tudo para unidade de compra: há ~7.800 saídas de venda gravadas em unidade de uso,
--   e o módulo Estoque (src/modules/estoque/regras.ts consumoMedioDia) e as funções de perda
--   (fn_registrar_perda / fn_estornar_perda) leem saídas em unidade de uso. Reescrever o histórico exigiria
--   o fator da época de cada venda, que mudou em alguns insumos — não é seguro. A convenção acima é a que
--   o banco e as telas já seguem; esta migração só a torna oficial (COMMENT) e corrige quem fugia dela.
--
-- ═══════════ O que muda ═══════════
--   1. fn_baixar_estoque_pedido (venda): baixa pela ficha EXPANDIDA (v_ficha_expandida), incluindo
--      sub-receitas/produtos componentes (ex.: combo que contém um hambúrguer). Antes, linha de ficha com
--      produto_componente_id era ignorada e nada daquele componente saía do estoque.
--      Ficha com ciclo: não trava a venda; baixa só os insumos diretos (comportamento antigo) e avisa no log.
--   2. fn_entrada_nota_fiscal (NF): a quantidade do item vem em unidade de USO e entrava direto no saldo
--      (que é em unidade de COMPRA) — 2,27 kg de carne viravam +2.270 kg. Agora entra quantidade ÷ fator.
--      Custo médio ponderado calculado em unidade de uso (saldo × fator), sem misturar unidades.
--      Item sem valor (brinde) não zera o custo. Movimento 'entrada' com valor_total (CMV real usa).
--   3. app_cancelar_nf: estorna exatamente o que a entrada lançou (pelos movimentos da nota), como
--      'entrada' negativa com valor negativo — o CMV real desconta a nota cancelada. Antes tirava do
--      saldo a quantidade em unidade de uso e gravava um 'ajuste' sem valor.
--   4. View v_movimentacoes_estoque_compra: todos os movimentos com a quantidade em unidade de compra.

-- ═══════════ 1. Venda → baixa pela ficha expandida ═══════════
create or replace function public.fn_baixar_estoque_pedido()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare item record; v_saldo numeric; v_ciclo boolean;
begin
  if NEW.produto_id is null or coalesce(NEW.quantidade, 0) <= 0 then
    return NEW;
  end if;

  select coalesce(bool_or(fe.tem_ciclo), false) into v_ciclo
    from v_ficha_expandida fe where fe.produto_id = NEW.produto_id;
  if v_ciclo then
    raise warning 'Ficha técnica do produto % tem ciclo: baixando só os insumos diretos', NEW.produto_id;
  end if;

  for item in
    select l.insumo_id,
           l.qtd * NEW.quantidade                         as qtd_uso,   -- em unidade de USO
           coalesce(nullif(i.fator_conversao, 0), 1)      as fator,     -- uso por unidade de compra
           coalesce(i.custo_unitario, 0)                  as custo      -- custo por unidade de USO
      from (
            select fe.insumo_id, fe.quantidade as qtd
              from v_ficha_expandida fe
             where fe.produto_id = NEW.produto_id and not v_ciclo
            union all
            select ft.insumo_id, sum(ft.quantidade)
              from fichas_tecnicas ft
             where ft.produto_id = NEW.produto_id and ft.insumo_id is not null and v_ciclo
             group by ft.insumo_id
           ) l
      join insumos i on i.id = l.insumo_id
     where l.qtd * NEW.quantidade > 0
  loop
    -- estoque é mantido em unidade de COMPRA; consumo chega em unidade de USO
    update insumos
       set estoque_atual = coalesce(estoque_atual, 0) - (item.qtd_uso / item.fator),
           updated_at = now()
     where id = item.insumo_id
     returning estoque_atual into v_saldo;

    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo,
       observacao, custo_unit_momento, valor_total)
    values
      (item.insumo_id, 'saida_venda', -item.qtd_uso, v_saldo, NEW.pedido_id, 'venda',
       'Consumo automático por venda (ficha expandida)', item.custo,
       round(item.qtd_uso * item.custo, 4));
  end loop;
  return NEW;
end;
$function$;

-- ═══════════ 2. Nota fiscal → entrada no estoque ═══════════
create or replace function public.fn_entrada_nota_fiscal()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_saldo numeric;        -- estoque_atual antes (unidade de COMPRA)
  v_custo numeric;        -- custo_unitario antes (R$ por unidade de USO)
  v_fator numeric;        -- uso por compra
  v_qtd_uso numeric;      -- quantidade do item (unidade de USO)
  v_qtd_compra numeric;   -- quantidade do item (unidade de COMPRA)
  v_vu numeric;           -- R$ por unidade de USO desta nota (null = sem valor)
  v_valor numeric;        -- R$ total do item
  v_saldo_uso numeric;
  v_novo numeric;
  v_saldo_apos numeric;
begin
  v_qtd_uso := coalesce(NEW.quantidade, 0);
  if NEW.insumo_id is null or v_qtd_uso <= 0 then
    return NEW;
  end if;

  select coalesce(estoque_atual, 0), coalesce(custo_unitario, 0), coalesce(nullif(fator_conversao, 0), 1)
    into v_saldo, v_custo, v_fator
    from insumos where id = NEW.insumo_id
    for update;
  if not found then
    return NEW;
  end if;

  v_qtd_compra := v_qtd_uso / v_fator;
  v_valor := coalesce(NEW.valor_total, v_qtd_uso * NEW.valor_unitario);
  v_vu := case when v_valor is not null then v_valor / v_qtd_uso end;

  -- custo médio ponderado, tudo em unidade de USO; saldo negativo conta como zero
  v_saldo_uso := greatest(v_saldo, 0) * v_fator;
  if v_vu is null then
    v_novo := v_custo;                                         -- item sem valor: não mexe no custo
  elsif v_saldo_uso > 0 and v_custo > 0 then
    v_novo := (v_saldo_uso * v_custo + v_qtd_uso * v_vu) / (v_saldo_uso + v_qtd_uso);
  elsif v_vu > 0 then
    v_novo := v_vu;
  else
    v_novo := v_custo;                                         -- brinde sem saldo: mantém o custo
  end if;
  v_novo := round(v_novo, 6);

  insert into historico_precos (insumo_id, preco_anterior, preco_novo, variacao_pct, fonte)
  values (NEW.insumo_id, v_custo, v_novo,
          case when v_custo > 0 then round(((v_novo - v_custo) / v_custo) * 100, 2) else 0 end,
          'nota_fiscal');

  update insumos
     set custo_unitario = v_novo,
         estoque_atual  = v_saldo + v_qtd_compra,
         updated_at = now()
   where id = NEW.insumo_id
   returning estoque_atual into v_saldo_apos;

  insert into movimentacoes_estoque
    (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
  values
    (NEW.insumo_id, 'entrada', round(v_qtd_compra, 6), v_saldo_apos, NEW.nota_fiscal_id, 'nf',
     'NF - entrada automatica', round(v_vu, 6), case when v_valor is not null then round(v_valor, 4) end);
  return NEW;
end;
$function$;

-- ═══════════ 3. Cancelar nota → estorna o que a entrada lançou ═══════════
-- Mesma assinatura, mesmo retorno e mesmas permissões (CREATE OR REPLACE mantém os GRANTs).
-- O custo médio NÃO volta ao valor anterior (o histórico de preços fica como está).
create or replace function public.app_cancelar_nf(p_nota uuid)
returns jsonb
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare r record; it record; v_saldo numeric; v_cnt int := 0;
begin
  select id, numero_nf, status into r from notas_fiscais where id = p_nota for update;
  if r.id is null then raise exception 'nota nao encontrada'; end if;
  if coalesce(r.status, '') = 'cancelada' then raise exception 'nota ja esta cancelada'; end if;

  for it in
    select m.insumo_id, sum(m.quantidade) as qtd_compra, sum(m.valor_total) as valor,
           max(m.custo_unit_momento) as custo
      from movimentacoes_estoque m
     where m.referencia_id = p_nota and m.referencia_tipo = 'nf' and m.tipo = 'entrada'
     group by m.insumo_id
  loop
    update insumos set estoque_atual = coalesce(estoque_atual, 0) - it.qtd_compra, updated_at = now()
     where id = it.insumo_id returning estoque_atual into v_saldo;
    -- 'entrada' com sinal trocado: somas de compras por período já descontam a nota cancelada
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
    values (it.insumo_id, 'entrada', -it.qtd_compra, coalesce(v_saldo, 0), p_nota, 'estorno_nf',
            'Estorno NF ' || coalesce(r.numero_nf, ''), it.custo, -it.valor);
    v_cnt := v_cnt + 1;
  end loop;

  update notas_fiscais set status = 'cancelada' where id = p_nota;
  return jsonb_build_object('nota_id', p_nota, 'numero', r.numero_nf, 'itens_estornados', v_cnt, 'status', 'cancelada');
end
$function$;

-- ═══════════ 4. Leitura numa unidade só ═══════════
-- Quantidade em unidade de COMPRA para todos os tipos. Saídas de venda/perda são convertidas pelo
-- fator ATUAL do insumo (se o fator mudou depois da venda, a conversão daquela linha fica aproximada).
-- saida_perda antiga (sem referência 'perda') foi lançada em unidade de compra, como regras.ts já assume.
create or replace view public.v_movimentacoes_estoque_compra
with (security_invoker = true) as
select m.id, m.insumo_id, m.tipo, m.referencia_tipo, m.referencia_id, m.created_at,
       m.quantidade as quantidade_original,
       case when (m.tipo = 'saida_venda' or (m.tipo = 'saida_perda' and m.referencia_tipo in ('perda', 'perda_estorno')))
            then 'uso' else 'compra' end as unidade_original,
       case when (m.tipo = 'saida_venda' or (m.tipo = 'saida_perda' and m.referencia_tipo in ('perda', 'perda_estorno')))
            then m.quantidade / coalesce(nullif(i.fator_conversao, 0), 1)
            else m.quantidade end as quantidade_compra,
       m.saldo_apos, m.custo_unit_momento, m.valor_total, m.observacao
  from movimentacoes_estoque m
  join insumos i on i.id = m.insumo_id;

revoke all on public.v_movimentacoes_estoque_compra from anon, public;
grant select on public.v_movimentacoes_estoque_compra to authenticated, service_role;

-- ═══════════ 5. Documentação no próprio banco ═══════════
comment on column public.movimentacoes_estoque.quantidade is
  'saida_venda/saida_perda: unidade de USO (negativa). entrada/ajuste/ajuste_inventario: unidade de COMPRA. Ver v_movimentacoes_estoque_compra.';
comment on column public.movimentacoes_estoque.saldo_apos is 'Saldo do insumo depois do movimento, em unidade de COMPRA (= insumos.estoque_atual).';
comment on column public.movimentacoes_estoque.custo_unit_momento is 'R$ por unidade de USO no momento do movimento.';
comment on column public.movimentacoes_estoque.valor_total is 'R$ do movimento (base do CMV). Positivo em saída e entrada; negativo em estornos.';
comment on column public.itens_nota_fiscal.quantidade is 'Quantidade em unidade de USO do insumo (nota × fator). O gatilho de entrada converte para unidade de compra.';
comment on column public.itens_nota_fiscal.valor_unitario is 'R$ por unidade de USO do insumo.';
comment on column public.insumos.estoque_atual is 'Saldo em unidade de COMPRA.';
comment on column public.insumos.custo_unitario is 'R$ por unidade de USO.';
comment on column public.insumos.fator_conversao is 'Quantas unidades de USO há em 1 unidade de COMPRA (1 kg = 1000 g).';
