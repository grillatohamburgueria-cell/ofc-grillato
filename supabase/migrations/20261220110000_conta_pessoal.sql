-- Contas pessoais do sócio: ficam conectadas só para enxergar retiradas e aportes.
-- Não entram no saldo da Grillato nem nos cálculos de despesa.
alter table public.contas_bancarias add column if not exists pessoal boolean not null default false;

alter table public.extrato_bancario drop constraint if exists extrato_bancario_origem_classificacao_check;
alter table public.extrato_bancario add constraint extrato_bancario_origem_classificacao_check
  check (origem_classificacao in ('auto','regra','usuario','transferencia','pessoal'));

create or replace function public.fn_classificar_extrato()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare n_transf int := 0; n_socio int := 0; n_regra int := 0; n_auto int := 0; n_pessoal int := 0;
begin
  -- 0) Desfaz casamentos automáticos que envolvem conta pessoal (podem ter sido feitos antes da marcação).
  update extrato_bancario e set grupo = null, categoria = null, origem_classificacao = null, confirmado = false, par_id = null
  where e.origem_classificacao = 'transferencia'
    and (exists (select 1 from contas_bancarias c where c.id = e.conta_bancaria_id and c.pessoal)
      or exists (select 1 from extrato_bancario p join contas_bancarias c on c.id = p.conta_bancaria_id where p.id = e.par_id and c.pessoal))
    and e.grupo = 'transferencia_interna';

  -- 1) Movimentações da conta pessoal começam fora dos cálculos (o dono pode marcar o que foi da empresa).
  with upd as (
    update extrato_bancario e set grupo = 'conta_pessoal', categoria = 'Movimentação da conta pessoal', origem_classificacao = 'pessoal', confirmado = true
    from contas_bancarias c
    where c.id = e.conta_bancaria_id and c.pessoal and (e.origem_classificacao is null or e.origem_classificacao = 'auto')
    returning 1
  ) select count(*) into n_pessoal from upd;

  -- 2) Pares de transferência: mesmo valor, sai de uma conta e entra na outra em até 2 dias.
  --    Entre contas da empresa = transferência interna. Empresa <-> conta pessoal = retirada / aporte do sócio.
  with pares as (
    select distinct on (d.id) d.id as deb, c.id as cred, cd.pessoal as deb_pessoal, cc.pessoal as cred_pessoal
    from extrato_bancario d
    join contas_bancarias cd on cd.id = d.conta_bancaria_id
    join extrato_bancario c
      on c.conta_bancaria_id <> d.conta_bancaria_id
     and c.valor = -d.valor
     and c.data between d.data and d.data + 2
     and c.par_id is null and coalesce(c.origem_classificacao, 'auto') in ('auto','pessoal')
    join contas_bancarias cc on cc.id = c.conta_bancaria_id
    where d.valor < 0 and d.par_id is null and coalesce(d.origem_classificacao, 'auto') in ('auto','pessoal')
      and not (cd.pessoal and cc.pessoal)
    order by d.id, c.data, c.id
  ), unicos as (
    select distinct on (cred) * from pares order by cred, deb
  ), upd as (
    update extrato_bancario e set
      grupo = case
        when not u.deb_pessoal and not u.cred_pessoal then 'transferencia_interna'
        when e.id = u.deb and not u.deb_pessoal then 'retirada_socio'      -- saiu da empresa para o sócio
        when e.id = u.cred and not u.cred_pessoal then 'aporte_socio'      -- entrou na empresa vindo do sócio
        else 'conta_pessoal' end,
      categoria = case
        when not u.deb_pessoal and not u.cred_pessoal then 'Transferência entre contas da Grillato'
        when e.id = u.deb and not u.deb_pessoal then 'Retirada do sócio'
        when e.id = u.cred and not u.cred_pessoal then 'Dinheiro do sócio'
        else 'Movimentação da conta pessoal' end,
      origem_classificacao = case when (e.id = u.deb and u.deb_pessoal) or (e.id = u.cred and u.cred_pessoal) then 'pessoal' else 'transferencia' end,
      confirmado = true,
      par_id = case when e.id = u.deb then u.cred else u.deb end
    from unicos u where e.id in (u.deb, u.cred)
    returning (u.deb_pessoal or u.cred_pessoal) as socio
  ) select count(*) filter (where not socio), count(*) filter (where socio) into n_transf, n_socio from upd;

  -- 3) Regras confirmadas pelo dono (a mais específica vence).
  --    Na conta pessoal só valem regras de despesa da empresa (fornecedor, equipe, dívida...):
  --    assim um fornecedor da Grillato pago pelo Inter conta como despesa bancada pelo sócio.
  with alvo as (
    select distinct on (e.id) e.id, r.grupo, r.categoria
    from extrato_bancario e
    join contas_bancarias c on c.id = e.conta_bancaria_id
    join regras_extrato r
      on fn_norm_extrato(e.descricao) like '%' || r.padrao || '%'
     and (r.sentido = 'ambos' or (r.sentido = 'entrada' and e.valor > 0) or (r.sentido = 'saida' and e.valor < 0))
    where e.par_id is null
      and (
        (not c.pessoal and coalesce(e.origem_classificacao, 'auto') in ('auto', 'regra'))
        or (c.pessoal and e.valor < 0 and coalesce(e.origem_classificacao, 'pessoal') in ('pessoal', 'regra')
            and r.grupo in ('insumos','embalagens','entregas','folha','custo_fixo','marketing','divida','imposto','equipamentos'))
      )
    order by e.id, length(r.padrao) desc
  ), upd as (
    update extrato_bancario e set grupo = a.grupo, categoria = a.categoria, origem_classificacao = 'regra', confirmado = true
    from alvo a where e.id = a.id and (e.grupo is distinct from a.grupo or e.origem_classificacao is distinct from 'regra')
    returning 1
  ) select count(*) into n_regra from upd;

  -- 4) Sugestões automáticas para o que sobrou.
  with sug as (
    select e.id,
      case
        when e.valor > 0 and fn_norm_extrato(e.descricao) ~ '(IFOOD|RECEBIMENTO VENDAS|MAQUININHA|ANOTA ?AI|STONE|CIELO|REDE|GETNET|PAGSEGURO)' then 'receita_vendas'
        when fn_norm_extrato(e.descricao) ~ '(FATURA|LUIZACRED|EMPRESTIMO|FINANCIAMENTO|CREDIARIO|PARCELA)' or e.categoria_pluggy in ('Loans and financing') then 'divida'
        when fn_norm_extrato(e.descricao) ~ '(RECEITA FEDERAL|MINISTERIO DA FAZENDA|SIMPLES|DAS |DARF|PREFEITURA|SEFAZ)' or e.categoria_pluggy in ('Taxes') then 'imposto'
        when fn_norm_extrato(e.descricao) ~ '(TARIFA|CESTA DE RELACIONAMENTO|ANUIDADE|IOF)' or e.categoria_pluggy in ('Bank fees','Tax on financial operations') then 'tarifa'
        when e.categoria_pluggy in ('Electricity','Water','Telecommunications','Rent') then 'custo_fixo'
        when e.valor < 0 and (fn_norm_extrato(e.descricao) ~ '(MERCADO|SUPERMERC|ATACAD|MUFFATO|ASSAI|MAX |MAKRO|HORTIFRUTI|ACOUGUE|FRIGORIFICO|DISTRIBUIDORA|ALIMENTOS)' or e.categoria_pluggy in ('Groceries')) then 'insumos'
        when e.categoria_pluggy = 'Same person transfer' and e.valor < 0 then 'retirada_socio'
        when e.categoria_pluggy = 'Same person transfer' and e.valor > 0 then 'aporte_socio'
        when e.valor < 0 and e.categoria_pluggy in ('Clothing','Eating out','Gas stations','Tolls and in vehicle payment','Shopping','Entertainment') then 'pessoal'
        else null
      end as grupo
    from extrato_bancario e
    where e.origem_classificacao is null
  ), upd as (
    update extrato_bancario e set grupo = s.grupo, origem_classificacao = 'auto', confirmado = false
    from sug s where e.id = s.id and s.grupo is not null
    returning 1
  ) select count(*) into n_auto from upd;

  return jsonb_build_object('conta_pessoal', n_pessoal, 'transferencias', n_transf, 'socio', n_socio, 'regras', n_regra, 'sugestoes', n_auto);
end $$;
revoke execute on function public.fn_classificar_extrato() from public, anon;
grant execute on function public.fn_classificar_extrato() to authenticated, service_role;

-- Conta do Inter conectada em 20/12/2026 é pessoal (informado pelo dono).
update public.contas_bancarias set pessoal = true where pluggy_item_id = '27b796f7-6789-44d4-8e0f-58494834cee7';
select public.fn_classificar_extrato();
