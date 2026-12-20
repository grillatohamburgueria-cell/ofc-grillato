-- Segurança: lista de usuários autorizados, trilha de auditoria e limite de tentativas.
--
-- 1) seguranca.usuarios_autorizados: só quem está aqui enxerga dados (ver migração seguinte).
--    Entra automaticamente quem foi criado pelo administrador com app_metadata.role
--    (o cadastro público do Supabase não consegue gravar app_metadata, então uma conta
--    criada por fora nunca entra sozinha).
-- 2) public.auditoria_acesso: quem fez o quê e quando (logins, exclusões, mudanças de
--    configuração, uso de PIN pelas funções). Só leitura para gestores; ninguém edita.
-- 3) Limite de tentativas (força bruta): funções fn_limite_* usadas pelas edge functions.

create schema if not exists seguranca;
revoke all on schema seguranca from public, anon;
grant usage on schema seguranca to authenticated, service_role;

-- ---------------------------------------------------------------- usuários autorizados
create table if not exists seguranca.usuarios_autorizados (
  user_id uuid primary key references auth.users (id) on delete cascade,
  papel text not null default 'admin',
  criado_em timestamptz not null default now()
);
revoke all on seguranca.usuarios_autorizados from public, anon, authenticated;
grant select, insert, update, delete on seguranca.usuarios_autorizados to service_role;

-- Usuários que já existem hoje (todos criados pelo dono do sistema).
insert into seguranca.usuarios_autorizados (user_id, papel)
select id, coalesce(nullif(raw_app_meta_data ->> 'role', ''), 'admin') from auth.users
on conflict (user_id) do nothing;

-- Usado nas políticas de RLS: o usuário do JWT está na lista?
create or replace function seguranca.usuario_autorizado()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from seguranca.usuarios_autorizados u where u.user_id = auth.uid());
$$;
revoke all on function seguranca.usuario_autorizado() from public, anon;
grant execute on function seguranca.usuario_autorizado() to authenticated, service_role;

-- Para as edge functions (service_role): papel do usuário autorizado, ou null.
create or replace function public.fn_papel_usuario(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select u.papel from seguranca.usuarios_autorizados u where u.user_id = p_user;
$$;
revoke all on function public.fn_papel_usuario(uuid) from public, anon, authenticated;
grant execute on function public.fn_papel_usuario(uuid) to service_role;

-- ---------------------------------------------------------------- auditoria
create table if not exists public.auditoria_acesso (
  id bigint generated always as identity primary key,
  criado_em timestamptz not null default now(),
  ator uuid,
  ator_papel text,
  origem text not null default 'banco',
  acao text not null,
  alvo text,
  alvo_id text,
  ip text,
  detalhe jsonb
);
create index if not exists auditoria_acesso_criado_idx on public.auditoria_acesso (criado_em desc);
create index if not exists auditoria_acesso_acao_idx on public.auditoria_acesso (acao, criado_em desc);
alter table public.auditoria_acesso enable row level security;
revoke all on public.auditoria_acesso from anon, authenticated;
grant select on public.auditoria_acesso to authenticated;
grant select, insert, delete on public.auditoria_acesso to service_role;
drop policy if exists auditoria_leitura_gestor on public.auditoria_acesso;
create policy auditoria_leitura_gestor on public.auditoria_acesso for select to authenticated
  using (not public.gos_is_operador() and (select seguranca.usuario_autorizado()));

-- Trilha imutável: ninguém altera; só a limpeza agendada (postgres) apaga registros antigos.
create or replace function seguranca.trg_auditoria_imutavel()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' or current_user not in ('postgres', 'supabase_admin') then
    raise exception 'auditoria_acesso é somente leitura';
  end if;
  return old;
end $$;
drop trigger if exists auditoria_imutavel on public.auditoria_acesso;
create trigger auditoria_imutavel before update or delete on public.auditoria_acesso
  for each row execute function seguranca.trg_auditoria_imutavel();

-- Registro manual (edge functions com service_role).
create or replace function public.fn_auditar(
  p_acao text, p_alvo text default null, p_alvo_id text default null,
  p_detalhe jsonb default null, p_ator uuid default null, p_ip text default null, p_origem text default 'edge'
) returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, alvo_id, ip, detalhe)
  values (p_ator, (select u.papel from seguranca.usuarios_autorizados u where u.user_id = p_ator),
          left(p_origem, 40), left(p_acao, 80), left(p_alvo, 120), left(p_alvo_id, 120), left(p_ip, 64), p_detalhe);
$$;
revoke all on function public.fn_auditar(text, text, text, jsonb, uuid, text, text) from public, anon, authenticated;
grant execute on function public.fn_auditar(text, text, text, jsonb, uuid, text, text) to service_role;

-- Exclusões em tabelas sensíveis: uma linha por comando, com até 200 registros apagados
-- (permite recuperar um apagão acidental ou malicioso).
create or replace function seguranca.trg_auditar_exclusao()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_qtd int; v_linhas jsonb;
begin
  select count(*), jsonb_agg(to_jsonb(a)) filter (where rn <= 200)
    into v_qtd, v_linhas
    from (select o.*, row_number() over () rn from antigos o) a;
  if coalesce(v_qtd, 0) = 0 then return null; end if;
  insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, detalhe)
  values (auth.uid(), coalesce(auth.jwt() -> 'app_metadata' ->> 'role', current_user), 'banco', 'EXCLUSAO',
          tg_table_name, jsonb_build_object('qtd', v_qtd, 'linhas', v_linhas));
  return null;
