-- Vigilância sanitária: equipamentos de frio, leituras de temperatura, limpeza programada,
-- manutenção de equipamentos e validade de documentos. Usado por src/modules/sanitaria e pelo
-- Painel da cozinha (src/modules/painel).
--
-- Quem pode o quê (além de gos_somente_autorizados em tudo):
--   * Cozinha (operador): LÊ equipamentos e tarefas; REGISTRA leituras de temperatura e limpezas
--     (só em nome da própria conta; não altera nem apaga registros, que valem como documento).
--   * Gestor (autorizado e não operador): tudo, inclusive corrigir/apagar registros.
--   * Manutenções e documentos: só o gestor (têm custo e dados de funcionários).
-- NÃO APLICAR sem o diretor geral.

-- ═══════════ Equipamentos de frio ═══════════
create table if not exists public.equipamentos_frio (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 60),
  tipo text not null check (tipo in ('geladeira','freezer','camara','balcao')),
  modo text not null default 'refrigeracao' check (modo in ('refrigeracao','congelamento')),
  temp_min numeric(5,1) check (temp_min is null or temp_min between -60 and 60),
  temp_max numeric(5,1) check (temp_max is null or temp_max between -60 and 60),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check (temp_min is not null or temp_max is not null),
  check (temp_min is null or temp_max is null or temp_min <= temp_max)
);

-- ═══════════ Leituras de temperatura (abertura e fechamento) ═══════════
create table if not exists public.leituras_temperatura (
  id uuid primary key default gen_random_uuid(),
  equipamento_id uuid not null references public.equipamentos_frio(id) on delete restrict,
  data date not null,                                   -- dia de operação (madrugada conta no dia anterior)
  turno text not null check (turno in ('abertura','fechamento')),
  valor numeric(5,1) not null check (valor between -60 and 60),
  faixa_min numeric(5,1),                               -- faixa do equipamento na hora da leitura (preenchida pelo banco)
  faixa_max numeric(5,1),
  fora_faixa boolean not null default false,            -- calculado pelo banco
  acao_corretiva text check (acao_corretiva is null or length(acao_corretiva) <= 300),
  feito_por text not null check (length(trim(feito_por)) between 1 and 60),   -- nome digitado na cozinha
  feito_por_usuario uuid default auth.uid(),                                -- conta logada que registrou
  registrado_em timestamptz not null default now(),
  check (not fora_faixa or length(trim(coalesce(acao_corretiva, ''))) >= 3)
);
create index if not exists leituras_temperatura_data on public.leituras_temperatura (data, equipamento_id);

-- O banco é quem decide a faixa, se está fora e a hora (a cozinha não consegue "ajustar" a leitura).
create or replace function public.trg_leitura_temperatura()
returns trigger language plpgsql set search_path = '' as $$
declare e record;
begin
  select temp_min, temp_max into e from public.equipamentos_frio where id = new.equipamento_id;
  if not found then raise exception 'Equipamento não encontrado'; end if;
  new.faixa_min := e.temp_min;
  new.faixa_max := e.temp_max;
  new.fora_faixa := (e.temp_min is not null and new.valor < e.temp_min) or (e.temp_max is not null and new.valor > e.temp_max);
  if tg_op = 'INSERT' then
    new.registrado_em := now();
    new.feito_por_usuario := auth.uid();
    -- Só o dia de operação atual ou o anterior (sem lançar leitura em dia antigo).
    if new.data < (now() at time zone 'America/Sao_Paulo')::date - 1 or new.data > (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Leitura só pode ser registrada para hoje';
    end if;
  end if;
  if new.fora_faixa and length(trim(coalesce(new.acao_corretiva, ''))) < 3 then
    raise exception 'Temperatura fora da faixa: informe a ação corretiva';
  end if;
  return new;
end $$;
drop trigger if exists leitura_temperatura_calc on public.leituras_temperatura;
create trigger leitura_temperatura_calc before insert or update on public.leituras_temperatura
  for each row execute function public.trg_leitura_temperatura();

-- ═══════════ Limpeza programada ═══════════
create table if not exists public.limpeza_tarefas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 100),
  area text not null check (length(trim(area)) between 1 and 40),
  frequencia text not null check (frequencia in ('diaria','semanal','quinzenal','mensal')),
  instrucao text check (instrucao is null or length(instrucao) <= 200),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.limpeza_registros (
  id uuid primary key default gen_random_uuid(),
  tarefa_id uuid not null references public.limpeza_tarefas(id) on delete restrict,
  data date not null,
  feito_por text not null check (length(trim(feito_por)) between 1 and 60),
  feito_por_usuario uuid default auth.uid(),
  feito_em timestamptz not null default now(),
  observacao text check (observacao is null or length(observacao) <= 200)
);
create index if not exists limpeza_registros_data on public.limpeza_registros (data, tarefa_id);

