-- Chat de suporte (edge function suporte-chat): histórico das conversas com a IA.
-- Cada usuário só lê as próprias conversas. Quem grava é a edge function (service_role);
-- o app não insere, altera nem apaga por conta própria.

create table if not exists public.suporte_conversas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  titulo text check (char_length(titulo) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists suporte_conversas_user_idx on public.suporte_conversas (user_id, updated_at desc);

create table if not exists public.suporte_mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa_id uuid not null references public.suporte_conversas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  papel text not null check (papel in ('user', 'assistant')),
  conteudo text not null check (char_length(conteudo) <= 20000),
  ferramentas text[] not null default '{}',
  tokens_entrada integer,
  tokens_saida integer,
  modelo text,
  created_at timestamptz not null default now()
);
create index if not exists suporte_mensagens_conversa_idx on public.suporte_mensagens (conversa_id, created_at);
create index if not exists suporte_mensagens_user_idx on public.suporte_mensagens (user_id, created_at desc);

alter table public.suporte_conversas enable row level security;
alter table public.suporte_mensagens enable row level security;

-- Só leitura, e só do que é seu.
revoke all on public.suporte_conversas, public.suporte_mensagens from anon, authenticated;
grant select on public.suporte_conversas, public.suporte_mensagens to authenticated;
grant all on public.suporte_conversas, public.suporte_mensagens to service_role;

drop policy if exists suporte_conversas_proprias on public.suporte_conversas;
create policy suporte_conversas_proprias on public.suporte_conversas for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists suporte_mensagens_proprias on public.suporte_mensagens;
create policy suporte_mensagens_proprias on public.suporte_mensagens for select to authenticated
  using (user_id = (select auth.uid()));

-- Mesma trava restritiva das outras tabelas: só usuários em seguranca.usuarios_autorizados.
drop policy if exists gos_somente_autorizados on public.suporte_conversas;
create policy gos_somente_autorizados on public.suporte_conversas as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));

drop policy if exists gos_somente_autorizados on public.suporte_mensagens;
create policy gos_somente_autorizados on public.suporte_mensagens as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
