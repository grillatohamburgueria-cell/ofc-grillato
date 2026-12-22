-- Contagem: itens que não estavam na lista da contagem aberta.
--
-- A contagem tira uma "foto" dos insumos ativos quando é aberta (inventario_itens).
-- Até aqui fn_contagem_registrar só fazia UPDATE nessas linhas: um insumo cadastrado na hora
-- (ou criado depois que a contagem abriu) era ignorado sem aviso.
--
-- Agora: se o UPDATE não acha a linha, há quantidade e o insumo existe e está ativo,
-- a linha é criada nesta contagem com os mesmos campos que o UPDATE preenche
-- (saldo do sistema no momento, custo, fator, quem contou e quando) e conta no retorno.
-- Quantidade vazia de item fora da lista continua sendo ignorada (não cria linha vazia).
--
-- Conferido em produção (22/12/2026):
--   * inventario_itens: estoque_teorico NOT NULL sem default; custo_unitario/fator NOT NULL com
--     default; diferenca é coluna gerada; UNIQUE (sessao_id, insumo_id).
--   * fn_contagem_registrar e fn_contagem_finalizar: SECURITY INVOKER, search_path public, pg_temp,
--     EXECUTE só para authenticated e service_role. Mantido igual.
--   * fn_contagem_finalizar percorre TODAS as linhas da sessão com quantidade, então as linhas
--     criadas aqui entram no ajuste de estoque sem mudança nela.

create or replace function public.fn_contagem_registrar(p_sessao uuid, p_itens jsonb, p_responsavel text default null)
returns integer
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare v_status text; it jsonb; v_id uuid; v_qtd numeric; v_n int := 0; v_resp text := nullif(left(trim(coalesce(p_responsavel, '')), 60), '');
begin
  select status into v_status from inventario_sessoes where id = p_sessao for update;
  if v_status is null then raise exception 'Contagem não encontrada'; end if;
  if v_status <> 'aberta' then raise exception 'Esta contagem já foi finalizada ou cancelada'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista de itens inválida'; end if;

  for it in select * from jsonb_array_elements(p_itens) loop
    v_id := (it->>'insumo_id')::uuid;
    v_qtd := nullif(it->>'quantidade', '')::numeric;
    if v_qtd is not null and (v_qtd < 0 or v_qtd > 1000000) then raise exception 'Quantidade inválida'; end if;
    update inventario_itens ii set
      qtd_contada = v_qtd,
      recontagem = null,
      estoque_teorico = case when v_qtd is null then ii.estoque_teorico else coalesce(i.estoque_atual, 0) end,
      custo_unitario = coalesce(i.custo_unitario, 0),
      fator = coalesce(nullif(i.fator_conversao, 0), 1),
      teorico_em = case when v_qtd is null then null else now() end,
      contado_em = case when v_qtd is null then null else now() end,
      contado_por = case when v_qtd is null then null else v_resp end,
      contado_por_usuario = case when v_qtd is null then null else auth.uid() end
    from insumos i
    where ii.sessao_id = p_sessao and ii.insumo_id = v_id and i.id = ii.insumo_id;
    if found then
      v_n := v_n + 1;
    elsif v_qtd is not null then
      -- Fora da lista desta contagem (insumo novo ou criado depois da abertura): entra agora.
      insert into inventario_itens
        (sessao_id, insumo_id, qtd_contada, recontagem, estoque_teorico, custo_unitario, fator,
         teorico_em, contado_em, contado_por, contado_por_usuario)
      select p_sessao, i.id, v_qtd, null, coalesce(i.estoque_atual, 0), coalesce(i.custo_unitario, 0),
             coalesce(nullif(i.fator_conversao, 0), 1), now(), now(), v_resp, auth.uid()
        from insumos i
       where i.id = v_id and coalesce(i.ativo, true)
      on conflict (sessao_id, insumo_id) do nothing;
      if found then v_n := v_n + 1; end if;
    end if;
  end loop;

  update inventario_sessoes
     set itens_contados = (select count(*) from inventario_itens where sessao_id = p_sessao and qtd_contada is not null)
   where id = p_sessao;
  return v_n;
end $function$;

revoke execute on function public.fn_contagem_registrar(uuid, jsonb, text) from public, anon;
grant execute on function public.fn_contagem_registrar(uuid, jsonb, text) to authenticated, service_role;

notify pgrst, 'reload schema';