create or replace function public.trg_limpeza_registro()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.feito_em := now();
  new.feito_por_usuario := auth.uid();
  if new.data < (now() at time zone 'America/Sao_Paulo')::date - 1 or new.data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Limpeza só pode ser registrada para hoje';
  end if;
  return new;
end $$;
drop trigger if exists limpeza_registro_calc on public.limpeza_registros;
create trigger limpeza_registro_calc before insert on public.limpeza_registros
  for each row execute function public.trg_limpeza_registro();

-- ═══════════ Manutenção de equipamentos ═══════════
create table if not exists public.manutencoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  equipamento text check (equipamento is null or length(equipamento) <= 60),
  periodicidade_meses int check (periodicidade_meses is null or periodicidade_meses between 1 and 60),
  primeira_data date,                 -- quando nunca foi feita: data marcada para a primeira
  aviso_dias int not null default 15 check (aviso_dias between 0 and 180),
  fornecedor text check (fornecedor is null or length(fornecedor) <= 80),
  observacao text check (observacao is null or length(observacao) <= 200),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.manutencoes_registros (
  id uuid primary key default gen_random_uuid(),
  manutencao_id uuid not null references public.manutencoes(id) on delete cascade,
  data date not null,
  custo numeric(12,2) check (custo is null or custo >= 0),
  fornecedor text check (fornecedor is null or length(fornecedor) <= 80),
  observacao text check (observacao is null or length(observacao) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists manutencoes_registros_m on public.manutencoes_registros (manutencao_id, data desc);

-- ═══════════ Validade de documentos ═══════════
create table if not exists public.documentos_validade (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('alvara','licenca_sanitaria','dedetizacao','aso','caixa_dagua','outro')),
  nome text not null check (length(trim(nome)) between 1 and 80),
  pessoa text check (pessoa is null or length(pessoa) <= 60),          -- ASO: só o nome, sem dado de saúde
  numero text check (numero is null or length(numero) <= 60),
  emissao date,
  validade date,
  aviso_dias int not null default 30 check (aviso_dias between 0 and 365),
  observacao text check (observacao is null or length(observacao) <= 200),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check (emissao is null or validade is null or emissao <= validade)
);

-- ═══════════ Acesso (RLS) ═══════════
do $$ declare t text; begin
  foreach t in array array['equipamentos_frio','leituras_temperatura','limpeza_tarefas','limpeza_registros',
                           'manutencoes','manutencoes_registros','documentos_validade'] loop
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

-- Gestor-somente: manutenção e documentos (o operador nem lê).
do $$ declare t text; begin
  foreach t in array array['manutencoes','manutencoes_registros','documentos_validade'] loop
    execute format('drop policy if exists gos_block_operador on public.%I', t);
    execute format('create policy gos_block_operador on public.%I as restrictive for all to authenticated
                    using (not public.gos_is_operador()) with check (not public.gos_is_operador())', t);
  end loop;
end $$;

-- Cadastros que a cozinha só lê: equipamentos e tarefas.
do $$ declare t text; begin
  foreach t in array array['equipamentos_frio','limpeza_tarefas'] loop
    execute format('drop policy if exists gos_operador_le on public.%I', t);
    execute format('drop policy if exists gos_operador_nao_insere on public.%I', t);
    execute format('drop policy if exists gos_operador_nao_altera on public.%I', t);
    execute format('drop policy if exists gos_operador_nao_apaga on public.%I', t);
    execute format('create policy gos_operador_nao_insere on public.%I as restrictive for insert to authenticated with check (not public.gos_is_operador())', t);
    execute format('create policy gos_operador_nao_altera on public.%I as restrictive for update to authenticated using (not public.gos_is_operador()) with check (not public.gos_is_operador())', t);
    execute format('create policy gos_operador_nao_apaga on public.%I as restrictive for delete to authenticated using (not public.gos_is_operador())', t);
  end loop;
end $$;

-- Registros (leituras e limpezas): a cozinha lê e registra; alterar e apagar só o gestor.
do $$ declare t text; begin
  foreach t in array array['leituras_temperatura','limpeza_registros'] loop
    execute format('drop policy if exists gos_operador_nao_altera on public.%I', t);
    execute format('drop policy if exists gos_operador_nao_apaga on public.%I', t);
    execute format('create policy gos_operador_nao_altera on public.%I as restrictive for update to authenticated using (not public.gos_is_operador()) with check (not public.gos_is_operador())', t);
    execute format('create policy gos_operador_nao_apaga on public.%I as restrictive for delete to authenticated using (not public.gos_is_operador())', t);
  end loop;
end $$;
