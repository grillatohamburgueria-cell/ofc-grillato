-- Compras: pedidos de compra e recebimento de mercadoria (módulo src/modules/compras).
-- O que JÁ existia e é reaproveitado (não recriado aqui):
--   fornecedores, nf_entrada / nf_entrada_item (notas importadas), depara_nf_insumo (item da nota → insumo,
--   usado por match_depara_nf nas funções de importação), historico_precos, contas_a_pagar.nf_entrada_id.
-- O que falta e entra aqui:
--   1. pedidos_compra + itens_pedido_compra (gestor cria; cozinha só lê para conferir a entrega)
--   2. recebimentos_compra + recebimentos_compra_itens (cozinha registra a conferência da entrega)
--   3. fn_registrar_recebimento: grava a conferência e atualiza o pedido numa transação só
--   4. commit_nf_entrada: item marcado como "ignorado" não trava mais a entrada da nota no estoque,
--      e item sem quantidade convertida passa a travar (antes zerava o saldo do insumo).
-- Tabelas listas_compras / itens_lista_compras (antigas, vazias, sem fornecedor) ficam como estão.

-- ═══════════ 1. Pedidos de compra ═══════════
create table if not exists public.pedidos_compra (
  id uuid primary key default gen_random_uuid(),
  fornecedor_id uuid references public.fornecedores(id) on delete set null,
  status text not null default 'rascunho'
    check (status in ('rascunho','enviado','recebido_parcial','recebido','cancelado')),
  data_pedido date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  previsao_entrega date,
  observacoes text check (observacoes is null or length(observacoes) <= 500),
  texto_enviado text check (texto_enviado is null or length(texto_enviado) <= 4000),
  enviado_em timestamptz,
  nf_entrada_id uuid references public.nf_entrada(id) on delete set null,
  criado_por uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pedidos_compra_status on public.pedidos_compra (status, data_pedido desc);

create table if not exists public.itens_pedido_compra (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos_compra(id) on delete cascade,
  insumo_id uuid references public.insumos(id),
  descricao text not null check (length(trim(descricao)) between 1 and 200),
  quantidade numeric not null check (quantidade > 0),
  unidade text check (unidade is null or length(unidade) <= 20),
  quantidade_uso numeric check (quantidade_uso is null or quantidade_uso >= 0),     -- em unidade de uso do insumo
  preco_estimado numeric check (preco_estimado is null or preco_estimado >= 0),     -- por unidade do pedido
  quantidade_recebida numeric check (quantidade_recebida is null or quantidade_recebida >= 0),
  ordem int not null default 0
);
create index if not exists itens_pedido_compra_pedido on public.itens_pedido_compra (pedido_id);

-- ═══════════ 2. Recebimento (conferência na porta) ═══════════
create table if not exists public.recebimentos_compra (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid references public.pedidos_compra(id),
  nf_entrada_id uuid references public.nf_entrada(id),
  recebido_por text not null check (length(trim(recebido_por)) between 1 and 60),   -- nome digitado na cozinha
  recebido_por_usuario uuid default auth.uid(),                                       -- conta logada
  recebido_em timestamptz not null default now(),
  status text not null check (status in ('ok','com_divergencia','recusado')),
  observacoes text check (observacoes is null or length(observacoes) <= 500),
  check (pedido_id is not null or nf_entrada_id is not null)
);
create index if not exists recebimentos_compra_pedido on public.recebimentos_compra (pedido_id);
create index if not exists recebimentos_compra_nf on public.recebimentos_compra (nf_entrada_id);

create table if not exists public.recebimentos_compra_itens (
  id uuid primary key default gen_random_uuid(),
  recebimento_id uuid not null references public.recebimentos_compra(id) on delete cascade,
  item_pedido_id uuid references public.itens_pedido_compra(id) on delete set null,
  nf_item_id uuid references public.nf_entrada_item(id) on delete set null,
  insumo_id uuid references public.insumos(id),
  descricao text not null check (length(trim(descricao)) between 1 and 300),
  conservacao text not null default 'ambiente' check (conservacao in ('ambiente','refrigerado','congelado')),
  quantidade_esperada numeric,
  quantidade_recebida numeric check (quantidade_recebida is null or quantidade_recebida >= 0),
  unidade text check (unidade is null or length(unidade) <= 20),
  temperatura numeric check (temperatura is null or temperatura between -40 and 60),
  validade date,
  embalagem_ok boolean not null default true,
  divergencia text check (divergencia is null or length(divergencia) <= 300)
);
create index if not exists recebimentos_compra_itens_rec on public.recebimentos_compra_itens (recebimento_id);

-- ═══════════ RLS ═══════════
-- Todas: só usuário logado E autorizado (gos_somente_autorizados), como as demais tabelas.
-- Pedidos: a cozinha (operador) LÊ, para conferir a entrega; só o gestor cria/altera/apaga.
-- Recebimentos: a cozinha lê e registra; só o gestor altera/apaga.
do $$ declare t text; begin
  foreach t in array array['pedidos_compra','itens_pedido_compra','recebimentos_compra','recebimentos_compra_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_somente_autorizados on public.%I', t);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated
                    using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))', t);
    execute format('drop policy if exists gos_operador_nao_altera on public.%I', t);
    execute format('create policy gos_operador_nao_altera on public.%I as restrictive for update to authenticated
                    using (not gos_is_operador()) with check (not gos_is_operador())', t);
    execute format('drop policy if exists gos_operador_nao_apaga on public.%I', t);
    execute format('create policy gos_operador_nao_apaga on public.%I as restrictive for delete to authenticated
                    using (not gos_is_operador())', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
  foreach t in array array['pedidos_compra','itens_pedido_compra'] loop
    execute format('drop policy if exists gos_operador_nao_cria on public.%I', t);
    execute format('create policy gos_operador_nao_cria on public.%I as restrictive for insert to authenticated
                    with check (not gos_is_operador())', t);
  end loop;
end $$;

-- ═══════════ 3. Registrar recebimento ═══════════
-- p_itens: [{ item_pedido_id, nf_item_id, insumo_id, descricao, conservacao, quantidade_esperada,
--             quantidade_recebida, unidade, temperatura, validade, embalagem_ok, divergencia }]
-- Atualiza a quantidade recebida dos itens do pedido e o status (recebido / recebido_parcial).
-- Não mexe no estoque: a entrada no estoque continua vindo da nota (commit_nf_entrada).
create or replace function public.fn_registrar_recebimento(
  p_pedido uuid, p_nf uuid, p_recebido_por text, p_status text, p_observacoes text, p_itens jsonb
) returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare v_id uuid; it jsonb; v_pend int;
begin
  if auth.uid() is null or not seguranca.usuario_autorizado() then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
  if p_pedido is null and p_nf is null then raise exception 'Informe o pedido ou a nota'; end if;
  if coalesce(trim(p_recebido_por), '') = '' then raise exception 'Informe quem recebeu'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhum item conferido';
  end if;
  if p_pedido is not null and not exists (select 1 from pedidos_compra where id = p_pedido and status in ('enviado','recebido_parcial','rascunho')) then
    raise exception 'Pedido não encontrado ou já fechado';
  end if;

  insert into recebimentos_compra (pedido_id, nf_entrada_id, recebido_por, status, observacoes)
  values (p_pedido, p_nf, left(trim(p_recebido_por), 60), p_status, nullif(left(trim(coalesce(p_observacoes, '')), 500), ''))
  returning id into v_id;

  for it in select * from jsonb_array_elements(p_itens) loop
    insert into recebimentos_compra_itens (recebimento_id, item_pedido_id, nf_item_id, insumo_id, descricao, conservacao,
      quantidade_esperada, quantidade_recebida, unidade, temperatura, validade, embalagem_ok, divergencia)
    values (v_id, nullif(it->>'item_pedido_id', '')::uuid, nullif(it->>'nf_item_id', '')::uuid, nullif(it->>'insumo_id', '')::uuid,
      left(coalesce(nullif(trim(it->>'descricao'), ''), 'Item'), 300), coalesce(nullif(it->>'conservacao', ''), 'ambiente'),
      nullif(it->>'quantidade_esperada', '')::numeric, nullif(it->>'quantidade_recebida', '')::numeric, left(nullif(it->>'unidade', ''), 20),
      nullif(it->>'temperatura', '')::numeric, nullif(it->>'validade', '')::date, coalesce((it->>'embalagem_ok')::boolean, true),
      nullif(left(trim(coalesce(it->>'divergencia', '')), 300), ''));

    if p_pedido is not null and p_status <> 'recusado' and nullif(it->>'item_pedido_id', '') is not null then
      update itens_pedido_compra
         set quantidade_recebida = coalesce(quantidade_recebida, 0) + coalesce(nullif(it->>'quantidade_recebida', '')::numeric, 0)
       where id = (it->>'item_pedido_id')::uuid and pedido_id = p_pedido;
    end if;
  end loop;

  if p_pedido is not null and p_status <> 'recusado' then
    select count(*) into v_pend from itens_pedido_compra
     where pedido_id = p_pedido and coalesce(quantidade_recebida, 0) < quantidade;
    update pedidos_compra
       set status = case when v_pend = 0 then 'recebido' else 'recebido_parcial' end,
           nf_entrada_id = coalesce(nf_entrada_id, p_nf),
           updated_at = now()
     where id = p_pedido;
  end if;
  return v_id;
end $$;
revoke all on function public.fn_registrar_recebimento(uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.fn_registrar_recebimento(uuid, uuid, text, text, text, jsonb) to authenticated;

-- ═══════════ 4. Entrada da nota no estoque ═══════════
-- Igual à versão anterior, com duas correções:
--   - item "ignorado" (ex.: frete, brinde, equipamento) não trava mais a nota e não entra no estoque;
--   - item sem quantidade convertida trava (antes gerava saldo nulo no insumo pelo gatilho de entrada).
create or replace function public.commit_nf_entrada(p_id uuid)
returns uuid
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_nota uuid;
  v_pend int;
  v_validos int;
  e      record;
begin
  select count(*) filter (where insumo_id is null or coalesce(qtd_convertida, 0) <= 0),
         count(*)
    into v_pend, v_validos
    from nf_entrada_item
   where nf_entrada_id = p_id and coalesce(status_match, '') <> 'ignorado';
  if v_pend > 0 or v_validos = 0 then return null; end if;

  select nota_fiscal_id into v_nota from nf_entrada where id = p_id;
  if v_nota is not null then return v_nota; end if;

  insert into notas_fiscais (numero_nf, fornecedor_id, data_emissao, valor_total,
                             chave_acesso, xml_raw, origem, status)
  select numero_nf, fornecedor_id, data_emissao, valor_total,
         chave_acesso, xml_raw, 'dfe', 'processada'
  from nf_entrada where id = p_id
  returning id into v_nota;

  for e in select * from nf_entrada_item
            where nf_entrada_id = p_id and coalesce(status_match, '') <> 'ignorado' loop
    insert into itens_nota_fiscal (nota_fiscal_id, insumo_id, quantidade,
                                   valor_unitario, valor_total)
    values (v_nota, e.insumo_id, e.qtd_convertida,
            case when e.qtd_convertida > 0
                 then e.valor_total / e.qtd_convertida
                 else coalesce(e.valor_unitario,0) end,
            e.valor_total);
  end loop;

  update nf_entrada set status='commitada', committed_at=now(), nota_fiscal_id=v_nota
   where id = p_id;
  return v_nota;
end; $function$;
