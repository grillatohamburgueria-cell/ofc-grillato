-- Estoque: contagem (inventário) pelo celular e registro de perdas/desperdício.
-- Usado pelo módulo src/modules/estoque.
--
-- O que JÁ existia e é reaproveitado (não duplicar):
--   insumos.estoque_atual ......... saldo em UNIDADE DE COMPRA (kg, pct, cx...)
--   insumos.custo_unitario ........ custo por UNIDADE DE USO (g, ml, un); fator_conversao = uso por compra
--   movimentacoes_estoque ......... saida_venda (gatilho fn_baixar_estoque_pedido, quantidade em unidade de USO),
--                                   entrada (NF), ajuste_inventario (quantidade em unidade de COMPRA)
--   inventario_sessoes / inventario_itens / fn_abrir_inventario / fn_confirmar_inventario
--
-- O que esta migração acrescenta:
--   1. Quem abriu/contou/finalizou (conta logada), além do nome digitado na cozinha.
--   2. fn_contagem_registrar: grava a quantidade contada e o saldo do sistema NAQUELE MOMENTO
--      (fn_confirmar_inventario compara com o saldo de quando a contagem foi aberta, o que
--      erra se houve venda no meio da contagem).
--   3. fn_contagem_finalizar: aplica a contagem de uma vez (movimentos ajuste_inventario com
--      valor em R$, saldo = saldo atual + diferença).
--   4. estoque_perdas + fn_registrar_perda (insumo ou produto pronto → explode pela ficha,
--      v_ficha_expandida) e fn_estornar_perda (só gestor).
--
-- Operadores da cozinha PRECISAM contar e registrar perdas: nada aqui usa gos_block_operador.
-- Só o estorno de perda exige gestor (seguranca.exigir_gestor()).

-- ═══════════ 1. Quem fez ═══════════
alter table public.inventario_sessoes add column if not exists aberta_por_usuario uuid default auth.uid();
alter table public.inventario_sessoes add column if not exists confirmada_por_usuario uuid;
alter table public.inventario_itens add column if not exists contado_por_usuario uuid;
alter table public.inventario_itens add column if not exists teorico_em timestamptz;

create index if not exists idx_mov_estoque_insumo_data on public.movimentacoes_estoque (insumo_id, created_at desc);
create index if not exists idx_mov_estoque_referencia on public.movimentacoes_estoque (referencia_tipo, referencia_id);

-- ═══════════ 2. Registrar quantidades contadas ═══════════
-- p_itens: [{"insumo_id": "...", "quantidade": 2.5}]   (quantidade null = apagar a contagem do item)
-- Quantidade em UNIDADE DE COMPRA, a mesma de insumos.estoque_atual.
create or replace function public.fn_contagem_registrar(p_sessao uuid, p_itens jsonb, p_responsavel text default null)
returns int language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_status text; it jsonb; v_id uuid; v_qtd numeric; v_n int := 0; v_resp text := nullif(left(trim(coalesce(p_responsavel, '')), 60), '');
begin
  select status into v_status from inventario_sessoes where id = p_sessao for update;
  if v_status is null then raise exception 'Contagem não encontrada'; end if;
  if v_status <> 'aberta' then raise exception 'Esta contagem já foi finalizada ou cancelada'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista de itens inválida'; end if;

  for it in select * from jsonb_array_elements(p_itens) loop
    v_id := (it->>'insumo_id')::uuid;
    v_qtd := nullif(it->>'quantidade', '')::numeric;
    if v_qtd is not null and (v_qtd < 0 or v_qtd > 1000000) then raise exception 'Quantidade inválida'; end if;
    update inventario_itens ii set
      qtd_contada = v_qtd,
      recontagem = null,
      estoque_teorico = case when v_qtd is null then ii.estoque_teorico else coalesce(i.estoque_atual, 0) end,
      custo_unitario = coalesce(i.custo_unitario, 0),
      fator = coalesce(nullif(i.fator_conversao, 0), 1),
      teorico_em = case when v_qtd is null then null else now() end,
      contado_em = case when v_qtd is null then null else now() end,
      contado_por = case when v_qtd is null then null else v_resp end,
      contado_por_usuario = case when v_qtd is null then null else auth.uid() end
    from insumos i
    where ii.sessao_id = p_sessao and ii.insumo_id = v_id and i.id = ii.insumo_id;
    if found then v_n := v_n + 1; end if;
  end loop;

  update inventario_sessoes
     set itens_contados = (select count(*) from inventario_itens where sessao_id = p_sessao and qtd_contada is not null)
   where id = p_sessao;
  return v_n;
