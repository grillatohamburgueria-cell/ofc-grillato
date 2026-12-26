-- Relatório mensal do iFood (Portal do Parceiro → Financeiro → Exportar → "Relatório de Conciliação", .xlsx).
-- Tela: Financeiro → Relatório do iFood (src/modules/financeiro/telas/RelatorioIfood.tsx).
--
-- O arquivo é lido NO APARELHO. CNPJ, id da loja e detalhes do pedido (pedido_detalhes) são descartados
-- antes do envio e não existem aqui.
--
-- Um mês por importação: enviar de novo o mesmo mês SUBSTITUI o anterior (fn_ifood_importar).
--
-- Resumo do mês igual ao do portal (conferido centavo por centavo com um mês real):
--   vendas               = Entrada Financeira + promoções pagas pelo iFood − promoções pagas pela loja + retenções
--   taxas e comissões    = Cobrança (comissão + taxa de transação + outras cobranças)
--   serviços e promoções = promoções custeadas pela loja (negativo)
--   ajustes              = reembolsos + lançamentos de tipo desconhecido
--   total faturamento    = vendas + taxas e comissões + serviços e promoções + ajustes
--   recebido direto      = Entrada Financeira com impacto no repasse = NÃO (cliente pagou na entrega)
--   pago pelo iFood      = soma dos lançamentos com impacto no repasse = SIM (= repasses)
-- A mesma classificação está em src/modules/financeiro/ifood/relatorio.ts (categoria). Mude nos dois.
--
-- Idempotente: IF NOT EXISTS / CREATE OR REPLACE. Não altera dados existentes.

