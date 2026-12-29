-- Produção de sub-receita em lote (começando pelo "molho vermelho").
-- Usado pela tela Estoque → Produção (src/modules/estoque/Producao.tsx).
--
-- ═══════════ Por que este recurso ═══════════
-- Hoje, quando uma porção de molho é vendida, a baixa por venda (fn_baixar_estoque_pedido,
-- ficha expandida) desconta os INSUMOS CRUS do molho direto por porção. Isso funciona para o CMV
-- teórico, mas não deixa acompanhar o rendimento real de cada lote batido na cozinha (quanto de
-- molho pronto saiu de X de sweet chilli + Y de maionese + Z de catchup), nem a perda de produção.
--
-- Este recurso registra quando a cozinha BATE UM LOTE: consome os insumos de entrada do estoque e
-- credita o item produzido no estoque. Depois (fora do escopo desta migração) o gestor pode trocar a
-- ficha técnica das porções para baixarem o MOLHO PRONTO em vez dos insumos crus — aí o rendimento/perda
-- de produção fica totalmente visível. Aqui só entregamos o registro de produção; a troca de ficha é
-- uma decisão do gestor, feita depois.
--
-- ═══════════ Decisão de modelagem (reaproveita o que já existe) ═══════════
-- O item produzido (o "molho pronto") é tratado como um INSUMO comum do catálogo (tabela insumos),
-- com seu próprio estoque_atual, custo_unitario (R$ por unidade de USO, ex.: R$/g) e fator_conversao.
-- Motivos:
--   1. O molho pronto já pode (e deve) entrar em fichas_tecnicas das porções como qualquer insumo, então
--      a venda por porção baixa o molho pronto pelo gatilho de venda que já existe, sem código novo.
--   2. Toda a infra de saldo, custo médio ponderado, contagem, perdas e CMV já opera sobre insumos.
--      Não precisamos de uma tabela de estoque paralela só para "produtos intermediários".
-- A "receita de lote" é modelada em DUAS tabelas novas (cabeçalho + linhas de insumo de entrada), espelhando
-- a relação produto → fichas_tecnicas, mas separada porque é uma receita de PRODUÇÃO (entradas → 1 insumo de
-- saída com rendimento), não a ficha de um produto vendável.
--
-- ═══════════ Unidades (mesma convenção oficial de 20261222010000) ═══════════
--   producao_subreceitas.rendimento_uso ............ UNIDADE DE USO do insumo produzido, por 1 lote (ex.: 1500 g)
--   producao_subreceita_insumos.quantidade_uso ..... UNIDADE DE USO do insumo de entrada, por 1 lote (ex.: 500 g)
--   movimentacoes_estoque (produção):
--     saida_producao ... baixa do insumo de entrada: quantidade em unidade de USO (negativa),
--                        referencia_tipo = 'producao', referencia_id = producoes.id
--     entrada_producao . crédito do insumo produzido: quantidade em unidade de COMPRA (positiva),
--                        referencia_tipo = 'producao', custo_unit_momento = R$ por unidade de USO do lote
--   Custo do molho pronto = soma dos insumos consumidos ÷ rendimento creditado (R$ por unidade de USO),
--   atualizado por custo médio ponderado igual a fn_entrada_nota_fiscal / fn_entrada_rapida.
--
-- Os tipos saida_producao / entrada_producao são NOVOS e ficam de fora do CMV real×teórico e do consumo
-- médio (regras.ts só conta saida_venda e perda). Assim a produção não é contada como "compra" nem como
-- "venda": o CMV continua medindo compra de insumo crVu × venda de porção, sem dupla contagem.
--
-- Quem pode: SÓ GESTOR (seguranca.exigir_gestor() na função; gos_block_operador nas tabelas).
-- Clique duplo / internet caindo: o app gera um id (p_lote) por produção; lote repetido não lança de novo.
-- Idempotente: CREATE ... IF NOT EXISTS / CREATE OR REPLACE. Não altera dados existentes.

