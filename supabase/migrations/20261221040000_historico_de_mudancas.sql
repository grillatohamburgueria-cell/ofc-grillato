-- Histórico de mudanças: toda inclusão, alteração e exclusão nas tabelas de negócio vai
-- para public.auditoria_acesso (a mesma trilha imutável da segurança), com quem fez,
-- quando, de onde (app, rotina automática, importação, sincronização do banco) e o que mudou.
--
-- Compatibilidade: auditoria_acesso só ganha colunas novas (opcionais). Os registros antigos
-- (LOGIN, EXCLUSAO, CONFIG_*, PIN...) continuam iguais. Nas tabelas cobertas aqui o gatilho
-- antigo de exclusão (gos_auditar_exclusao) é trocado pelo novo, que também guarda as linhas
-- apagadas (até 200 por comando), então a capacidade de recuperar um apagão continua.
--
-- Formato dos registros novos (acao = 'INSERT' | 'UPDATE' | 'DELETE', alvo = tabela):
--   uma linha por registro afetado:  alvo_id = id, qtd = 1,
--     detalhe = { linha: {...} }            (inclusão/exclusão: a linha, sem colunas sigilosas)
--             | { mudou: {campo: {de, para}} } (alteração: só os campos que mudaram)
--     + ref (descrição/nome/valor/data e nomes de insumo, colaborador, fornecedor, produto),
--       tx (transação, para agrupar "criou 3 contas"), rota (chamada da API), automatico.
--   comandos grandes (mais de limite_linhas registros, ou inclusões da sincronização bancária):
--     UM registro de resumo: alvo_id = null, qtd = N, detalhe = { lote: true, ids: [...200],
--     amostra: [...20], campos: [...] } e, em exclusões, linhas: [...200] (para recuperar).
--
-- Desempenho: um gatilho POR COMANDO (não por linha), com tabelas de transição. Quando não há
-- nada a registrar (ex.: baixa de estoque de cada venda, saldo do banco) ele sai antes de abrir
-- qualquer subtransação. Erros no histórico nunca impedem a gravação original.
--
-- Retenção: a limpeza diária já existente (seguranca_limpeza) apaga registros com mais de
-- 400 dias. Volume esperado: dezenas a poucas centenas de registros por dia.

-- ---------------------------------------------------------------- colunas novas
alter table public.auditoria_acesso add column if not exists ator_email text;
alter table public.auditoria_acesso add column if not exists ator_nome text;
alter table public.auditoria_acesso add column if not exists qtd int;
create index if not exists auditoria_acesso_alvo_idx on public.auditoria_acesso (alvo, alvo_id, criado_em desc);
create index if not exists auditoria_acesso_ator_idx on public.auditoria_acesso (ator, criado_em desc) where ator is not null;
comment on table public.auditoria_acesso is
  'Trilha imutável: acessos (LOGIN, USUARIO_CRIADO, PAPEL_ALTERADO, CONFIG_*, PIN) e histórico de mudanças (INSERT/UPDATE/DELETE nas tabelas de negócio). Só gestores leem; ninguém altera; registros com mais de 400 dias são apagados pela rotina seguranca_limpeza.';

-- ---------------------------------------------------------------- tabelas acompanhadas
create table if not exists seguranca.historico_tabelas (
  tabela text primary key,
  chave text not null default 'id',            -- coluna que identifica a linha
  limite_linhas int not null default 30,       -- acima disso, um resumo por comando
  resumir_insercoes boolean not null default false, -- inclusões sempre em resumo (cargas em lote)
  colunas text[],                              -- só estas colunas contam como alteração (null = todas)
  ignorar text[] not null default '{}',        -- colunas que nunca geram histórico
  pular_linhas jsonb,                          -- {"coluna": ["valor", ...]}: linhas automáticas ignoradas
  ativo boolean not null default true
);
revoke all on seguranca.historico_tabelas from public, anon, authenticated;
grant select on seguranca.historico_tabelas to service_role;