exception when others then
  return null; -- auditoria nunca pode impedir a operação
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'contas_a_pagar','contas_a_receber','lancamentos','extrato_bancario','contas_bancarias',
    'colaboradores','pagamentos_equipe','escala','clientes','fornecedores','nf_entrada','notas_fiscais',
    'pedidos','categorias_financeiras','regras_extrato','plano_premissas','plano_custos_fixos',
    'custos_fixos','insumos','produtos','fechamentos_diarios','periodos_mensais','ativos_fixos'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists gos_auditar_exclusao on public.%I', t);
      execute format('create trigger gos_auditar_exclusao after delete on public.%I
                      referencing old table as antigos for each statement
                      execute function seguranca.trg_auditar_exclusao()', t);
    end if;
  end loop;
end $$;

-- Configurações: registra quem mexeu em qual chave (nunca o valor, que pode ser segredo).
create or replace function seguranca.trg_auditar_config()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, alvo_id)
  values (auth.uid(), coalesce(auth.jwt() -> 'app_metadata' ->> 'role', current_user), 'banco',
          'CONFIG_' || tg_op, 'configuracoes', coalesce(new.chave, old.chave));
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists gos_auditar_config on public.configuracoes;
create trigger gos_auditar_config after insert or update or delete on public.configuracoes
  for each row execute function seguranca.trg_auditar_config();

-- Contas de acesso: novo usuário, mudança de papel, login. Autoriza quem o admin criou com papel.
create or replace function seguranca.trg_usuarios_auth()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_papel text := nullif(new.raw_app_meta_data ->> 'role', '');
begin
  begin
    if v_papel is not null then
      insert into seguranca.usuarios_autorizados (user_id, papel) values (new.id, v_papel)
      on conflict (user_id) do update set papel = excluded.papel;
    end if;
    if tg_op = 'INSERT' then
      insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, alvo_id, detalhe)
      values (new.id, v_papel, 'auth', 'USUARIO_CRIADO', 'auth.users', new.id::text,
              jsonb_build_object('autorizado', v_papel is not null));
    elsif new.raw_app_meta_data is distinct from old.raw_app_meta_data
          and (new.raw_app_meta_data ->> 'role') is distinct from (old.raw_app_meta_data ->> 'role') then
      insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, alvo_id, detalhe)
      values (new.id, v_papel, 'auth', 'PAPEL_ALTERADO', 'auth.users', new.id::text,
              jsonb_build_object('de', old.raw_app_meta_data ->> 'role', 'para', v_papel));
    elsif new.last_sign_in_at is distinct from old.last_sign_in_at then
      insert into public.auditoria_acesso (ator, ator_papel, origem, acao, alvo, alvo_id)
      values (new.id, v_papel, 'auth', 'LOGIN', 'auth.users', new.id::text);
    end if;
  exception when others then
    null; -- nunca bloquear login/cadastro por causa da auditoria
  end;
  return new;
end $$;
drop trigger if exists gos_usuarios_auth on auth.users;
create trigger gos_usuarios_auth after insert or update on auth.users
  for each row execute function seguranca.trg_usuarios_auth();

-- ---------------------------------------------------------------- limite de tentativas
create table if not exists seguranca.limite_eventos (
  id bigint generated always as identity primary key,
  chave text not null,
  criado_em timestamptz not null default now()
);
create index if not exists limite_eventos_chave_idx on seguranca.limite_eventos (chave, criado_em desc);
revoke all on seguranca.limite_eventos from public, anon, authenticated;

-- Ainda pode tentar? (não registra nada)
create or replace function public.fn_limite_livre(p_chave text, p_max int, p_janela_seg int)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) < greatest(p_max, 1) from seguranca.limite_eventos
  where chave = p_chave and criado_em > now() - make_interval(secs => greatest(p_janela_seg, 1));
$$;

-- Registra uma tentativa (ex.: PIN errado).
create or replace function public.fn_limite_registrar(p_chave text)
returns void language sql security definer set search_path = '' as $$
  insert into seguranca.limite_eventos (chave) values (left(p_chave, 200));
$$;

-- Consome uma cota de forma atômica: devolve false (sem registrar) se o limite estourou.
create or replace function public.fn_limite_consumir(p_chave text, p_max int, p_janela_seg int)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('gos_limite:' || p_chave));
  if not public.fn_limite_livre(p_chave, p_max, p_janela_seg) then return false; end if;
  insert into seguranca.limite_eventos (chave) values (left(p_chave, 200));
  return true;
end $$;

revoke all on function public.fn_limite_livre(text, int, int) from public, anon, authenticated;
revoke all on function public.fn_limite_registrar(text) from public, anon, authenticated;
revoke all on function public.fn_limite_consumir(text, int, int) from public, anon, authenticated;
grant execute on function public.fn_limite_livre(text, int, int) to service_role;
grant execute on function public.fn_limite_registrar(text) to service_role;
grant execute on function public.fn_limite_consumir(text, int, int) to service_role;

-- Limpeza diária: tentativas com mais de 2 dias; auditoria com mais de 400 dias.
select cron.unschedule(jobid) from cron.job where jobname = 'seguranca_limpeza';
select cron.schedule('seguranca_limpeza', '40 6 * * *', $$
  delete from seguranca.limite_eventos where criado_em < now() - interval '2 days';
  delete from public.auditoria_acesso where criado_em < now() - interval '400 days';
$$);
