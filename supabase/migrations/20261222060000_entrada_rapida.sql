-- Entrada rápida no estoque: mercadoria que chegou SEM nota fiscal importada (cupom de mercado/atacado).
-- Usada pela tela Estoque → Entrada rápida (src/modules/estoque/EntradaRapida.tsx).
--
-- Unidades (convenção oficial em 20261222010000_corrige_gatilhos_estoque.sql):
--   p_itens[].quantidade ......... UNIDADE DE COMPRA (a mesma de insumos.estoque_atual)
--   p_itens[].valor_total ........ R$ pagos pela linha (null = sem valor: entra a quantidade, o custo não muda)
--   insumos.custo_unitario ....... R$ por UNIDADE DE USO → custo médio ponderado calculado em unidade de uso,
--                                  igual ao fn_entrada_nota_fiscal (saldo negativo conta como zero)
--   movimentacoes_estoque ........ tipo 'entrada', quantidade em unidade de COMPRA, custo_unit_momento por
--                                  unidade de USO, valor_total em R$, referencia_tipo 'entrada_rapida',
--                                  referencia_id = o lote (entradas_rapidas.id)
--   (As entradas antigas com referencia_tipo 'recibo_foto' gravaram custo por unidade de COMPRA; aqui não.)
--
-- Quem pode: qualquer usuário autorizado, inclusive operador da cozinha (é quem recebe a mercadoria).
-- Fica gravado quem lançou (conta logada + nome digitado).
--
-- Clique duplo / internet caindo no meio: o app gera um id (p_lote) por entrada. Se o mesmo lote chegar
-- de novo, nada é lançado outra vez e a função devolve o resumo do primeiro envio com "repetida": true.
--
-- Idempotente: CREATE ... IF NOT EXISTS / CREATE OR REPLACE. Não altera dados existentes.

-- ═══════════ 1. Lotes de entrada rápida ═══════════
create table if not exists public.entradas_rapidas (
  id uuid primary key,                         -- gerado pelo app (trava de envio duplicado)
  criada_em timestamptz not null default now(),
  criada_por_usuario uuid default auth.uid(),
  responsavel text,                            -- nome digitado (celular compartilhado na cozinha)
  fornecedor_id uuid references public.fornecedores(id) on delete set null,
  fornecedor text,                             -- nome do fornecedor (da lista ou digitado)
  observacao text,                             -- ex.: "cupom 123"
  itens int not null default 0,
  itens_sem_valor int not null default 0,
  valor_total numeric not null default 0
);
create index if not exists idx_entradas_rapidas_data on public.entradas_rapidas (criada_em desc);

alter table public.entradas_rapidas enable row level security;
drop policy if exists entradas_rapidas_leitura on public.entradas_rapidas;
create policy entradas_rapidas_leitura on public.entradas_rapidas for select to authenticated
  using ((select seguranca.usuario_autorizado()));
revoke all on public.entradas_rapidas from anon, public;
revoke insert, update, delete on public.entradas_rapidas from authenticated;
grant select on public.entradas_rapidas to authenticated;
grant all on public.entradas_rapidas to service_role;