-- ═══════════ 1. Receita de lote (cabeçalho) ═══════════
create table if not exists public.producao_subreceitas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 1 and 120),
  insumo_produzido_id uuid not null references public.insumos(id),   -- o "molho pronto" (um insumo do catálogo)
  rendimento_uso numeric not null check (rendimento_uso > 0 and rendimento_uso <= 10000000),  -- por 1 lote, unidade de USO
  observacao text check (observacao is null or length(observacao) <= 300),
  ativo boolean not null default true,
  criada_em timestamptz not null default now(),
  criada_por_usuario uuid default auth.uid(),
  atualizada_em timestamptz not null default now()
);
create index if not exists idx_producao_subreceitas_produzido on public.producao_subreceitas (insumo_produzido_id);

-- ═══════════ 2. Insumos de entrada da receita (linhas) ═══════════
create table if not exists public.producao_subreceita_insumos (
  id uuid primary key default gen_random_uuid(),
  subreceita_id uuid not null references public.producao_subreceitas(id) on delete cascade,
  insumo_id uuid not null references public.insumos(id),
  quantidade_uso numeric not null check (quantidade_uso > 0 and quantidade_uso <= 10000000),  -- por 1 lote, unidade de USO
  unique (subreceita_id, insumo_id)
);
create index if not exists idx_producao_subreceita_insumos_sub on public.producao_subreceita_insumos (subreceita_id);

-- ═══════════ 3. Produções registradas (um lote batido) ═══════════
create table if not exists public.producoes (
  id uuid primary key,                           -- gerado pelo app (trava de envio duplicado)
  subreceita_id uuid not null references public.producao_subreceitas(id),
  insumo_produzido_id uuid not null references public.insumos(id),
  lotes numeric not null check (lotes > 0 and lotes <= 100000),
  rendimento_esperado_uso numeric not null,      -- lotes × rendimento_uso (foto no momento)
  rendimento_real_uso numeric,                   -- quanto saiu de fato (null = usou o esperado)
  creditado_uso numeric not null,                -- o que entrou no estoque (real, ou esperado se não informado)
  custo_total numeric,                           -- soma dos insumos com custo (R$) — null se algum insumo sem custo
  custo_unit_uso numeric,                        -- R$ por unidade de USO do molho pronto neste lote
  itens int not null default 0,                  -- quantos insumos de entrada foram baixados
  itens_sem_custo int not null default 0,        -- > 0: custo_total/custo_unit_uso incompletos
  responsavel text check (responsavel is null or length(responsavel) <= 60),
  observacao text check (observacao is null or length(observacao) <= 300),
  criada_em timestamptz not null default now(),
  criada_por_usuario uuid default auth.uid()
);
create index if not exists idx_producoes_data on public.producoes (criada_em desc);
create index if not exists idx_producoes_subreceita on public.producoes (subreceita_id);