insert into seguranca.historico_tabelas (tabela, chave, limite_linhas, resumir_insercoes, colunas, ignorar, pular_linhas) values
  ('contas_a_pagar',        'id', 30, false, null, '{}', null),
  ('contas_a_receber',      'id', 30, false, null, '{}', null),
  ('lancamentos',           'id', 30, false, null, '{}', null),
  -- Extrato: a sincronização bancária vira um resumo por lote; alterações só na classificação.
  ('extrato_bancario',      'id', 30, true,
     array['grupo','categoria','origem_classificacao','confirmado','par_id'], '{}', null),
  ('regras_extrato',        'id', 30, false, null, '{}', null),
  -- Saldo atualizado a cada sincronização não interessa (é o banco, não uma pessoa).
  ('contas_bancarias',      'id', 30, false, null, array['saldo_atual'], null),
  ('produtos',              'id', 30, false, null, '{}', null),
  -- estoque_atual muda a cada venda; o histórico do estoque fica em movimentacoes_estoque.
  ('insumos',               'id', 30, false, null, array['estoque_atual'], null),
  ('fichas_tecnicas',       'id', 30, false, null, '{}', null),
  ('recipe_versions',       'id', 30, false, null, '{}', null),
  ('colaboradores',         'id', 30, false, null, '{}', null),
  ('escala',                'id', 30, false, null, '{}', null),
  ('pagamentos_equipe',     'id', 30, false, null, '{}', null),
  ('plano_custos_fixos',    'id', 30, false, null, '{}', null),
  ('plano_premissas',       'chave', 30, false, null, '{}', null),
  ('plano_alavancas',       'id', 30, false, null, '{}', null),
  ('custos_fixos',          'id', 30, false, null, '{}', null),
  ('custos_pedido',         'id', 30, false, null, '{}', null),
  ('categorias_financeiras','id', 30, false, null, '{}', null),
  ('fornecedores',          'id', 30, false, null, '{}', null),
  -- Baixas automáticas de cada venda (milhares) ficam de fora; ajustes, inventário e entradas entram.
  ('movimentacoes_estoque', 'id', 30, false, null, '{}', '{"referencia_tipo": ["venda"]}'),
  ('nf_entrada',            'id', 30, false, null, '{}', null),
  ('notas_fiscais',         'id', 30, false, null, '{}', null),
  ('depara_nf_insumo',      'id', 30, false, null, '{}', null),
  ('inventario_sessoes',    'id', 30, false, null, array['itens_contados','itens_divergentes','valor_divergencia','acuracia_pct'], null),
  ('fechamentos_diarios',   'id', 30, false, null, '{}', null),
  ('periodos_mensais',      'competencia', 30, false, null, '{}', null),
  ('ativos_fixos',          'id', 30, false, null, '{}', null)
on conflict (tabela) do update set chave = excluded.chave, limite_linhas = excluded.limite_linhas,
  resumir_insercoes = excluded.resumir_insercoes, colunas = excluded.colunas, ignorar = excluded.ignorar,
  pular_linhas = excluded.pular_linhas;

-- ---------------------------------------------------------------- funções auxiliares
-- Colunas sigilosas/pessoais: o histórico registra que mudou, nunca o valor.
create or replace function seguranca.hist_oculto(k text)
returns boolean language sql immutable set search_path = '' as $$
  select k ~* '(senha|password|token|secret|segredo|api_?key|credencia|chave_pix|documento|cpf|telefone)';
$$;

-- Colunas pesadas que não entram em nenhum registro.
create or replace function seguranca.hist_pesada(k text)
returns boolean language sql immutable set search_path = '' as $$
  select k in ('payload', 'xml_raw', 'carta_correcao', 'foto_url');
$$;

-- Colunas que não contam como alteração (pesadas e carimbos de data automáticos).
create or replace function seguranca.hist_fora(k text)
returns boolean language sql immutable set search_path = '' as $$
  select seguranca.hist_pesada(k)
      or k in ('updated_at', 'atualizado_em', 'created_at', 'criado_em', 'importado_em', 'saldo_atualizado_em', 'competencia');
$$;

-- Linha limpa (inclusão/exclusão): sem colunas pesadas, sigilosas mascaradas, sem nulos.
create or replace function seguranca.hist_limpar(j jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, case when seguranca.hist_oculto(e.key) then to_jsonb('(oculto)'::text) else e.value end), '{}'::jsonb)
  from jsonb_each(j) e
  where e.value <> 'null'::jsonb and not seguranca.hist_pesada(e.key);
$$;