-- ═══════════ 1. Classificação (igual a categoria() no app) ═══════════
create or replace function public.fn_ifood_categoria(p_tipo text, p_descricao text)
returns text language sql immutable set search_path = public, pg_temp as $$
  with n as (
    select translate(lower(trim(coalesce(p_tipo, ''))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') as t,
           translate(lower(trim(coalesce(p_descricao, ''))), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') as d
  ), o as (
    select t, d,
      case when d ~ '\mitem\M' then 'item' when d ~ '(delivery|entrega)' then 'entrega' when d ~ 'carrinho' then 'carrinho' else 'outra' end as onde
    from n
  )
  select case
    when t = 'entrada financeira' then 'entrada'
    when t = 'cobranca' then case when d like '%comissao%' then 'comissao' when d like '%transacao%' then 'taxa_transacao' else 'cobranca_outra' end
    when t = 'retencao' then case when d like '%taxa de servico%' then 'taxa_servico' else 'retencao_outra' end
    when t = 'subsidio' and d like '%pela loja%' then 'promo_loja_' || onde
    when t = 'subsidio' and d like '%pelo ifood%' then 'promo_ifood_' || onde
    when t like 'reembolso%' then 'reembolso'
    else 'outro'
  end from o
$$;
revoke execute on function public.fn_ifood_categoria(text, text) from public, anon;
grant execute on function public.fn_ifood_categoria(text, text) to authenticated, service_role;

-- ═══════════ 2. Tabelas ═══════════
create table if not exists public.ifood_relatorio_importacoes (
  id uuid primary key default gen_random_uuid(),
  competencia date not null unique,          -- primeiro dia do mês
  arquivo_nome text,
  linhas int not null default 0,
  importado_por uuid default auth.uid(),
  importado_em timestamptz not null default now(),
  cobertura_inicio date,                     -- primeiro dia de venda coberto pelo arquivo
  cobertura_fim date,                        -- último dia de venda coberto (mês exportado pela metade termina antes)
  resumo jsonb
);

create table if not exists public.ifood_lancamentos (
  id bigint generated always as identity primary key,
  importacao_id uuid not null references public.ifood_relatorio_importacoes(id) on delete cascade,
  competencia date not null,
  fato_gerador text,                         -- Venda, Cancelamento Parcial/Total, Ocorrência Avulsa
  tipo text not null,                        -- tipo_lancamento
  descricao text,                            -- descricao_lancamento
  categoria text not null,                   -- fn_ifood_categoria(tipo, descricao)
  valor numeric not null,
  base_calculo numeric,
  percentual numeric,
  pedido_id text,
  pedido_curto text,
  data_pedido timestamptz,
  data_repasse date,                         -- data_repasse_esperada
  valor_cesta numeric,
  responsavel text,                          -- IFOOD / LOJA
  impacto_repasse boolean,                   -- SIM = passa pelo repasse do iFood
  metodo_pagamento text,
  apuracao_inicio date,
  apuracao_fim date,
  id_saldo text
);
create index if not exists idx_ifood_lanc_importacao on public.ifood_lancamentos (importacao_id);
create index if not exists idx_ifood_lanc_competencia on public.ifood_lancamentos (competencia);
create index if not exists idx_ifood_lanc_repasse on public.ifood_lancamentos (data_repasse);

-- ═══════════ 3. Acesso: só gestor autorizado lê; gravar só pela função ═══════════
do $$
declare t text;
begin
  foreach t in array array['ifood_relatorio_importacoes', 'ifood_lancamentos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists auth_all on public.%I', t);
    execute format('create policy auth_all on public.%I for all to authenticated using (true) with check (true)', t);
    execute format('drop policy if exists gos_block_operador on public.%I', t);
    execute format('create policy gos_block_operador on public.%I as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador())', t);
    execute format('drop policy if exists gos_somente_autorizados on public.%I', t);
    execute format('create policy gos_somente_autorizados on public.%I as restrictive for all to authenticated using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()))', t);
    execute format('revoke all on public.%I from anon, public, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ═══════════ 4. Resumo por mês ═══════════
create or replace view public.v_ifood_mensal
with (security_invoker = true) as
with s as (
  select
    l.importacao_id,
    count(*)::int as linhas,
    count(distinct l.pedido_id) filter (where l.categoria = 'entrada')::int as pedidos,
    coalesce(sum(l.valor) filter (where l.categoria = 'entrada'), 0) as entrada,
    coalesce(sum(l.valor) filter (where l.categoria = 'comissao'), 0) as comissao,
    coalesce(sum(l.base_calculo) filter (where l.categoria = 'comissao'), 0) as base_comissao,
    coalesce(sum(l.valor) filter (where l.categoria = 'taxa_transacao'), 0) as taxa_transacao,
    coalesce(sum(l.valor) filter (where l.categoria = 'cobranca_outra'), 0) as outras_cobrancas,
    coalesce(sum(l.valor) filter (where l.categoria = 'taxa_servico'), 0) as taxa_servico_cliente,
    coalesce(sum(l.valor) filter (where l.categoria = 'retencao_outra'), 0) as outras_retencoes,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_loja_item'), 0) as promo_loja_item,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_loja_entrega'), 0) as promo_loja_entrega,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_loja_carrinho'), 0) as promo_loja_carrinho,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_loja_outra'), 0) as promo_loja_outras,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_ifood_item'), 0) as promo_ifood_item,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_ifood_entrega'), 0) as promo_ifood_entrega,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_ifood_carrinho'), 0) as promo_ifood_carrinho,
    coalesce(sum(l.valor) filter (where l.categoria = 'promo_ifood_outra'), 0) as promo_ifood_outras,
    coalesce(sum(l.valor) filter (where l.categoria = 'reembolso'), 0) as reembolsos,
    coalesce(sum(l.valor) filter (where l.categoria = 'outro'), 0) as outros,
    coalesce(sum(l.valor) filter (where l.categoria = 'entrada' and l.impacto_repasse = false), 0) as recebido_direto_loja,
    coalesce(sum(l.valor) filter (where l.impacto_repasse = true), 0) as pago_pelo_ifood
  from public.ifood_lancamentos l
  group by l.importacao_id
), r as (
  select importacao_id,
    jsonb_agg(jsonb_build_object('data', data_repasse, 'valor', round(valor, 2), 'apuracao_inicio', ini, 'apuracao_fim', fim, 'pedidos', pedidos)
              order by data_repasse) as repasses
  from (
    -- Dia em que cai de verdade: quarta-feira logo após o fim da apuração (antecipação semanal do iFood Pago).
    -- data_repasse_esperada do Excel é a data SEM antecipação (semanas depois) e só vale se faltar a apuração.
    select importacao_id,
           coalesce(apuracao_fim + (((3 - extract(dow from apuracao_fim)::int + 6) % 7) + 1), data_repasse) as data_repasse,
           sum(valor) as valor, min(apuracao_inicio) as ini, max(apuracao_fim) as fim,
           count(distinct pedido_id)::int as pedidos
    from public.ifood_lancamentos
    where impacto_repasse = true and (apuracao_fim is not null or data_repasse is not null)
    group by 1, 2
  ) x
  group by importacao_id
), c as (
  select s.*,
    s.promo_loja_item + s.promo_loja_entrega + s.promo_loja_carrinho + s.promo_loja_outras as promo_loja,
    s.promo_ifood_item + s.promo_ifood_entrega + s.promo_ifood_carrinho + s.promo_ifood_outras as promo_ifood,
    s.comissao + s.taxa_transacao + s.outras_cobrancas as taxas_comissoes,
    s.reembolsos + s.outros as ajustes
  from s
), v as (
  select c.*, c.entrada + c.promo_ifood - c.promo_loja + c.taxa_servico_cliente + c.outras_retencoes as vendas from c
)
select
  i.competencia, i.id as importacao_id, i.arquivo_nome, i.importado_em, i.cobertura_inicio, i.cobertura_fim,
  coalesce(v.linhas, 0) as linhas, coalesce(v.pedidos, 0) as pedidos,
  round(coalesce(v.vendas, 0), 2) as vendas,
  round(coalesce(v.comissao, 0), 2) as comissao,
  round(coalesce(v.base_comissao, 0), 2) as base_comissao,
  round(coalesce(v.taxa_transacao, 0), 2) as taxa_transacao,
  round(coalesce(v.outras_cobrancas, 0), 2) as outras_cobrancas,
  round(coalesce(v.taxas_comissoes, 0), 2) as taxas_comissoes,
  round(coalesce(v.taxa_servico_cliente, 0), 2) as taxa_servico_cliente,
  round(coalesce(v.outras_retencoes, 0), 2) as outras_retencoes,
  round(coalesce(v.promo_loja_item, 0), 2) as promo_loja_item,
  round(coalesce(v.promo_loja_entrega, 0), 2) as promo_loja_entrega,
  round(coalesce(v.promo_loja_carrinho, 0), 2) as promo_loja_carrinho,
  round(coalesce(v.promo_loja_outras, 0), 2) as promo_loja_outras,
  round(coalesce(v.promo_loja, 0), 2) as promo_loja,
  round(coalesce(v.promo_ifood_item, 0), 2) as promo_ifood_item,
  round(coalesce(v.promo_ifood_entrega, 0), 2) as promo_ifood_entrega,
  round(coalesce(v.promo_ifood_carrinho, 0), 2) as promo_ifood_carrinho,
  round(coalesce(v.promo_ifood_outras, 0), 2) as promo_ifood_outras,
  round(coalesce(v.promo_ifood, 0), 2) as promo_ifood,
  round(coalesce(v.reembolsos, 0), 2) as reembolsos,
  round(coalesce(v.outros, 0), 2) as outros,
  round(coalesce(v.ajustes, 0), 2) as ajustes,
  round(coalesce(v.vendas + v.taxas_comissoes + v.promo_loja + v.ajustes, 0), 2) as total_faturamento,
  round(coalesce(v.recebido_direto_loja, 0), 2) as recebido_direto_loja,
  round(coalesce(v.pago_pelo_ifood, 0), 2) as pago_pelo_ifood,
  coalesce(r.repasses, '[]'::jsonb) as repasses
