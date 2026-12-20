-- Classificação do extrato bancário: grupo de cada movimentação, regras aprendidas e
-- casamento automático de transferências entre as contas da própria Grillato.
alter table public.extrato_bancario
  add column if not exists grupo text,
  add column if not exists categoria text,
  add column if not exists origem_classificacao text check (origem_classificacao in ('auto','regra','usuario','transferencia')),
  add column if not exists confirmado boolean not null default false,
  add column if not exists par_id uuid;

create table if not exists public.regras_extrato (
  id uuid primary key default gen_random_uuid(),
  padrao text not null,                 -- trecho normalizado da descrição (maiúsculas, sem números)
  sentido text not null default 'ambos' check (sentido in ('entrada','saida','ambos')),
  grupo text not null,
  categoria text,
  criado_em timestamptz not null default now(),
  unique (padrao, sentido)
);
alter table public.regras_extrato enable row level security;
drop policy if exists auth_all on public.regras_extrato;
create policy auth_all on public.regras_extrato for all to authenticated using (true) with check (true);
drop policy if exists gos_block_operador on public.regras_extrato;
create policy gos_block_operador on public.regras_extrato as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador());
revoke all on public.regras_extrato from anon;

-- Descrição normalizada: maiúsculas, sem acento, sem números e sem pontuação repetida.
create or replace function public.fn_norm_extrato(t text)
returns text language sql immutable set search_path = public, extensions as $$
  select trim(regexp_replace(regexp_replace(upper(unaccent(coalesce(t, ''))), '[0-9]+', ' ', 'g'), '[^A-Z|& ]+|\s+', ' ', 'g'))
$$;

create or replace function public.fn_classificar_extrato()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare n_transf int := 0; n_regra int := 0; n_auto int := 0;
begin
  -- 1) Transferências entre contas próprias: mesmo valor, sai de uma e entra na outra em até 2 dias.
  with pares as (
    select distinct on (d.id) d.id as deb, c.id as cred
    from extrato_bancario d
    join extrato_bancario c
      on c.conta_bancaria_id <> d.conta_bancaria_id
     and c.valor = -d.valor
     and c.data between d.data and d.data + 2
     and c.par_id is null and coalesce(c.origem_classificacao, 'auto') <> 'usuario'
    where d.valor < 0 and d.par_id is null and coalesce(d.origem_classificacao, 'auto') <> 'usuario'
    order by d.id, c.data, c.id
  ), unicos as (
    select distinct on (cred) deb, cred from pares order by cred, deb
  ), upd as (
    update extrato_bancario e set
      grupo = 'transferencia_interna', categoria = 'Transferência entre contas da Grillato',
      origem_classificacao = 'transferencia', confirmado = true,
      par_id = case when e.id = u.deb then u.cred else u.deb end
    from unicos u where e.id in (u.deb, u.cred)
    returning 1
  ) select count(*) into n_transf from upd;

  -- 2) Regras confirmadas pelo dono (a mais específica vence).
  with alvo as (
    select distinct on (e.id) e.id, r.grupo, r.categoria
    from extrato_bancario e
    join regras_extrato r
      on fn_norm_extrato(e.descricao) like '%' || r.padrao || '%'
     and (r.sentido = 'ambos' or (r.sentido = 'entrada' and e.valor > 0) or (r.sentido = 'saida' and e.valor < 0))
    where coalesce(e.origem_classificacao, 'auto') in ('auto', 'regra')
    order by e.id, length(r.padrao) desc
  ), upd as (
    update extrato_bancario e set grupo = a.grupo, categoria = a.categoria, origem_classificacao = 'regra', confirmado = true
    from alvo a where e.id = a.id and (e.grupo is distinct from a.grupo or e.origem_classificacao is distinct from 'regra')
    returning 1
  ) select count(*) into n_regra from upd;

  -- 3) Sugestões automáticas para o que sobrou (ficam para confirmar).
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

  return jsonb_build_object('transferencias', n_transf, 'regras', n_regra, 'sugestoes', n_auto);
end $$;
revoke execute on function public.fn_classificar_extrato() from public, anon;
grant execute on function public.fn_classificar_extrato() to authenticated, service_role;

-- Roda sozinho depois de cada importação do extrato.
create or replace function public.fn_trg_classificar_extrato()
returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.fn_classificar_extrato(); return null; end $$;
revoke execute on function public.fn_trg_classificar_extrato() from public, anon, authenticated;
drop trigger if exists trg_classificar_extrato on public.extrato_bancario;
create trigger trg_classificar_extrato after insert on public.extrato_bancario
for each statement execute function public.fn_trg_classificar_extrato();