end $$;

-- ═══════════ 3. Finalizar a contagem ═══════════
-- Itens não contados ficam como estão. Cada diferença vira um movimento ajuste_inventario
-- (quantidade em unidade de COMPRA, valor = diferença × fator × custo por unidade de uso).
create or replace function public.fn_contagem_finalizar(p_sessao uuid, p_responsavel text default null, p_observacao text default null)
returns jsonb language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_status text; v_tipo text; r record; v_saldo numeric;
  v_cont int := 0; v_div int := 0; v_abs numeric := 0; v_liq numeric := 0;
  v_resp text := nullif(left(trim(coalesce(p_responsavel, '')), 60), '');
  v_obs text := nullif(left(trim(coalesce(p_observacao, '')), 200), '');
begin
  select status, tipo into v_status, v_tipo from inventario_sessoes where id = p_sessao for update;
  if v_status is null then raise exception 'Contagem não encontrada'; end if;
  if v_status <> 'aberta' then raise exception 'Esta contagem já foi finalizada ou cancelada'; end if;
  if not exists (select 1 from inventario_itens where sessao_id = p_sessao and qtd_contada is not null) then
    raise exception 'Nenhum item foi contado';
  end if;

  for r in
    select ii.insumo_id, ii.diferenca, ii.fator, ii.custo_unitario
      from inventario_itens ii
     where ii.sessao_id = p_sessao and coalesce(ii.recontagem, ii.qtd_contada) is not null
  loop
    v_cont := v_cont + 1;
    continue when coalesce(r.diferenca, 0) = 0;
    v_div := v_div + 1;
    update insumos set estoque_atual = coalesce(estoque_atual, 0) + r.diferenca, updated_at = now()
     where id = r.insumo_id returning estoque_atual into v_saldo;
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, custo_unit_momento, valor_total, observacao)
    values
      (r.insumo_id, 'ajuste_inventario', r.diferenca, v_saldo, p_sessao, 'inventario', r.custo_unitario,
       case when coalesce(r.custo_unitario, 0) > 0 then round((r.diferenca * r.fator * r.custo_unitario)::numeric, 4) end,
       'Contagem' || coalesce(': ' || v_obs, ''));
    if coalesce(r.custo_unitario, 0) > 0 then
      v_abs := v_abs + abs(r.diferenca * r.fator * r.custo_unitario);
      v_liq := v_liq + r.diferenca * r.fator * r.custo_unitario;
    end if;
  end loop;

  update inventario_sessoes set
    status = 'confirmada', confirmada_em = now(),
    confirmada_por = coalesce(v_resp, confirmada_por), confirmada_por_usuario = auth.uid(),
    justificativa = 'contagem' || coalesce(': ' || v_obs, ''),
    itens_contados = v_cont, itens_divergentes = v_div, valor_divergencia = round(v_abs, 4),
    acuracia_pct = case when v_cont > 0 then round(100.0 * (v_cont - v_div) / v_cont, 2) end
  where id = p_sessao;

  return jsonb_build_object('itens_contados', v_cont, 'itens_divergentes', v_div,
                            'valor_absoluto', round(v_abs, 2), 'valor_liquido', round(v_liq, 2));
end $$;

revoke execute on function public.fn_contagem_registrar(uuid, jsonb, text) from public, anon;
revoke execute on function public.fn_contagem_finalizar(uuid, text, text) from public, anon;
grant execute on function public.fn_contagem_registrar(uuid, jsonb, text) to authenticated, service_role;
grant execute on function public.fn_contagem_finalizar(uuid, text, text) to authenticated, service_role;

