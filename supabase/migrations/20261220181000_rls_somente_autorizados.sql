-- Defesa em profundidade contra contas criadas por fora (cadastro público, conta vazada):
-- toda tabela com RLS ganha uma política RESTRITIVA que exige que o usuário logado esteja em
-- seguranca.usuarios_autorizados. Sem isso, qualquer conta "authenticated" lia tudo (auth_all).
-- As edge functions usam service_role e não são afetadas; o realtime respeita a RLS.
-- Tabelas novas: repetir este bloco (ou rodar de novo a migração) ao criá-las.

do $$
declare r record;
begin
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
  loop
    execute format('drop policy if exists gos_somente_autorizados on public.%I', r.relname);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated
                    using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))',
                   r.relname);
  end loop;
end $$;

-- Configurações: chaves com credenciais (login antigo, token da rotina) não são lidas nem
-- gravadas pelo app; só service_role (edge functions) e as rotinas do banco acessam.
-- O app lê apenas a chave 'pluggy' (saldos), que continua liberada.
drop policy if exists gos_config_sem_segredos on public.configuracoes;
create policy gos_config_sem_segredos on public.configuracoes as restrictive for all to authenticated
  using (chave not in ('app_login', 'pluggy_cron')
         and chave !~* '(senha|password|token|secret|segredo|api_?key|credencia|login)')
  with check (chave not in ('app_login', 'pluggy_cron')
         and chave !~* '(senha|password|token|secret|segredo|api_?key|credencia|login)');