-- Só os campos que mudaram: {campo: {de, para}}.
create or replace function seguranca.hist_diff(a jsonb, b jsonb, cols text[], ign text[])
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, case when seguranca.hist_oculto(k)
                                           then jsonb_build_object('de', '(oculto)', 'para', '(oculto)')
                                           else jsonb_build_object('de', a -> k, 'para', b -> k) end), '{}'::jsonb)
  from jsonb_object_keys(b) k
  where (a -> k) is distinct from (b -> k)
    and not seguranca.hist_fora(k)
    and not (k = any (coalesce(ign, '{}')))
    and (cols is null or k = any (cols));
$$;

-- Linha gerada automaticamente que não deve entrar (ex.: baixa de estoque de cada venda)?
create or replace function seguranca.hist_manter(j jsonb, pular jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select pular is null or not exists (
    select 1 from jsonb_each(pular) f
    where (j ->> f.key) in (select jsonb_array_elements_text(f.value)));
$$;

-- Campos que identificam a linha numa frase ("boleto De Marchi R$ 364,68").
create or replace function seguranca.hist_ref(j jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(j) e
  where e.value <> 'null'::jsonb and e.key in (
    'descricao', 'nome', 'valor', 'data_vencimento', 'data', 'padrao', 'status', 'tipo', 'quantidade', 'turno',
    'periodo_ini', 'periodo_fim', 'numero_nf', 'chave', 'rotulo', 'categoria', 'grupo', 'funcao', 'origem',
    'referencia_tipo', 'observacao', 'numero_versao', 'competencia', 'valor_total', 'forma_pagamento',
    'insumo_id', 'colaborador_id', 'fornecedor_id', 'produto_id');  -- ids: viram nomes em hist_nomes
$$;

-- Nomes das ligações (insumo, colaborador, fornecedor, produto), para a frase não mostrar códigos.
create or replace function seguranca.hist_nomes(j jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := '{}'; v text;
begin
  if j ? 'insumo_id' and j ->> 'insumo_id' is not null then
    select nome into v from public.insumos where id = (j ->> 'insumo_id')::uuid;
    if v is not null then r := r || jsonb_build_object('insumo', v); end if;
  end if;
  if j ? 'colaborador_id' and j ->> 'colaborador_id' is not null then
    select nome into v from public.colaboradores where id = (j ->> 'colaborador_id')::uuid;
    if v is not null then r := r || jsonb_build_object('colaborador', v); end if;
  end if;
  if j ? 'fornecedor_id' and j ->> 'fornecedor_id' is not null then
    select nome into v from public.fornecedores where id = (j ->> 'fornecedor_id')::uuid;
    if v is not null then r := r || jsonb_build_object('fornecedor', v); end if;
  end if;
  if j ? 'produto_id' and j ->> 'produto_id' is not null then
    select nome into v from public.produtos where id = (j ->> 'produto_id')::uuid;
    if v is not null then r := r || jsonb_build_object('produto', v); end if;
  end if;
  return r;
exception when others then
  return r;
end $$;

revoke all on function seguranca.hist_oculto(text), seguranca.hist_pesada(text), seguranca.hist_fora(text), seguranca.hist_limpar(jsonb),
  seguranca.hist_diff(jsonb, jsonb, text[], text[]), seguranca.hist_manter(jsonb, jsonb), seguranca.hist_ref(jsonb),
  seguranca.hist_nomes(jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- gatilho genérico
create or replace function seguranca.trg_historico()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cfg seguranca.historico_tabelas%rowtype;
  v_ign text[];
  v_qtd int := 0;
  v_itens jsonb;      -- até limite_linhas itens prontos: {id, linha|mudou, ref}
  v_campos jsonb;
  v_linhas jsonb;     -- exclusões em lote: linhas para recuperação
  v_ids jsonb;
  v_claims jsonb; v_headers jsonb; v_uid uuid; v_email text; v_nome text; v_papel text;
  v_origem text; v_rota text; v_ip text; v_job text; v_base jsonb; v_lote boolean;
begin
  -- 1) Descobrir se há algo a registrar (sem subtransação: barato e sem risco).
  select * into cfg from seguranca.historico_tabelas where tabela = tg_table_name and ativo;
  if not found then return null; end if;
  v_ign := cfg.ignorar;

  if tg_op = 'INSERT' then
    select count(*) into v_qtd from novos n where seguranca.hist_manter(to_jsonb(n), cfg.pular_linhas);
  elsif tg_op = 'DELETE' then
    select count(*) into v_qtd from antigos o where seguranca.hist_manter(to_jsonb(o), cfg.pular_linhas);
  else
    select count(*) into v_qtd
      from (select to_jsonb(x) j from antigos x) o
      join (select to_jsonb(y) j from novos y) n on (n.j ->> cfg.chave) = (o.j ->> cfg.chave)
     where seguranca.hist_manter(n.j, cfg.pular_linhas)
       and seguranca.hist_diff(o.j, n.j, cfg.colunas, v_ign) <> '{}'::jsonb;
  end if;
  if coalesce(v_qtd, 0) = 0 then return null; end if;

  -- 2) Registrar (protegido: falha no histórico nunca desfaz a gravação original).
  begin
    v_lote := v_qtd > cfg.limite_linhas or (tg_op = 'INSERT' and cfg.resumir_insercoes and v_qtd > 1);

    -- Quem e de onde.
    v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    v_rota := nullif(current_setting('request.path', true), '');
    v_uid := auth.uid();
    v_email := v_claims ->> 'email';
    v_nome := coalesce(v_claims -> 'user_metadata' ->> 'full_name', v_claims -> 'user_metadata' ->> 'name',
                       v_claims -> 'user_metadata' ->> 'nome', nullif(split_part(v_email, '@', 1), ''));
    v_papel := coalesce(v_claims -> 'app_metadata' ->> 'role', v_claims ->> 'role', current_user);
    v_ip := left(coalesce(v_headers ->> 'cf-connecting-ip', trim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)),
                          v_headers ->> 'x-real-ip'), 64);
    v_origem := case
      when nullif(current_setting('gos.origem', true), '') is not null then current_setting('gos.origem', true)
      when v_headers ? 'x-gos-origem' then 'servidor:' || (v_headers ->> 'x-gos-origem')
      when v_uid is not null then 'app'
      when coalesce(v_rota, '') ~* 'anotaai' then 'importacao_anotaai'
      when v_claims ->> 'role' = 'service_role'
           and (tg_table_name in ('extrato_bancario', 'contas_bancarias') or coalesce(v_rota, '') ~* 'pluggy') then 'sincronizacao_banco'
      when v_claims ->> 'role' = 'service_role' then 'servidor'
      else null end;
    if v_origem is null then
      -- Sem usuário e sem API: rotina agendada (pg_cron) ou SQL direto no painel do Supabase.
      begin
        select j.jobname into v_job from cron.job_run_details d join cron.job j on j.jobid = d.jobid
         where d.job_pid = pg_backend_pid() and d.status in ('running', 'starting')
         order by d.start_time desc nulls last limit 1;
      exception when others then v_job := null;
      end;
      v_origem := case when v_job is not null then 'rotina:' || v_job
                       when current_setting('application_name', true) = 'pg_cron' then 'rotina'
                       else 'sql_direto' end;
    end if;
    v_origem := left(v_origem, 40);
    v_base := jsonb_build_object('tx', txid_current()::text, 'rota', v_rota, 'automatico', pg_trigger_depth() > 1);

    -- O que mudou.
    if tg_op = 'INSERT' then
      select jsonb_agg(jsonb_build_object('id', j ->> cfg.chave, 'linha', seguranca.hist_limpar(j), 'ref', seguranca.hist_ref(j)) order by rn)
               filter (where rn <= case when v_lote then 20 else cfg.limite_linhas end),
             jsonb_agg(j ->> cfg.chave order by rn) filter (where rn <= 200)
        into v_itens, v_ids
        from (select to_jsonb(n) j, row_number() over () rn from novos n) x
       where seguranca.hist_manter(j, cfg.pular_linhas);
    elsif tg_op = 'DELETE' then
      select jsonb_agg(jsonb_build_object('id', j ->> cfg.chave, 'linha', seguranca.hist_limpar(j), 'ref', seguranca.hist_ref(j)) order by rn)
               filter (where rn <= case when v_lote then 20 else cfg.limite_linhas end),
             jsonb_agg(j ->> cfg.chave order by rn) filter (where rn <= 200),
             jsonb_agg(seguranca.hist_limpar(j) order by rn) filter (where rn <= 200)
        into v_itens, v_ids, v_linhas
        from (select to_jsonb(o) j, row_number() over () rn from antigos o) x
       where seguranca.hist_manter(j, cfg.pular_linhas);
    else
      with m as (
        select n.j ->> cfg.chave id, n.j nj, seguranca.hist_diff(o.j, n.j, cfg.colunas, v_ign) d
          from (select to_jsonb(x) j from antigos x) o
          join (select to_jsonb(y) j from novos y) n on (n.j ->> cfg.chave) = (o.j ->> cfg.chave)
         where seguranca.hist_manter(n.j, cfg.pular_linhas)
      ), r as (select m.*, row_number() over () rn from m where d <> '{}'::jsonb)
      select jsonb_agg(jsonb_build_object('id', id, 'mudou', d, 'ref', seguranca.hist_ref(nj)) order by rn)
               filter (where rn <= case when v_lote then 20 else cfg.limite_linhas end),
             jsonb_agg(id order by rn) filter (where rn <= 200),
             (select jsonb_agg(distinct k) from r r2, jsonb_object_keys(r2.d) k)
        into v_itens, v_ids, v_campos
        from r;
    end if;

    if v_lote then
      insert into public.auditoria_acesso (ator, ator_papel, ator_email, ator_nome, origem, acao, alvo, alvo_id, ip, qtd, detalhe)
      values (v_uid, v_papel, v_email, v_nome, v_origem, tg_op, tg_table_name, null, v_ip, v_qtd,
              v_base || jsonb_build_object('lote', true, 'ids', v_ids, 'amostra', v_itens)
                     || case when v_campos is not null then jsonb_build_object('campos', v_campos) else '{}'::jsonb end
                     || case when v_linhas is not null then jsonb_build_object('linhas', v_linhas) else '{}'::jsonb end);
    else
      insert into public.auditoria_acesso (ator, ator_papel, ator_email, ator_nome, origem, acao, alvo, alvo_id, ip, qtd, detalhe)
      select v_uid, v_papel, v_email, v_nome, v_origem, tg_op, tg_table_name, left(i ->> 'id', 120), v_ip, 1,
             v_base || (i - 'id') || jsonb_build_object('ref', coalesce(i -> 'ref', '{}'::jsonb)
                                         || seguranca.hist_nomes(coalesce(i -> 'linha', i -> 'ref', '{}'::jsonb)))
        from jsonb_array_elements(coalesce(v_itens, '[]'::jsonb)) i;
    end if;
  exception when others then
    raise warning 'historico de mudancas (%): %', tg_table_name, sqlerrm;
  end;
  return null;