-- ═══════════ 4. Acesso (RLS) ═══════════
-- Produção é coisa de gestor: o operador nem lê (gos_block_operador, igual a manutenções/documentos da
-- migração sanitária). Receita de lote: o gestor gerencia direto pela API (select/insert/update/delete).
-- Produções (o evento + a baixa/crédito no estoque): só a função grava, para nunca ficarem desencontradas.
do $$ declare t text; begin
  foreach t in array array['producao_subreceitas','producao_subreceita_insumos','producoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_somente_autorizados on public.%I', t);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated
                    using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))', t);
    execute format('drop policy if exists gos_block_operador on public.%I', t);
    execute format('create policy gos_block_operador on public.%I as restrictive for all to authenticated
                    using (not public.gos_is_operador()) with check (not public.gos_is_operador())', t);
    execute format('revoke all on public.%I from anon, public', t);
  end loop;
end $$;

-- Receita de lote: gestor gerencia direto. Produções: leitura; gravação só pela função.
grant select, insert, update, delete on public.producao_subreceitas to authenticated;
grant select, insert, update, delete on public.producao_subreceita_insumos to authenticated;
grant select on public.producoes to authenticated;
revoke insert, update, delete on public.producoes from authenticated;
grant all on public.producao_subreceitas to service_role;
grant all on public.producao_subreceita_insumos to service_role;
grant all on public.producoes to service_role;

-- ═══════════ 5. Registrar uma produção (bater um lote) ═══════════
-- p_qtd_lotes: quantos lotes foram batidos (pode ser fracionário, ex.: meio lote = 0.5).
-- p_rendimento_real: quanto de molho pronto SAIU de fato (unidade de USO do produzido). null = usa o esperado.
-- Baixa cada insumo de entrada (saida_producao, unidade de USO) e credita o produzido (entrada_producao,
-- unidade de COMPRA). Custo do produzido = soma dos insumos ÷ rendimento creditado (custo médio ponderado).
-- Saldo pode ficar negativo (igual às outras funções): o acerto real vem de uma contagem.
create or replace function public.fn_registrar_producao(
  p_lote uuid,
  p_subreceita uuid,
  p_qtd_lotes numeric,
  p_rendimento_real numeric default null,
  p_responsavel text default null,
  p_obs text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ant record;
  v_sub record;
  r record;
  v_produzido uuid;
  v_fator_prod numeric;
  v_saldo_prod numeric;
  v_custo_prod numeric;
  v_esperado numeric;        -- rendimento esperado (uso)
  v_creditado numeric;       -- rendimento creditado (uso)
  v_qtd_uso numeric;         -- consumo de um insumo (uso)
  v_saldo numeric;
  v_valor numeric := 0;      -- custo total dos insumos com custo
  v_sem int := 0;            -- insumos sem custo
  v_n int := 0;              -- insumos baixados
  v_vu numeric;              -- R$ por unidade de USO do molho pronto
  v_saldo_uso numeric;
  v_novo numeric;
  v_qtd_compra numeric;
  v_saldo_apos numeric;
  v_resp text := nullif(left(trim(coalesce(p_responsavel, '')), 60), '');
  v_obs text := nullif(left(trim(coalesce(p_obs, '')), 300), '');
begin
  perform seguranca.exigir_gestor();
  if p_lote is null then raise exception 'Lote obrigatório'; end if;
  if p_qtd_lotes is null or p_qtd_lotes <= 0 or p_qtd_lotes > 100000 then
    raise exception 'Quantidade de lotes inválida (maior que zero e até 100.000)';
  end if;
  if p_rendimento_real is not null and (p_rendimento_real <= 0 or p_rendimento_real > 10000000) then
    raise exception 'Rendimento real inválido';
  end if;

  select s.id, s.nome, s.insumo_produzido_id, s.rendimento_uso, s.ativo
    into v_sub from producao_subreceitas s where s.id = p_subreceita;
  if v_sub.id is null then raise exception 'Receita de produção não encontrada'; end if;
  if not v_sub.ativo then raise exception 'Esta receita de produção está inativa'; end if;
  if not exists (select 1 from producao_subreceita_insumos where subreceita_id = p_subreceita) then
    raise exception 'Esta receita não tem insumos de entrada cadastrados';
  end if;

  v_produzido := v_sub.insumo_produzido_id;
  v_esperado := round(v_sub.rendimento_uso * p_qtd_lotes, 6);
  v_creditado := round(coalesce(p_rendimento_real, v_esperado), 6);

  -- Trava de envio duplicado: o segundo envio do mesmo lote cai aqui e devolve o primeiro resultado.
  insert into producoes (id, subreceita_id, insumo_produzido_id, lotes, rendimento_esperado_uso,
                         rendimento_real_uso, creditado_uso, responsavel, observacao)
  values (p_lote, p_subreceita, v_produzido, p_qtd_lotes, v_esperado,
          p_rendimento_real, v_creditado, v_resp, v_obs)
  on conflict (id) do nothing;
  if not found then
    select * into v_ant from producoes where id = p_lote;
    return jsonb_build_object('id', p_lote, 'repetida', true, 'itens', v_ant.itens,
      'itens_sem_custo', v_ant.itens_sem_custo, 'creditado_uso', v_ant.creditado_uso,
      'custo_total', round(v_ant.custo_total, 2), 'custo_unit_uso', v_ant.custo_unit_uso,
      'rendimento_esperado_uso', v_ant.rendimento_esperado_uso);
  end if;

  -- Baixa os insumos de entrada (unidade de USO, igual à saida_venda/saida_perda).
  for r in
    select li.insumo_id, round(li.quantidade_uso * p_qtd_lotes, 6) as qtd_uso,
           coalesce(nullif(i.fator_conversao, 0), 1) as fator,
           nullif(i.custo_unitario, 0) as custo, i.nome
      from producao_subreceita_insumos li
      join insumos i on i.id = li.insumo_id
     where li.subreceita_id = p_subreceita and i.ativo
  loop
    v_n := v_n + 1;
    v_qtd_uso := r.qtd_uso;
    update insumos set estoque_atual = coalesce(estoque_atual, 0) - (v_qtd_uso / r.fator), updated_at = now()
     where id = r.insumo_id returning estoque_atual into v_saldo;
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
    values
      (r.insumo_id, 'saida_producao', -v_qtd_uso, v_saldo, p_lote, 'producao',
       'Produção: ' || left(v_sub.nome, 120), coalesce(r.custo, 0),
       case when r.custo is not null then round(v_qtd_uso * r.custo, 4) end);
    if r.custo is null then v_sem := v_sem + 1; else v_valor := v_valor + v_qtd_uso * r.custo; end if;
  end loop;

  if v_n = 0 then raise exception 'Nenhum insumo de entrada ativo para baixar'; end if;

  -- Credita o insumo produzido. Custo por unidade de USO deste lote = custo total ÷ rendimento creditado.
  -- Se algum insumo de entrada não tinha custo, o custo do lote é desconhecido: não mexe no custo do produzido.
  select coalesce(estoque_atual, 0), coalesce(custo_unitario, 0), coalesce(nullif(fator_conversao, 0), 1)
    into v_saldo_prod, v_custo_prod, v_fator_prod
    from insumos where id = v_produzido and coalesce(ativo, true) for update;
  if not found then raise exception 'Insumo produzido não encontrado ou inativo'; end if;

  v_vu := case when v_sem = 0 and v_creditado > 0 then v_valor / v_creditado end;
  v_saldo_uso := greatest(v_saldo_prod, 0) * v_fator_prod;
  if v_vu is null then
    v_novo := v_custo_prod;                                        -- custo do lote desconhecido: mantém
  elsif v_saldo_uso > 0 and v_custo_prod > 0 then
    v_novo := (v_saldo_uso * v_custo_prod + v_creditado * v_vu) / (v_saldo_uso + v_creditado);
  else
    v_novo := v_vu;
  end if;
  v_novo := round(v_novo, 6);
  v_qtd_compra := v_creditado / v_fator_prod;

  if v_vu is not null then
    insert into historico_precos (insumo_id, preco_anterior, preco_novo, variacao_pct, fonte)
    values (v_produzido, v_custo_prod, v_novo,
            case when v_custo_prod > 0 then round(((v_novo - v_custo_prod) / v_custo_prod) * 100, 2) else 0 end,
            'producao');
    update insumos set custo_unitario = v_novo, estoque_atual = v_saldo_prod + v_qtd_compra, updated_at = now()
     where id = v_produzido returning estoque_atual into v_saldo_apos;
  else
    update insumos set estoque_atual = v_saldo_prod + v_qtd_compra, updated_at = now()
     where id = v_produzido returning estoque_atual into v_saldo_apos;
  end if;

  insert into movimentacoes_estoque
    (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
  values
    (v_produzido, 'entrada_producao', round(v_qtd_compra, 6), v_saldo_apos, p_lote, 'producao',
     'Produção: ' || left(v_sub.nome, 120), v_vu, case when v_sem = 0 then round(v_valor, 4) end);

  update producoes set itens = v_n, itens_sem_custo = v_sem,
    custo_total = case when v_sem = 0 then round(v_valor, 4) end,
    custo_unit_uso = case when v_vu is not null then v_novo end
   where id = p_lote;

  return jsonb_build_object('id', p_lote, 'repetida', false, 'itens', v_n, 'itens_sem_custo', v_sem,
    'creditado_uso', v_creditado, 'rendimento_esperado_uso', v_esperado,
    'custo_total', case when v_sem = 0 then round(v_valor, 2) end,
    'custo_unit_uso', v_vu);
end $$;

revoke execute on function public.fn_registrar_producao(uuid, uuid, numeric, numeric, text, text) from public, anon;
grant execute on function public.fn_registrar_producao(uuid, uuid, numeric, numeric, text, text) to authenticated, service_role;

-- ═══════════ 6. Visão de apoio: produções com rendimento/perda ═══════════
create or replace view public.v_producoes
with (security_invoker = true) as
select p.id, p.criada_em, p.subreceita_id, s.nome as subreceita_nome,
       p.insumo_produzido_id, i.nome as insumo_produzido_nome, i.unidade_uso as unidade_produzido,
       p.lotes, p.rendimento_esperado_uso, p.rendimento_real_uso, p.creditado_uso,
       (p.rendimento_esperado_uso - p.creditado_uso) as perda_uso,
       case when p.rendimento_esperado_uso > 0
            then round(100.0 * (p.rendimento_esperado_uso - p.creditado_uso) / p.rendimento_esperado_uso, 2)
       end as perda_pct,
       p.custo_total, p.custo_unit_uso, p.itens, p.itens_sem_custo, p.responsavel, p.observacao
  from producoes p
  join producao_subreceitas s on s.id = p.subreceita_id
  join insumos i on i.id = p.insumo_produzido_id;
revoke all on public.v_producoes from anon, public;
grant select on public.v_producoes to authenticated, service_role;

-- ═══════════ 7. Leitura numa unidade só: inclui a baixa de produção ═══════════
-- saida_producao é gravada em unidade de USO (como saida_venda/saida_perda); converte pelo fator atual.
create or replace view public.v_movimentacoes_estoque_compra
with (security_invoker = true) as
select m.id, m.insumo_id, m.tipo, m.referencia_tipo, m.referencia_id, m.created_at,
       m.quantidade as quantidade_original,
       case when (m.tipo in ('saida_venda', 'saida_producao')
                  or (m.tipo = 'saida_perda' and m.referencia_tipo in ('perda', 'perda_estorno')))
            then 'uso' else 'compra' end as unidade_original,
       case when (m.tipo in ('saida_venda', 'saida_producao')
                  or (m.tipo = 'saida_perda' and m.referencia_tipo in ('perda', 'perda_estorno')))
            then m.quantidade / coalesce(nullif(i.fator_conversao, 0), 1)
            else m.quantidade end as quantidade_compra,
       m.saldo_apos, m.custo_unit_momento, m.valor_total, m.observacao
  from movimentacoes_estoque m
  join insumos i on i.id = m.insumo_id;
revoke all on public.v_movimentacoes_estoque_compra from anon, public;
grant select on public.v_movimentacoes_estoque_compra to authenticated, service_role;

comment on table public.producao_subreceitas is 'Receita de lote (molho pronto etc.): insumos de entrada → 1 insumo produzido com rendimento. Ver src/modules/estoque/Producao.tsx.';
comment on table public.producoes is 'Lotes de produção registrados. Baixa/crédito em movimentacoes_estoque com referencia_tipo = producao e referencia_id = id.';
comment on function public.fn_registrar_producao(uuid, uuid, numeric, numeric, text, text) is
  'Registra um lote: baixa insumos de entrada (saida_producao, unidade de USO) e credita o produzido (entrada_producao, unidade de COMPRA). Custo médio ponderado. Só gestor. Lote repetido não lança de novo.';

-- ═══════════ 8. Exemplo de configuração (NÃO executa) ═══════════
-- Para criar a receita "Molho vermelho" em produção, o gestor cadastra o molho pronto como um INSUMO
-- (unidade de USO = g) e depois roda algo como o abaixo, trocando os <IDs> pelos insumos reais do catálogo.
-- Deixado comentado de propósito: este repositório é público e não leva dados reais.
--
-- with nova as (
--   insert into public.producao_subreceitas (nome, insumo_produzido_id, rendimento_uso, observacao)
--   values ('Molho vermelho', '<id-do-insumo-molho-pronto>', 1500, 'Rende ~1,5 kg por lote')
--   returning id
-- )
-- insert into public.producao_subreceita_insumos (subreceita_id, insumo_id, quantidade_uso)
-- select nova.id, x.insumo_id, x.qtd from nova,
--   (values ('<id-sweet-chilli>'::uuid, 500),
--           ('<id-maionese>'::uuid,     500),
--           ('<id-catchup>'::uuid,      500)) as x(insumo_id, qtd);
