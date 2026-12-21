-- Entregas (motoboys) e fechamento de caixa do dia.
-- Usado pelos módulos src/modules/entregas e src/modules/caixa.
--
-- Quem pode o quê:
--   * Cozinha/balcão (operador): registra quem entregou cada pedido, sangrias/suprimentos e a contagem do caixa.
--     NÃO vê regras de pagamento, valores a pagar, extrato nem o "esperado" do caixa (contagem às cegas).
--   * Gestor: tudo, inclusive gerar o pagamento (contas_a_pagar origem 'entregas' + pagamentos_equipe),
--     que é baixado sozinho pelo extrato (fn_baixar_contas_pelo_extrato).
--
-- Entregadores = colaboradores com vínculo 'motoboy' (já existe). Empresa de entrega também entra como
-- colaborador 'motoboy' (nome da empresa), para o Pix casar no extrato.

-- ═══════════ Configuração das entregas (linha única) ═══════════
create table if not exists public.entregas_config (
  id int primary key default 1 check (id = 1),
  loja_lat numeric check (loja_lat is null or loja_lat between -90 and 90),     -- local da loja, para a distância em linha reta
  loja_lng numeric check (loja_lng is null or loja_lng between -180 and 180),
  updated_at timestamptz not null default now()
);

-- ═══════════ Regra de pagamento por entregador ═══════════
-- modo: 'fixo'   = valor_entrega por entrega
--       'km'     = valor pela faixa de distância (faixas_km: [{"ate_km":3,"valor":6}, ...]); acima da última = valor_padrao
--       'bairro' = valor pelo bairro (bairros: [{"bairro":"Centro","valor":6}, ...]); bairro fora da lista = valor_padrao
-- diaria: valor fixo por dia trabalhado (dia com pelo menos uma entrega), somado ao valor das entregas. 0 = sem diária.
create table if not exists public.entregas_regras (
  id uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  modo text not null default 'fixo' check (modo in ('fixo','km','bairro')),
  diaria numeric not null default 0 check (diaria >= 0 and diaria <= 2000),
  valor_entrega numeric check (valor_entrega is null or (valor_entrega >= 0 and valor_entrega <= 500)),
  valor_padrao numeric check (valor_padrao is null or (valor_padrao >= 0 and valor_padrao <= 500)),
  faixas_km jsonb not null default '[]'::jsonb check (jsonb_typeof(faixas_km) = 'array'),
  bairros jsonb not null default '[]'::jsonb check (jsonb_typeof(bairros) = 'array'),
  vigente_desde date not null default current_date,
  observacao text check (observacao is null or length(observacao) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (colaborador_id, vigente_desde)
);

-- ═══════════ Entregas feitas (uma linha por pedido entregue) ═══════════
create table if not exists public.entregas (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  numero_pedido text check (numero_pedido is null or length(numero_pedido) <= 80),  -- = pedidos.numero_pedido / anotaai_eventos.pedido_ref; vazio = entrega avulsa
  canal text check (canal is null or canal in ('ifood','anotaai','whatsapp','balcao','outro')),
  quem_entregou text not null default 'loja' check (quem_entregou in ('loja','plataforma')),  -- plataforma = entregador do iFood
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  bairro text check (bairro is null or length(bairro) <= 80),
  distancia_km numeric check (distancia_km is null or (distancia_km >= 0 and distancia_km <= 200)),
  taxa_cobrada numeric check (taxa_cobrada is null or (taxa_cobrada >= 0 and taxa_cobrada <= 500)),  -- taxa de entrega paga pelo cliente
  valor_pago numeric check (valor_pago is null or valor_pago >= 0),          -- gravado quando o pagamento é gerado
  pagamento_id uuid references public.pagamentos_equipe(id) on delete set null,
  observacao text check (observacao is null or length(observacao) <= 200),
  registrado_por text check (registrado_por is null or length(registrado_por) <= 60),
  registrado_por_usuario uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (quem_entregou = 'plataforma' or colaborador_id is not null)
);
create unique index if not exists entregas_pedido_uk on public.entregas (numero_pedido) where numero_pedido is not null;
create index if not exists entregas_data on public.entregas (data);
create index if not exists entregas_colab_data on public.entregas (colaborador_id, data);

-- ═══════════ Caixa do dia ═══════════
create table if not exists public.caixa_fechamentos (
  id uuid primary key default gen_random_uuid(),
  data date not null unique,
  troco_inicial numeric check (troco_inicial is null or (troco_inicial >= 0 and troco_inicial <= 100000)),
  dinheiro_contado numeric check (dinheiro_contado is null or (dinheiro_contado >= 0 and dinheiro_contado <= 100000)),
  status text not null default 'aberto' check (status in ('aberto','fechado')),
  aberto_por text check (aberto_por is null or length(aberto_por) <= 60),
  fechado_por text check (fechado_por is null or length(fechado_por) <= 60),
  fechado_por_usuario uuid,
  fechado_em timestamptz,
  observacao text check (observacao is null or length(observacao) <= 300),
  -- Conferência do gestor (o operador não grava estes campos; ver gatilho abaixo)
  conferido_por text check (conferido_por is null or length(conferido_por) <= 60),
  conferido_em timestamptz,
  nota_gestor text check (nota_gestor is null or length(nota_gestor) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.caixa_movimentos (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  tipo text not null check (tipo in ('sangria','suprimento')),     -- sangria = tirou dinheiro da gaveta; suprimento = colocou
  valor numeric not null check (valor > 0 and valor <= 100000),
  motivo text check (motivo is null or length(motivo) <= 120),     -- ex.: "pagamento motoboy", "depósito", "troco extra"
  registrado_por text check (registrado_por is null or length(registrado_por) <= 60),
  registrado_por_usuario uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists caixa_movimentos_data on public.caixa_movimentos (data);

-- ═══════════ Travas para o operador ═══════════
-- Operador não altera nem apaga entrega que já entrou em pagamento, nem grava valor_pago/pagamento_id.
create or replace function public.fn_trg_entregas_trava()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.gos_is_operador() then
    if tg_op in ('UPDATE','DELETE') and old.pagamento_id is not null then
      raise exception 'Esta entrega já foi paga. Peça ao gestor para corrigir.' using errcode = '42501';
    end if;
    if tg_op in ('INSERT','UPDATE') and (new.pagamento_id is not null or new.valor_pago is not null) then
      raise exception 'Só o gestor registra pagamento de entrega.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists entregas_trava on public.entregas;
create trigger entregas_trava before insert or update or delete on public.entregas
  for each row execute function public.fn_trg_entregas_trava();

-- Operador não mexe em caixa já fechado, nem nos campos de conferência do gestor.
create or replace function public.fn_trg_caixa_trava()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.gos_is_operador() then
    if tg_op in ('UPDATE','DELETE') and old.status = 'fechado' then
      raise exception 'Caixa já fechado. Peça ao gestor para reabrir.' using errcode = '42501';
    end if;
    if tg_op in ('INSERT','UPDATE') and (new.conferido_por is not null or new.conferido_em is not null or new.nota_gestor is not null) then
      raise exception 'Só o gestor confere o caixa.' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  new.updated_at := now();
  if new.status = 'fechado' and (tg_op = 'INSERT' or old.status is distinct from 'fechado') then
    new.fechado_em := now();
    new.fechado_por_usuario := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists caixa_trava on public.caixa_fechamentos;
create trigger caixa_trava before insert or update or delete on public.caixa_fechamentos
  for each row execute function public.fn_trg_caixa_trava();

-- Sangria/suprimento de um dia já fechado: só o gestor.
create or replace function public.fn_trg_caixa_mov_trava()
returns trigger language plpgsql security definer set search_path = public as $$
declare d date;
begin
  d := case when tg_op = 'DELETE' then old.data else new.data end;
  if public.gos_is_operador() and exists (select 1 from caixa_fechamentos f where f.data = d and f.status = 'fechado') then
    raise exception 'Caixa deste dia já fechado. Peça ao gestor.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists caixa_mov_trava on public.caixa_movimentos;
create trigger caixa_mov_trava before insert or update or delete on public.caixa_movimentos
  for each row execute function public.fn_trg_caixa_mov_trava();

-- ═══════════ RLS ═══════════
-- Cozinha/balcão (operador) usa: entregas, caixa_fechamentos, caixa_movimentos.
do $$ declare t text; begin
  foreach t in array array['entregas','caixa_fechamentos','caixa_movimentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_somente_autorizados on public.%I', t);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated
                    using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
-- Só gestor: regras de pagamento e configuração.
do $$ declare t text; begin
  foreach t in array array['entregas_regras','entregas_config'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_block_operador on public.%I', t);
    execute format('create policy gos_block_operador on public.%I as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador())', t);
    execute format('drop policy if exists gos_somente_autorizados on public.%I', t);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated
                    using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- ═══════════ Funções para a cozinha (sem expor dados do cliente) ═══════════
-- Nomes dos entregadores ativos (colaboradores é bloqueado para o operador; aqui só id e nome).
create or replace function public.fn_entregadores()
returns table (id uuid, nome text)
language plpgsql stable security definer set search_path = public, seguranca as $$
begin
  if not seguranca.usuario_autorizado() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  return query
    select c.id, c.nome from colaboradores c
    where c.ativo and (c.vinculo = 'motoboy' or c.funcao ilike '%motoboy%' or c.funcao ilike '%entreg%')
    order by c.nome;
end $$;
revoke execute on function public.fn_entregadores() from public, anon;
grant execute on function public.fn_entregadores() to authenticated, service_role;

-- Pedidos com entrega de um dia (fuso de São Paulo): número, canal, hora, BAIRRO, taxa cobrada e distância em
-- linha reta até a loja (se a loja tiver localização cadastrada). Nada de nome, telefone, rua ou coordenada do cliente.
create or replace function public.fn_entregas_pedidos_do_dia(p_data date)
returns table (numero_pedido text, canal text, criado_em timestamptz, bairro text, taxa_entrega numeric, distancia_km numeric)
language plpgsql stable security definer set search_path = public, seguranca as $$
declare lat0 numeric; lng0 numeric;
begin
  if not seguranca.usuario_autorizado() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  select c.loja_lat, c.loja_lng into lat0, lng0 from entregas_config c where c.id = 1;
  return query
    with ev as (
      select distinct on (e.pedido_ref) e.pedido_ref, e.payload
      from anotaai_eventos e
      where e.tipo = 'DELIVERY' and e.pedido_ref is not null
        and (e.payload->>'createdAt') is not null
        and ((e.payload->>'createdAt')::timestamptz at time zone 'America/Sao_Paulo')::date = p_data
      order by e.pedido_ref, e.recebido_em desc
    )
    select ev.pedido_ref,
           coalesce(nullif(ev.payload->>'salesChannel', ''), 'outro'),
           (ev.payload->>'createdAt')::timestamptz,
           nullif(trim(ev.payload->'deliveryAddress'->>'neighborhood'), ''),
           case when jsonb_typeof(ev.payload->'deliveryFee') = 'number' then (ev.payload->>'deliveryFee')::numeric end,
           case when lat0 is not null and lng0 is not null
                 and jsonb_typeof(ev.payload->'deliveryAddress'->'coordinates'->'latitude') = 'number'
                 and jsonb_typeof(ev.payload->'deliveryAddress'->'coordinates'->'longitude') = 'number'
                then round((6371 * 2 * asin(sqrt(
                       power(sin(radians(((ev.payload->'deliveryAddress'->'coordinates'->>'latitude')::numeric - lat0)::double precision) / 2), 2)
                     + cos(radians(lat0::double precision)) * cos(radians((ev.payload->'deliveryAddress'->'coordinates'->>'latitude')::double precision))
                     * power(sin(radians(((ev.payload->'deliveryAddress'->'coordinates'->>'longitude')::numeric - lng0)::double precision) / 2), 2)
                   )))::numeric, 1)
           end
    from ev
    order by 3;
end $$;
revoke execute on function public.fn_entregas_pedidos_do_dia(date) from public, anon;
grant execute on function public.fn_entregas_pedidos_do_dia(date) to authenticated, service_role;

-- Tempo real: a tela de entregas e o caixa atualizam sozinhos em mais de um aparelho.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.entregas; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.caixa_movimentos; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.caixa_fechamentos; exception when duplicate_object then null; end;
  end if;
end $$;
