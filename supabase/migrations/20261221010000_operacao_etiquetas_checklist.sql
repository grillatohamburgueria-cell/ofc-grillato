-- Operação da cozinha: validades das etiquetas e checklist de abertura/fechamento.
-- Usado pelo módulo src/modules/operacao. Operadores da cozinha PRECISAM acessar
-- (imprimem etiquetas e marcam o checklist), então aqui NÃO entra gos_block_operador;
-- entra a política restritiva gos_somente_autorizados (só quem está na lista de autorizados).

-- ═══════════ Validades por item (etiquetas) ═══════════
create table if not exists public.operacao_etiqueta_presets (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 1 and 80),
  conservacao text not null default 'refrigerado' check (conservacao in ('refrigerado','congelado','ambiente')),
  validade_horas numeric not null check (validade_horas > 0 and validade_horas <= 24 * 365),
  temperatura text check (temperatura is null or length(temperatura) <= 40),   -- ex.: "0 a 4 °C"
  observacao text check (observacao is null or length(observacao) <= 200),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ═══════════ Checklist do turno ═══════════
create table if not exists public.operacao_checklist_itens (
  id uuid primary key default gen_random_uuid(),
  turno text not null check (turno in ('abertura','fechamento')),
  texto text not null check (length(trim(texto)) between 1 and 160),
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.operacao_checklist_registros (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.operacao_checklist_itens(id) on delete cascade,
  data date not null,
  feito_por text check (feito_por is null or length(feito_por) <= 60),   -- nome digitado na cozinha
  feito_por_usuario uuid default auth.uid(),                              -- conta logada que marcou
  feito_em timestamptz not null default now(),
  unique (item_id, data)
);
create index if not exists operacao_checklist_registros_data on public.operacao_checklist_registros (data);

-- RLS: logado e autorizado lê e grava (inclusive operador). Anônimo não acessa.
do $$ declare t text; begin
  foreach t in array array['operacao_etiqueta_presets','operacao_checklist_itens','operacao_checklist_registros'] loop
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