-- ═══════════ 4. Perdas e desperdício ═══════════
create table if not exists public.estoque_perdas (
  id uuid primary key default gen_random_uuid(),
  ocorrida_em timestamptz not null default now(),
  tipo_item text not null check (tipo_item in ('insumo', 'produto')),
  insumo_id uuid references public.insumos(id),
  produto_id uuid references public.produtos(id),
  quantidade numeric not null check (quantidade > 0 and quantidade <= 1000000),
  unidade text not null check (length(unidade) between 1 and 12),   -- unidade de USO do insumo, ou 'un' do produto
  motivo text not null check (motivo in ('venceu', 'preparo', 'devolvido', 'caiu', 'outro')),
  observacao text check (observacao is null or length(observacao) <= 200),
  registrado_por text check (registrado_por is null or length(registrado_por) <= 60),   -- nome digitado na cozinha
  registrado_por_usuario uuid default auth.uid(),
  valor_custo numeric,                              -- soma dos itens COM custo (custo do momento)
  itens_sem_custo int not null default 0,           -- > 0: valor_custo está incompleto
  estornada_em timestamptz,
  estornada_por_usuario uuid,
  motivo_estorno text check (motivo_estorno is null or length(motivo_estorno) <= 200),
  created_at timestamptz not null default now(),
  check ((tipo_item = 'insumo' and insumo_id is not null and produto_id is null)
      or (tipo_item = 'produto' and produto_id is not null and insumo_id is null))
);
create index if not exists estoque_perdas_ocorrida on public.estoque_perdas (ocorrida_em desc);

-- Leitura: logado e autorizado (inclusive operador). Gravação só pelas funções abaixo,
-- para a perda e a baixa no estoque nunca ficarem desencontradas.
alter table public.estoque_perdas enable row level security;
drop policy if exists auth_select on public.estoque_perdas;
create policy auth_select on public.estoque_perdas for select to authenticated using (true);
drop policy if exists gos_somente_autorizados on public.estoque_perdas;
create policy gos_somente_autorizados on public.estoque_perdas as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.estoque_perdas from anon;
revoke insert, update, delete on public.estoque_perdas from authenticated;
grant select on public.estoque_perdas to authenticated;