end $$;
revoke all on function seguranca.trg_historico() from public, anon, authenticated;

-- ---------------------------------------------------------------- ligar nas tabelas
do $$
declare r record;
begin
  for r in select * from seguranca.historico_tabelas loop
    if to_regclass('public.' || r.tabela) is null
       or not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = r.tabela and column_name = r.chave) then
      raise notice 'histórico: tabela % ignorada (não existe ou sem a coluna %)', r.tabela, r.chave;
      continue;
    end if;
    execute format('drop trigger if exists gos_historico_ins on public.%I', r.tabela);
    execute format('drop trigger if exists gos_historico_upd on public.%I', r.tabela);
    execute format('drop trigger if exists gos_historico_del on public.%I', r.tabela);
    execute format('create trigger gos_historico_ins after insert on public.%I referencing new table as novos
                    for each statement execute function seguranca.trg_historico()', r.tabela);
    execute format('create trigger gos_historico_upd after update on public.%I referencing old table as antigos new table as novos
                    for each statement execute function seguranca.trg_historico()', r.tabela);
    execute format('create trigger gos_historico_del after delete on public.%I referencing old table as antigos
                    for each statement execute function seguranca.trg_historico()', r.tabela);
    -- O gatilho novo já registra exclusões (com as linhas): evita registro duplicado.
    execute format('drop trigger if exists gos_auditar_exclusao on public.%I', r.tabela);
  end loop;
end $$;

-- ---------------------------------------------------------------- leitura pela tela
-- Quem aparece no histórico (para o filtro "Quem"). Respeita a RLS: só gestores veem algo.
create or replace function public.fn_historico_usuarios()
returns table (ator uuid, nome text, email text)
language sql stable security invoker set search_path = '' as $$
  select distinct on (a.ator) a.ator, a.ator_nome, a.ator_email
    from public.auditoria_acesso a
   where a.ator is not null and a.ator_email is not null
   order by a.ator, a.criado_em desc;
$$;
revoke all on function public.fn_historico_usuarios() from public, anon;
grant execute on function public.fn_historico_usuarios() to authenticated;