from public.ifood_relatorio_importacoes i
left join v on v.importacao_id = i.id
left join r on r.importacao_id = i.id;

revoke all on public.v_ifood_mensal from anon, public;
grant select on public.v_ifood_mensal to authenticated, service_role;

-- ═══════════ 5. Importar (substitui o mês) ═══════════
-- p_linhas: [{"tipo": "Cobrança", "descricao": "Taxa de transação", "valor": -1.2, "impacto_repasse": true,
--             "data_repasse": "2026-12-30", "data_pedido": "2026-12-01T19:51:36Z", ...}]  (formato LinhaIfood do app)
create or replace function public.fn_ifood_importar(p_competencia date, p_arquivo text, p_linhas jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_comp date;
  v_id uuid;
  v_n int;
  v_res jsonb;
begin
  perform seguranca.exigir_gestor();
  if p_competencia is null then raise exception 'Mês do relatório (competência) obrigatório'; end if;
  if p_linhas is null or jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) = 0 then
    raise exception 'O relatório não tem lançamentos';
  end if;
  v_n := jsonb_array_length(p_linhas);
  if v_n > 50000 then raise exception 'Lançamentos demais num mês só (máximo 50.000)'; end if;
  v_comp := date_trunc('month', p_competencia)::date;

  -- Duas importações do mesmo mês ao mesmo tempo: a segunda espera a primeira.
  perform pg_advisory_xact_lock(hashtext('fn_ifood_importar'), (extract(year from v_comp) * 100 + extract(month from v_comp))::int);

  delete from ifood_relatorio_importacoes where competencia = v_comp; -- apaga os lançamentos em cascata
  insert into ifood_relatorio_importacoes (competencia, arquivo_nome, linhas)
  values (v_comp, nullif(left(trim(coalesce(p_arquivo, '')), 200), ''), v_n)
  returning id into v_id;

  insert into ifood_lancamentos (
    importacao_id, competencia, fato_gerador, tipo, descricao, categoria, valor, base_calculo, percentual,
    pedido_id, pedido_curto, data_pedido, data_repasse, valor_cesta, responsavel, impacto_repasse,
    metodo_pagamento, apuracao_inicio, apuracao_fim, id_saldo)
  select v_id, v_comp,
    left(x.fato_gerador, 60), left(x.tipo, 80), left(x.descricao, 200), fn_ifood_categoria(x.tipo, x.descricao),
    x.valor, x.base_calculo, x.percentual,
    left(x.pedido_id, 80), left(x.pedido_curto, 40), x.data_pedido, x.data_repasse, x.valor_cesta,
    left(x.responsavel, 20), x.impacto_repasse, left(x.metodo_pagamento, 40), x.apuracao_inicio, x.apuracao_fim, left(x.id_saldo, 80)
  from jsonb_to_recordset(p_linhas) as x(
    fato_gerador text, tipo text, descricao text, valor numeric, base_calculo numeric, percentual numeric,
    pedido_id text, pedido_curto text, data_pedido timestamptz, data_repasse date, valor_cesta numeric,
    responsavel text, impacto_repasse boolean, metodo_pagamento text, apuracao_inicio date, apuracao_fim date, id_saldo text);

  if exists (select 1 from ifood_lancamentos where importacao_id = v_id and (tipo is null or tipo = '')) then
    raise exception 'Há lançamento sem tipo no arquivo';
  end if;

  -- Dias de venda cobertos: do primeiro dia apurado até o último dia apurado, sem passar do último pedido do arquivo.
  update ifood_relatorio_importacoes i set
    cobertura_inicio = c.ini,
    cobertura_fim = case when c.fim_apur is null then c.ult_ped when c.ult_ped is null then c.fim_apur else least(c.fim_apur, c.ult_ped) end
  from (
    select least(min(apuracao_inicio), min((data_pedido at time zone 'America/Sao_Paulo')::date)) as ini,
           max(apuracao_fim) as fim_apur,
           max((data_pedido at time zone 'America/Sao_Paulo')::date) as ult_ped
    from ifood_lancamentos where importacao_id = v_id
  ) c
  where i.id = v_id;

  select to_jsonb(m) - 'importacao_id' into v_res from v_ifood_mensal m where m.importacao_id = v_id;
  update ifood_relatorio_importacoes set resumo = v_res where id = v_id;
  return v_res;
end $$;

revoke execute on function public.fn_ifood_importar(date, text, jsonb) from public, anon;
grant execute on function public.fn_ifood_importar(date, text, jsonb) to authenticated, service_role;
