revoke execute on function public.app_cancelar_nf(p_nota uuid) from public, anon;
grant execute on function public.app_cancelar_nf(p_nota uuid) to authenticated, service_role;
