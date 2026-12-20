-- As funções de boletos e extrato rodam com permissão total (SECURITY DEFINER).
-- Chamadas por um usuário do app, só gestor autorizado; rotinas do servidor
-- (cron, gatilhos sem usuário) continuam funcionando.
create or replace function seguranca.exigir_gestor()
returns void language plpgsql stable security definer set search_path = public, seguranca as $$
begin
  if auth.uid() is not null and (not seguranca.usuario_autorizado() or public.gos_is_operador()) then
    raise exception 'Acesso negado' using errcode = '42501';
  end if;
end $$;
revoke execute on function seguranca.exigir_gestor() from public, anon;
grant usage on schema seguranca to authenticated;
grant execute on function seguranca.exigir_gestor() to authenticated, service_role;

do $$
declare f text; def text;
begin
  foreach f in array array['public.fn_baixar_contas_pelo_extrato()', 'public.fn_classificar_extrato()', 'public.fn_gerar_contas_fixas(date)'] loop
    def := pg_get_functiondef(f::regprocedure);
    if position('seguranca.exigir_gestor()' in def) = 0 then
      def := regexp_replace(def, '\mbegin\M', 'begin' || chr(10) || '  perform seguranca.exigir_gestor();', 'i');
      execute def;
    end if;
  end loop;
end $$;

create or replace function public.fn_marcar_atrasadas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform seguranca.exigir_gestor();
  with u as (update contas_a_pagar set status = 'atrasado', updated_at = now()
             where status = 'aberto' and data_vencimento < (now() at time zone 'America/Sao_Paulo')::date returning 1)
  select count(*)::int into n from u;
  return n;
end $$;
revoke execute on function public.fn_marcar_atrasadas() from public, anon;
grant execute on function public.fn_marcar_atrasadas() to authenticated, service_role;
