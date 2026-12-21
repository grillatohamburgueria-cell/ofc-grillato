-- Boletos registrados no CNPJ (DDA), avisados por e-mail pela conta do iFood Pago.
-- Uma rotina diária lê esses e-mails e chama fn_registrar_boleto_dda.
alter table public.contas_a_pagar add column if not exists ref_externa text;
create unique index if not exists contas_a_pagar_ref_externa_key on public.contas_a_pagar (ref_externa) where ref_externa is not null;

-- Registra um boleto vindo do DDA sem duplicar (ref = id da mensagem).
-- p_substitui: trecho da descrição de uma conta fixa do plano (valor estimado) que este
-- boleto real substitui no mesmo mês, por exemplo 'empréstimo' ou 'Anota'.
create or replace function public.fn_registrar_boleto_dda(
  p_ref text, p_beneficiario text, p_valor numeric, p_vencimento date,
  p_descricao text default null, p_categoria text default null, p_substitui text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_fixo uuid;
begin
  perform seguranca.exigir_gestor();
  if p_ref is null or p_valor is null or p_valor <= 0 or p_vencimento is null then
    raise exception 'Boleto incompleto';
  end if;
  if exists (select 1 from contas_a_pagar where ref_externa = p_ref) then
    return 'ja_existia';
  end if;
  -- Mesmo boleto já cadastrado à mão (mesmo valor e vencimento)?
  select id into v_id from contas_a_pagar
   where abs(valor - p_valor) <= 0.01 and data_vencimento = p_vencimento and ref_externa is null
     and coalesce(origem, '') <> 'fixo' limit 1;
  if v_id is not null then
    update contas_a_pagar set ref_externa = p_ref, updated_at = now() where id = v_id;
    return 'vinculado';
  end if;
  insert into contas_a_pagar (descricao, valor, data_vencimento, data_emissao, competencia, status, forma_pagamento,
                              categoria, origem, ref_externa, observacoes)
  values (coalesce(p_descricao, initcap(p_beneficiario)), p_valor, p_vencimento, current_date,
          date_trunc('month', p_vencimento)::date,
          case when p_vencimento < (now() at time zone 'America/Sao_Paulo')::date then 'atrasado' else 'aberto' end,
          'Boleto', p_categoria, 'email_dda', p_ref, 'Beneficiário: ' || p_beneficiario)
  returning id into v_id;
  if p_substitui is not null then
    select id into v_fixo from contas_a_pagar
     where origem = 'fixo' and status in ('aberto', 'atrasado') and extrato_id is null
       and descricao ilike '%' || p_substitui || '%'
       and date_trunc('month', data_vencimento) = date_trunc('month', p_vencimento)
     order by abs(data_vencimento - p_vencimento) limit 1;
    if v_fixo is not null then
      delete from contas_a_pagar where id = v_fixo;
      return 'criado_substituiu_fixo';
    end if;
  end if;
  return 'criado';
end $$;
revoke execute on function public.fn_registrar_boleto_dda(text, text, numeric, date, text, text, text) from public, anon;
grant execute on function public.fn_registrar_boleto_dda(text, text, numeric, date, text, text, text) to authenticated, service_role;