-- ═══════════ 2. Dar entrada ═══════════
-- p_itens: [{"insumo_id": "...", "quantidade": 2, "valor_total": 59.80}]   (valor_total null/ausente = sem valor)
create or replace function public.fn_entrada_rapida(
  p_lote uuid,
  p_itens jsonb,
  p_fornecedor text default null,
  p_observacao text default null,
  p_fornecedor_id uuid default null,
  p_responsavel text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ant record;
  it jsonb;
  v_qtd numeric;          -- unidade de COMPRA
  v_valor numeric;        -- R$ da linha (null = sem valor)
  v_saldo numeric;        -- estoque_atual antes (COMPRA)
  v_custo numeric;        -- custo_unitario antes (R$ por USO)
  v_fator numeric;        -- uso por compra
  v_qtd_uso numeric;
  v_saldo_uso numeric;
  v_vu numeric;           -- R$ por unidade de USO nesta compra
  v_novo numeric;
  v_saldo_apos numeric;
  v_nome text;
  v_obs text;
  v_forn text;
  v_n int := 0;
  v_sem int := 0;
  v_total numeric := 0;
  v_linhas jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not seguranca.usuario_autorizado() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_lote is null then raise exception 'Lote obrigatório'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhum item para dar entrada';
  end if;
  if jsonb_array_length(p_itens) > 200 then raise exception 'Itens demais numa entrada só (máximo 200)'; end if;

  v_forn := nullif(left(trim(coalesce(p_fornecedor, '')), 120), '');
  if p_fornecedor_id is not null then
    select coalesce(v_forn, nome) into v_forn from fornecedores where id = p_fornecedor_id;
    if not found then raise exception 'Fornecedor não encontrado'; end if;
  end if;

  -- Trava de envio duplicado: o segundo envio do mesmo lote espera o primeiro terminar e cai aqui.
  insert into entradas_rapidas (id, responsavel, fornecedor_id, fornecedor, observacao)
  values (p_lote, nullif(left(trim(coalesce(p_responsavel, '')), 60), ''), p_fornecedor_id, v_forn,
          nullif(left(trim(coalesce(p_observacao, '')), 200), ''))
  on conflict (id) do nothing;
  if not found then
    select * into v_ant from entradas_rapidas where id = p_lote;
    return jsonb_build_object('lote', p_lote, 'repetida', true, 'itens', v_ant.itens,
                              'itens_sem_valor', v_ant.itens_sem_valor, 'valor_total', round(v_ant.valor_total, 2),
                              'linhas', '[]'::jsonb);
  end if;

  v_obs := left('Entrada rápida' || coalesce(' · ' || v_forn, '')
                || coalesce(' · ' || nullif(trim(coalesce(p_observacao, '')), ''), ''), 250);

  for it in select value from jsonb_array_elements(p_itens)
  loop
    if jsonb_typeof(it) <> 'object' or coalesce(it->>'insumo_id', '') = '' then
      raise exception 'Item sem insumo';
    end if;
    begin
      v_qtd := (it->>'quantidade')::numeric;
      v_valor := nullif(it->>'valor_total', '')::numeric;
    exception when others then
      raise exception 'Número inválido no item %', it->>'insumo_id';
    end;
    if v_qtd is null or v_qtd <= 0 or v_qtd > 100000 then
      raise exception 'Quantidade inválida (precisa ser maior que zero e até 100.000)';
    end if;
    if v_valor is not null and (v_valor < 0 or v_valor > 1000000) then
      raise exception 'Valor inválido (de R$ 0 a R$ 1.000.000 por linha)';
    end if;
    if v_valor = 0 then v_valor := null; end if;   -- zero = "não sei o valor": não derruba o custo

    select nome, coalesce(estoque_atual, 0), coalesce(custo_unitario, 0), coalesce(nullif(fator_conversao, 0), 1)
      into v_nome, v_saldo, v_custo, v_fator
      from insumos where id = (it->>'insumo_id')::uuid and coalesce(ativo, true)
      for update;
    if not found then raise exception 'Insumo não encontrado ou inativo: %', it->>'insumo_id'; end if;

    v_qtd_uso := v_qtd * v_fator;
    v_vu := case when v_valor is not null then v_valor / v_qtd_uso end;
    v_saldo_uso := greatest(v_saldo, 0) * v_fator;
    if v_vu is null then
      v_novo := v_custo;                                  -- sem valor: não mexe no custo
    elsif v_saldo_uso > 0 and v_custo > 0 then
      v_novo := (v_saldo_uso * v_custo + v_qtd_uso * v_vu) / (v_saldo_uso + v_qtd_uso);
    else
      v_novo := v_vu;
    end if;
    v_novo := round(v_novo, 6);

    if v_vu is not null then
      insert into historico_precos (insumo_id, preco_anterior, preco_novo, variacao_pct, fonte)
      values ((it->>'insumo_id')::uuid, v_custo, v_novo,
              case when v_custo > 0 then round(((v_novo - v_custo) / v_custo) * 100, 2) else 0 end,
              'entrada_rapida');
    end if;

    update insumos
       set custo_unitario = v_novo,
           estoque_atual  = v_saldo + v_qtd,
           updated_at = now()
     where id = (it->>'insumo_id')::uuid
     returning estoque_atual into v_saldo_apos;

    insert into movimentacoes_estoque
      (insumo_id, tipo, quantidade, saldo_apos, referencia_id, referencia_tipo, observacao, custo_unit_momento, valor_total)
    values
      ((it->>'insumo_id')::uuid, 'entrada', round(v_qtd, 6), v_saldo_apos, p_lote, 'entrada_rapida',
       case when v_vu is null then v_obs || ' · sem valor' else v_obs end,
       case when v_vu is not null then round(v_vu, 6) else nullif(v_custo, 0) end,
       case when v_valor is not null then round(v_valor, 4) end);

    v_n := v_n + 1;
    if v_valor is null then v_sem := v_sem + 1; else v_total := v_total + v_valor; end if;
    v_linhas := v_linhas || jsonb_build_object('insumo_id', it->>'insumo_id', 'nome', v_nome,
      'quantidade', v_qtd, 'saldo_apos', v_saldo_apos, 'custo_anterior', v_custo, 'custo_novo', v_novo);
  end loop;

  update entradas_rapidas set itens = v_n, itens_sem_valor = v_sem, valor_total = round(v_total, 4) where id = p_lote;
  return jsonb_build_object('lote', p_lote, 'repetida', false, 'itens', v_n, 'itens_sem_valor', v_sem,
                            'valor_total', round(v_total, 2), 'linhas', v_linhas);
end $$;

revoke execute on function public.fn_entrada_rapida(uuid, jsonb, text, text, uuid, text) from public, anon;
grant execute on function public.fn_entrada_rapida(uuid, jsonb, text, text, uuid, text) to authenticated, service_role;

comment on table public.entradas_rapidas is 'Entradas no estoque sem nota fiscal (cupom de mercado/atacado). Itens em movimentacoes_estoque com referencia_tipo = entrada_rapida e referencia_id = id.';
comment on function public.fn_entrada_rapida(uuid, jsonb, text, text, uuid, text) is
  'Entrada rápida: quantidade em unidade de COMPRA, valor_total em R$ (null = sem valor). Custo médio ponderado por unidade de USO. Lote repetido não lança de novo.';
