-- Endurecimento de permissões (nada disso é usado pelo app logado):
-- 1) anon (chave publicável, sem login) perde acesso direto a tabelas, views, sequências e
--    funções do schema public. Já era barrado pela RLS; agora nem o privilégio existe.
-- 2) Funções SECURITY DEFINER antigas (painel por PIN) não podem mais ser chamadas por
--    usuários logados via /rest/v1/rpc: elas ignoram a RLS. A edge function painel-ops
--    usa service_role e continua funcionando.
-- 3) search_path fixo em toda função SECURITY DEFINER do public.
-- 4) Tabelas de backup: sem acesso para anon/authenticated.

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon;

do $$
declare f text;
begin
  foreach f in array array[
    'public.app_buscar_codigo(text)', 'public.app_insumos_lista()', 'public.app_nf_commit(uuid)',
    'public.app_nf_detalhe(uuid)', 'public.app_nf_dismiss(uuid, text)', 'public.app_nf_ignorar(uuid)',
    'public.app_nf_lista()', 'public.app_nf_match(uuid, uuid, numeric)',
    'public.fn_atualizar_custos_lote(jsonb)', 'public.fn_gerar_codigos_barras()'
  ] loop
    if to_regprocedure(f) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', f);
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
end $$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', r.sig);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'backup') then
    execute 'revoke all on all tables in schema backup from anon, authenticated';
    execute 'revoke all on schema backup from anon, authenticated';
  end if;
end $$;
