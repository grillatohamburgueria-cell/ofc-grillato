-- ═══════════ Boletos / contas a pagar ═══════════
alter table public.contas_a_pagar
  add column if not exists linha_digitavel text,
  add column if not exists origem text,                 -- manual | boleto_foto | boleto_pdf | linha_digitavel | nf | fixo | equipe
  add column if not exists plano_custo_id uuid references public.plano_custos_fixos(id) on delete set null,
  add column if not exists extrato_id uuid references public.extrato_bancario(id) on delete set null,
  add column if not exists colaborador_id uuid,
  add column if not exists pago_automaticamente boolean not null default false;
create unique index if not exists contas_a_pagar_linha_digitavel_uk on public.contas_a_pagar (linha_digitavel) where linha_digitavel is not null;
create unique index if not exists contas_a_pagar_plano_mes_uk on public.contas_a_pagar (plano_custo_id, data_vencimento) where plano_custo_id is not null;
create index if not exists contas_a_pagar_venc on public.contas_a_pagar (status, data_vencimento);

-- ═══════════ Equipe ═══════════
create table if not exists public.colaboradores (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  funcao text,                                        -- chapeiro, atendente, motoboy, diarista...
  vinculo text not null default 'diarista' check (vinculo in ('mensal','diarista','freelancer','motoboy')),
  valor_diaria numeric,                               -- para diarista/freelancer/motoboy
  salario_mensal numeric,                             -- para mensal
  dia_pagamento int check (dia_pagamento between 1 and 31),
  pagamento_frequencia text not null default 'semanal' check (pagamento_frequencia in ('diario','semanal','quinzenal','mensal')),
  chave_pix text,
  telefone text,
  cor text,
  ativo boolean not null default true,
  observacoes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.escala (
  id uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  data date not null,
  turno text not null default 'noite' check (turno in ('almoco','tarde','noite','integral')),
  hora_inicio time,
  hora_fim time,
  status text not null default 'previsto' check (status in ('previsto','presente','falta','folga','ferias','atestado')),
  valor numeric,                                      -- valor do dia; vazio = valor_diaria do colaborador
  pagamento_id uuid,
  observacao text,
  created_at timestamptz not null default now(),
  unique (colaborador_id, data, turno)
);
create index if not exists escala_data on public.escala (data);

create table if not exists public.pagamentos_equipe (
  id uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  periodo_ini date not null,
  periodo_fim date not null,
  valor numeric not null,
  data_prevista date not null,
  data_pagamento date,
  status text not null default 'aberto' check (status in ('aberto','pago','cancelado')),
  conta_a_pagar_id uuid references public.contas_a_pagar(id) on delete set null,
  extrato_id uuid references public.extrato_bancario(id) on delete set null,
  observacao text,
  created_at timestamptz not null default now()
);
alter table public.escala drop constraint if exists escala_pagamento_fk;
alter table public.escala add constraint escala_pagamento_fk foreign key (pagamento_id) references public.pagamentos_equipe(id) on delete set null;
alter table public.contas_a_pagar drop constraint if exists contas_a_pagar_colaborador_fk;
alter table public.contas_a_pagar add constraint contas_a_pagar_colaborador_fk foreign key (colaborador_id) references public.colaboradores(id) on delete set null;
alter table public.plano_custos_fixos add column if not exists colaborador_id uuid references public.colaboradores(id) on delete set null;

-- RLS no padrão do sistema: logado lê e grava; operador bloqueado.
do $$ declare t text; begin
  foreach t in array array['colaboradores','escala','pagamentos_equipe'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_block_operador on public.%I', t);
    execute format('create policy gos_block_operador on public.%I as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador())', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ═══════════ Contas fixas do mês ═══════════
-- Gera as contas a pagar do plano de custos fixos para o mês (não duplica). Itens de equipe ficam com o módulo de equipe.
create or replace function public.fn_gerar_contas_fixas(p_mes date default date_trunc('month', current_date)::date)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with novos as (
    insert into contas_a_pagar (descricao, categoria, valor, data_emissao, data_vencimento, status, forma_pagamento, origem, plano_custo_id, observacoes)
    select p.nome, 'Custo fixo', p.valor, date_trunc('month', p_mes)::date,
           least(date_trunc('month', p_mes)::date + (coalesce(p.dia_vencimento, 10) - 1), (date_trunc('month', p_mes) + interval '1 month - 1 day')::date),
           'aberto', p.forma_pagamento, 'fixo', p.id, 'Gerada automaticamente pelo plano de custos fixos'
    from plano_custos_fixos p
    where p.ativo and p.colaborador_id is null
      and not exists (select 1 from contas_a_pagar c where c.plano_custo_id = p.id and date_trunc('month', c.data_vencimento) = date_trunc('month', p_mes))
    returning 1
  ) select count(*) into n from novos;
  return n;
end $$;
revoke execute on function public.fn_gerar_contas_fixas(date) from public, anon;
grant execute on function public.fn_gerar_contas_fixas(date) to authenticated, service_role;

-- ═══════════ Baixa automática pelo extrato ═══════════
-- Conta em aberto + saída no extrato com o mesmo valor (até R$ 0,05) entre 5 dias antes e 10 dias depois do vencimento
-- = paga. Usa cada movimentação do extrato uma vez só. Vale para contas da empresa e boletos pagos pela conta pessoal.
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
  return n;
end $$;
revoke execute on function public.fn_baixar_contas_pelo_extrato() from public, anon;
grant execute on function public.fn_baixar_contas_pelo_extrato() to authenticated, service_role;

-- Roda depois de cada importação de extrato (junto com a classificação).
create or replace function public.fn_trg_classificar_extrato()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.fn_classificar_extrato();
  perform public.fn_baixar_contas_pelo_extrato();
  return null;
end $$;

-- Atraso: conta aberta com vencimento passado aparece como atrasada.
create or replace function public.fn_marcar_atrasadas()
returns int language sql security definer set search_path = public as $$
  with u as (update contas_a_pagar set status = 'atrasado', updated_at = now()
             where status = 'aberto' and data_vencimento < (now() at time zone 'America/Sao_Paulo')::date returning 1)
  select count(*)::int from u;
$$;
revoke execute on function public.fn_marcar_atrasadas() from public, anon;
grant execute on function public.fn_marcar_atrasadas() to authenticated, service_role;

-- Rotina diária: contas fixas do mês, atrasos e baixa pelo extrato.
select cron.unschedule(jobid) from cron.job where jobname = 'contas_diario';
select cron.schedule('contas_diario', '30 9 * * *', $$
  select public.fn_gerar_contas_fixas();
  select public.fn_gerar_contas_fixas((date_trunc('month', current_date) + interval '1 month')::date);
  select public.fn_marcar_atrasadas();
  select public.fn_baixar_contas_pelo_extrato();
$$);

-- Tempo real: telas atualizam sozinhas quando um boleto ou a escala muda.
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  begin alter publication supabase_realtime add table public.contas_a_pagar; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.escala; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.pagamentos_equipe; exception when duplicate_object then null; end;
end $$;
