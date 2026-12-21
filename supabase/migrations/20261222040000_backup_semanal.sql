-- Cópia de segurança semanal (edge function `backup-semanal`, tela Sistema → Cópias de segurança).
-- NÃO APLICAR sem o diretor geral. Pode rodar de novo sem estragar nada.
-- Depende de 20261222030000_alertas_push.sql (exclui as tabelas push_inscricoes/alertas_enviados).

-- ═══════════ Código da rotina (fica só no banco; o app não lê chaves com "token") ═══════════
insert into public.configuracoes (chave, valor, descricao)
select 'backup_cron_token', jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
       'Código interno da cópia de segurança semanal'
where not exists (select 1 from public.configuracoes where chave = 'backup_cron_token');

-- ═══════════ Bucket PRIVADO ═══════════
-- Nada de acesso público nem de usuário logado. Só service_role (a função) lê e grava;
-- o download é por link assinado de 5 minutos, gerado pela função só para gestores.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('backups', 'backups', false, 52428800, array['application/gzip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Defesa extra: mesmo que alguém crie uma política permissiva no futuro, anon/authenticated
-- continuam sem acesso a este bucket.
drop policy if exists gos_backups_somente_servico on storage.objects;
create policy gos_backups_somente_servico on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id <> 'backups') with check (bucket_id <> 'backups');

-- ═══════════ O que entra na cópia ═══════════
-- Todas as tabelas de public, menos eventos brutos de integração (payload grande e repetido;
-- o que importa já foi gravado nas tabelas de negócio), a conversa do chat de suporte e as
-- tabelas de aparelhos/alertas (chaves de push). Tabela nova entra sozinha.
create or replace function public.fn_backup_tabelas()
returns setof text language sql stable security definer set search_path = '' as $$
  select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition
    and c.relname not in ('anotaai_eventos', 'nfe_webhook_eventos', 'foody_eventos',
                          'suporte_conversas', 'suporte_mensagens', 'push_inscricoes', 'alertas_enviados')
  order by 1;
$$;
revoke all on function public.fn_backup_tabelas() from public, anon, authenticated;
grant execute on function public.fn_backup_tabelas() to service_role;

-- Uma página de uma tabela, em JSON. Colunas "payload" (JSON bruto de integração) ficam de fora;
-- em configuracoes, chaves com credenciais ficam de fora. Ordem pela chave primária.
create or replace function public.fn_backup_tabela(p_tabela text, p_offset int, p_limite int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_ordem text; v_filtro text := ''; r jsonb;
begin
  if not exists (select 1 from public.fn_backup_tabelas() t where t = p_tabela) then
    raise exception 'Tabela fora da cópia de segurança';
  end if;
  select string_agg(format('t.%I', a.attname), ', ' order by array_position(i.indkey::int2[], a.attnum)) into v_ordem
  from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey)
  where i.indrelid = format('public.%I', p_tabela)::regclass and i.indisprimary;
  if p_tabela = 'configuracoes' then
    v_filtro := $f$ where t.chave not in ('app_login', 'pluggy_cron')
                  and t.chave !~* '(senha|password|token|secret|segredo|api_?key|credencia|login)' $f$;
  end if;
  execute format('select coalesce(jsonb_agg(x), ''[]''::jsonb) from (select to_jsonb(t) - ''payload'' as x from public.%I t %s order by %s offset %s limit %s) s',
                 p_tabela, v_filtro, coalesce(v_ordem, 't.ctid'), greatest(coalesce(p_offset, 0), 0), least(greatest(coalesce(p_limite, 1000), 1), 5000))
    into r;
  return r;
end $$;
revoke all on function public.fn_backup_tabela(text, int, int) from public, anon, authenticated;
grant execute on function public.fn_backup_tabela(text, int, int) to service_role;

-- ═══════════ Agendamento: domingo 04:20 de São Paulo = domingo 07:20 UTC ═══════════
select cron.unschedule(jobid) from cron.job where jobname = 'backup_semanal';
select cron.schedule('backup_semanal', '20 7 * * 0', $$
  select net.http_post(
    url := 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/backup-semanal',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select valor->>'token' from public.configuracoes where chave = 'backup_cron_token')),
    body := '{"acao":"rotina"}'::jsonb, timeout_milliseconds := 150000);
$$);
