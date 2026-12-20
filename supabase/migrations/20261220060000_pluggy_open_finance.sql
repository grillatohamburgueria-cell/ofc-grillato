-- Open Finance (Pluggy): saldo atual por conta e extrato bancário importado.
alter table public.contas_bancarias
  add column if not exists pluggy_account_id text unique,
  add column if not exists pluggy_item_id text,
  add column if not exists saldo_atual numeric,
  add column if not exists saldo_atualizado_em timestamptz;

create table if not exists public.extrato_bancario (
  id uuid primary key default gen_random_uuid(),
  pluggy_tx_id text unique not null,
  conta_bancaria_id uuid references public.contas_bancarias(id) on delete cascade,
  data date not null,
  descricao text,
  valor numeric not null,            -- positivo = entrada, negativo = saída
  tipo text,                         -- CREDIT | DEBIT
  categoria_pluggy text,
  status text,
  saldo_apos numeric,
  competencia date,
  payload jsonb,
  importado_em timestamptz not null default now()
);
create index if not exists extrato_bancario_conta_data on public.extrato_bancario (conta_bancaria_id, data);

drop trigger if exists trg_competencia on public.extrato_bancario;
create trigger trg_competencia before insert or update on public.extrato_bancario
for each row execute function public.fn_set_competencia('data', 'date');

alter table public.extrato_bancario enable row level security;
drop policy if exists auth_all on public.extrato_bancario;
create policy auth_all on public.extrato_bancario for all to authenticated using (true) with check (true);
drop policy if exists gos_block_operador on public.extrato_bancario;
create policy gos_block_operador on public.extrato_bancario as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador());
revoke all on public.extrato_bancario from anon;
