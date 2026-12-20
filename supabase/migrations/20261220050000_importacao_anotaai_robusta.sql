-- Importação de pedidos do Anota Aí feita no banco (mais robusta que o insert via REST da edge function).
-- Motivo: desde 18/09/2026 o POST em /rest/v1/pedidos da função webhook-anotaai voltava 400 (SQLSTATE 21000)
-- e a função marcava o evento como processado sem erro. 633 pedidos ficaram de fora.

create or replace function public.fn_norm_produto(t text)
returns text language sql immutable set search_path = public, extensions as $$
  select trim(regexp_replace(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(lower(unaccent(coalesce(t,''))), '\([^)]*(acompanha|mais vendido)[^)]*\)', ' ', 'g'),
        '[^a-z0-9]+', ' ', 'g'),
      '\m(burguer|refrigerante|original|mineral|crystal|garrafa|descartavel)\M', ' ', 'g'),
    '\msem acucar\M', 'zero', 'g'),
  '\s+', ' ', 'g'))
  -- "para 2" e "pra 2" viram a mesma coisa
$$;

create or replace function public.fn_importar_evento_anotaai(p_evento uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  e record; o jsonb; ref text; v_ped uuid; v_cli uuid; v_canal text; v_tipo text;
  it jsonb; v_nome text; v_ext text; v_norm text; v_prod uuid; v_qtd numeric; v_total numeric;
  n_itens int := 0; n_novos int := 0; v_sub numeric := 0; v_desc numeric := 0; v_obs text := null;
begin
  select * into e from anotaai_eventos where id = p_evento;
  if not found then return jsonb_build_object('erro','evento não encontrado'); end if;
  o := coalesce(e.payload->'order', e.payload->'pedido', e.payload);
  ref := coalesce(nullif(o->>'id',''), nullif(o->>'_id',''), e.pedido_ref);

  if ref is not null and exists (select 1 from pedidos where numero_pedido = ref) then
    update anotaai_eventos set processado = true, erro = 'pedido ja lancado (ignorado para nao duplicar)' where id = p_evento;
    return jsonb_build_object('aviso','duplicado','pedido',ref);
  end if;
  if jsonb_typeof(o->'items') is distinct from 'array' or jsonb_array_length(o->'items') = 0 then
    update anotaai_eventos set processado = true, erro = 'sem itens reconhecidos' where id = p_evento;
    return jsonb_build_object('aviso','sem itens');
  end if;

  begin
    v_canal := case when lower(coalesce(o->>'salesChannel','')) like '%ifood%' then 'ifood' else 'anotaai' end;
    v_tipo := case upper(coalesce(o->>'type', e.tipo, '')) when 'TAKE' then 'retirada' when 'LOCAL' then 'local' else 'delivery' end;
    select coalesce(sum((d->>'amount')::numeric),0) into v_desc from jsonb_array_elements(coalesce(o->'discounts','[]'::jsonb)) d;
    select coalesce(sum(coalesce((i->>'total')::numeric, (i->>'price')::numeric * coalesce((i->>'quantity')::numeric,1))),0) into v_sub
      from jsonb_array_elements(o->'items') i;

    -- cliente (mesma regra da função antiga: por telefone)
    if coalesce(o->'customer'->>'phone','') <> '' then
      select id into v_cli from clientes where telefone = o->'customer'->>'phone' limit 1;
      if v_cli is null then
        insert into clientes (nome, telefone, documento, origem)
        values (nullif(o->'customer'->>'name',''), o->'customer'->>'phone', nullif(o->'customer'->>'taxPayerIdentificationNumber',''), 'anotaai')
        returning id into v_cli;
      end if;
    end if;

    insert into pedidos (numero_pedido, data_pedido, canal, subtotal, taxa_entrega, taxa_plataforma, desconto, total, status, tipo_entrega, cliente_id, observacoes)
    values (ref, coalesce((o->>'createdAt')::timestamptz, e.recebido_em), v_canal, v_sub,
            coalesce((o->>'deliveryFee')::numeric, 0), null, v_desc,
            coalesce((o->>'total')::numeric, v_sub - v_desc + coalesce((o->>'deliveryFee')::numeric,0)),
            'concluido', v_tipo, v_cli, 'Importado via Anota AI')
    returning id into v_ped;

    for it in select * from jsonb_array_elements(o->'items') loop
      v_nome := trim(coalesce(it->>'name', it->>'nome', ''));
      v_ext := coalesce(nullif(it->>'externalId',''), nullif(it->>'internalId',''));
      v_norm := replace(' '||fn_norm_produto(v_nome)||' ', ' para ', ' pra ');
      v_qtd := coalesce((it->>'quantity')::numeric, 1);
      v_total := coalesce((it->>'total')::numeric, (it->>'price')::numeric * v_qtd, 0);
      v_prod := null;
      if v_ext is not null then select id into v_prod from produtos where codigo_externo = v_ext limit 1; end if;
      if v_prod is null then
        select id into v_prod from produtos
        where replace(' '||fn_norm_produto(nome)||' ', ' para ', ' pra ') = v_norm
        order by ativo desc, created_at limit 1;
      end if;
      if v_prod is null and v_nome <> '' then
        insert into produtos (nome, preco_venda, ativo, codigo_externo, descricao)
        values (v_nome, coalesce((it->>'price')::numeric, 0), true, v_ext,
                'Criado automaticamente pela importação do Anota Aí. Revisar ficha técnica e custo.')
        returning id into v_prod;
        n_novos := n_novos + 1;
      elsif v_ext is not null then
        update produtos set codigo_externo = v_ext where id = v_prod and codigo_externo is null
          and not exists (select 1 from produtos where codigo_externo = v_ext);
      end if;
      insert into itens_pedido (pedido_id, produto_id, quantidade, preco_unitario, preco_total, observacoes)
      values (v_ped, v_prod, greatest(1, round(v_qtd)::int), case when v_qtd > 0 then v_total / v_qtd else v_total end, v_total,
              nullif((select string_agg(s->>'name', ', ') from jsonb_array_elements(coalesce(it->'subItems','[]'::jsonb)) s where coalesce(s->>'name','') <> ''), ''));
      n_itens := n_itens + 1;
    end loop;

    update anotaai_eventos set processado = true, erro = null where id = p_evento;
    return jsonb_build_object('ok', true, 'pedido', ref, 'itens', n_itens, 'produtos_novos', n_novos);
  exception when others then
    update anotaai_eventos set processado = false, erro = left('ERRO importacao: '||sqlstate||' '||sqlerrm, 500) where id = p_evento;
    return jsonb_build_object('erro', sqlerrm, 'sqlstate', sqlstate);
  end;
end $$;

revoke execute on function public.fn_importar_evento_anotaai(uuid) from public, anon, authenticated;
grant execute on function public.fn_importar_evento_anotaai(uuid) to service_role;
revoke execute on function public.fn_norm_produto(text) from anon;