-- p_tipo: 'insumo' (p_quantidade em unidade de USO: g, ml, un) ou 'produto' (unidades do produto pronto).
-- Produto pronto: explode pela ficha técnica (v_ficha_expandida, inclui sub-receitas).
-- Baixa no estoque como saida_perda, quantidade em unidade de USO (mesma convenção da saida_venda).
create or replace function public.fn_registrar_perda(
  p_tipo text, p_item uuid, p_quantidade numeric, p_motivo text,
  p_observacao text default null, p_responsavel text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_perda uuid; r record; v_saldo numeric; v_valor numeric := 0; v_sem int := 0; v_n int := 0; v_unid text;
  v_motivo_txt text;
begin
  if auth.uid() is not null and not seguranca.usuario_autorizado() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_tipo not in ('insumo', 'produto') then raise exception 'Tipo inválido'; end if;
  if p_motivo not in ('venceu', 'preparo', 'devolvido', 'caiu', 'outro') then raise exception 'Motivo inválido'; end if;
  if p_quantidade is null or p_quantidade <= 0 or p_quantidade > 1000000 then raise exception 'Quantidade inválida'; end if;
  v_motivo_txt := case p_motivo when 'venceu' then 'venceu/estragou' when 'preparo' then 'queimou/erro de preparo'
                  when 'devolvido' then 'pedido devolvido/refeito' when 'caiu' then 'caiu/derramou' else 'outro' end;

  if p_tipo = 'insumo' then
    select coalesce(unidade_uso, 'un') into v_unid from insumos where id = p_item and ativo;
    if v_unid is null then raise exception 'Insumo não encontrado'; end if;
  else
    if not exists (select 1 from produtos where id = p_item) then raise exception 'Produto não encontrado'; end if;
    if exists (select 1 from v_ficha_expandida where produto_id = p_item and tem_ciclo) then
      raise exception 'A ficha técnica deste produto tem um ciclo (um item usa ele mesmo). Corrija a ficha antes.';
    end if;
    if not exists (select 1 from v_ficha_expandida where produto_id = p_item) then
      raise exception 'Este produto não tem ficha técnica: não dá para saber o que foi perdido. Registre os insumos.';
    end if;
    v_unid := 'un';
  end if;

  insert into estoque_perdas (tipo_item, insumo_id, produto_id, quantidade, unidade, motivo, observacao, registrado_por)
  values (p_tipo, case when p_tipo = 'insumo' then p_item end, case when p_tipo = 'produto' then p_item end,
          p_quantidade, v_unid, p_motivo, nullif(left(trim(coalesce(p_observacao, '')), 200), ''),
          nullif(left(trim(coalesce(p_responsavel, '')), 60), ''))
  returning id into v_perda;

  for r in
    select i.id as insumo_id, l.qtd_uso,
           coalesce(nullif(i.fator_conversao, 0), 1) as fator,
           nullif(i.custo_unitario, 0) as custo
      from (select p_item as insumo_id, p_quantidade as qtd_uso where p_tipo = 'insumo'
            union all
            select fe.insumo_id, fe.quantidade * p_quantidade from v_ficha_expandida fe
             where p_tipo = 'produto' and fe.produto_id = p_item) l
      join insumos i on i.id = l.insumo_id
     where l.qtd_uso > 0
  loop
    v_n := v_n + 1;
    update insumos set estoque_atual = coalesce(estoque_atual, 0) - (r.qtd_uso / r.fator), updated_at = now()
     where id = r.insumo_id returning estoque_atual into v_saldo;
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
    values
      (r.insumo_id, 'saida_perda', -r.qtd_uso, v_saldo, v_perda, 'perda', 'Perda: ' || v_motivo_txt,
       coalesce(r.custo, 0), case when r.custo is not null then round(r.qtd_uso * r.custo, 4) end);
    if r.custo is null then v_sem := v_sem + 1; else v_valor := v_valor + r.qtd_uso * r.custo; end if;
  end loop;

  if v_n = 0 then raise exception 'Nenhum insumo para baixar'; end if;
  update estoque_perdas set valor_custo = round(v_valor, 4), itens_sem_custo = v_sem where id = v_perda;
  return jsonb_build_object('id', v_perda, 'itens', v_n, 'valor_custo', round(v_valor, 2), 'itens_sem_custo', v_sem);
end $$;

-- Estorno (lançamento errado): devolve ao estoque o que a perda baixou. Só gestor.
create or replace function public.fn_estornar_perda(p_perda uuid, p_motivo text)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; v_saldo numeric; v_n int := 0;
begin
  perform seguranca.exigir_gestor();
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Diga o motivo do estorno'; end if;
  perform 1 from estoque_perdas where id = p_perda and estornada_em is null for update;
  if not found then raise exception 'Perda não encontrada ou já estornada'; end if;
  for r in
    select m.insumo_id, m.quantidade, m.custo_unit_momento, m.valor_total, coalesce(nullif(i.fator_conversao, 0), 1) as fator
      from movimentacoes_estoque m join insumos i on i.id = m.insumo_id
     where m.referencia_tipo = 'perda' and m.referencia_id = p_perda and m.tipo = 'saida_perda'
  loop
    v_n := v_n + 1;
    update insumos set estoque_atual = coalesce(estoque_atual, 0) + (-r.quantidade / r.fator), updated_at = now()
     where id = r.insumo_id returning estoque_atual into v_saldo;
    -- saida_perda com sinal trocado: somas de perdas por período já descontam o estorno.
    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
    values (r.insumo_id, 'saida_perda', -r.quantidade, v_saldo, p_perda, 'perda_estorno',
            'Estorno de perda: ' || left(trim(p_motivo), 150), r.custo_unit_momento, -r.valor_total);
  end loop;
  update estoque_perdas set estornada_em = now(), estornada_por_usuario = auth.uid(), motivo_estorno = left(trim(p_motivo), 200)
   where id = p_perda;
  return v_n;
end $$;

revoke execute on function public.fn_registrar_perda(text, uuid, numeric, text, text, text) from public, anon;
revoke execute on function public.fn_estornar_perda(uuid, text) from public, anon;
grant execute on function public.fn_registrar_perda(text, uuid, numeric, text, text, text) to authenticated, service_role;
grant execute on function public.fn_estornar_perda(uuid, text) to authenticated, service_role;
