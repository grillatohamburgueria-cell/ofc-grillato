-- fn_classificar_extrato: reaplica a regra também quando só a CATEGORIA mudou (antes só olhava o grupo),
-- para a edição em Financeiro → Regras automáticas refletir na hora.
do $$
declare d text;
begin
  d := pg_get_functiondef('public.fn_classificar_extrato'::regproc);
  if position('e.categoria is distinct from a.categoria' in d) = 0 then
    d := replace(d, 'e.grupo is distinct from a.grupo or', 'e.grupo is distinct from a.grupo or e.categoria is distinct from a.categoria or');
    execute d;
  end if;
end $$;
