-- Importar no ERP o "Relatório detalhado" de entregas do Foody Delivery (.xls antigo, lido NO APARELHO).
-- Tela: Entregas → Importar relatório Foody (src/modules/entregas/ImportarFoody.tsx).
--
-- O arquivo é lido no navegador do lojista. Endereço, complemento, telefone, e-mail, nome do cliente,
-- detalhes do pedido e observações são DESCARTADOS antes de enviar e não existem aqui. Guardamos só:
-- número do pedido, data, situação, distância (km), nome do entregador, taxa do entregador (valor_pago),
-- taxa de entrega do cliente (taxa_cobrada) e quando foi entregue.
--
-- Mapa (relatório → tabela entregas):
--   numero_pedido   ← "N Pedido"
--   data            ← dia da "Data e hora" do pedido (fuso America/Sao_Paulo) — mantém a noite junta
--   distancia_km    ← "Distância em rota (km)" (se vazia, "Distância em raio (km)")
--   taxa_cobrada    ← "Taxa de entrega" (o que o cliente pagou)
--   valor_pago      ← "Taxa do entregador" (o que o entregador recebeu)
--   entregador_foody← "Entregador"
--   entregue_em     ← "Data e horario (entregue)"
--   origem          ← 'foody_relatorio'
--   quem_entregou   ← 'loja' (entrega da própria loja pela malha do Foody)
--   colaborador_id  ← casado por foody_entregadores (nome normalizado), quando houver vínculo
--
-- Reimportar o MESMO período NÃO duplica: numero_pedido já é único na tabela (entregas_pedido_uk).
-- Linha que já existe e é 'foody_relatorio' é ATUALIZADA; linha de origem manual (ou do webhook 'foody')
-- NUNCA é tocada — fica como "já registrada". Só grava Finalizado/Entregue; cancelada/rejeitada é ignorada.
--
-- Idempotente: CREATE OR REPLACE / IF NOT EXISTS. Não altera dados existentes.

-- ═══════════ 1. Função de importação (gestor) ═══════════
create or replace function public.fn_entregas_importar_foody(p_itens jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, seguranca, pg_temp
as $$
declare
  it jsonb;
  v_num text;
  v_sit text;
  v_data date;
  v_km numeric;
  v_entregador text;
  v_taxa_ent numeric;     -- valor_pago (taxa do entregador)
  v_taxa_cli numeric;     -- taxa_cobrada (taxa de entrega do cliente)
  v_entregue timestamptz;
  v_canal text;
  v_colab uuid;
  v_orig text;
  v_importadas int := 0;
  v_atualizadas int := 0;
  v_ignoradas int := 0;         -- cancelada/rejeitada/sem número
  v_ja_registradas int := 0;    -- número já existe em linha de outra origem (manual/webhook)
  v_ini date := null;
  v_fim date := null;
begin
  -- Só o gestor autorizado importa.
  perform seguranca.exigir_gestor();

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'Nada para importar.' using errcode = '22023';
  end if;

  for it in select * from jsonb_array_elements(p_itens)
  loop
    v_sit := public.fn_foody_norm(it->>'situacao');
    v_num := nullif(trim(coalesce(it->>'numero_pedido', '')), '');

    -- Só Finalizado/Entregue; sem número não dá para casar.
    if v_sit not in ('finalizado', 'entregue') then
      v_ignoradas := v_ignoradas + 1;
      continue;
    end if;
    if v_num is null then
      v_ignoradas := v_ignoradas + 1;
      continue;
    end if;

    v_data := nullif(it->>'data', '')::date;
    if v_data is null then
      v_ignoradas := v_ignoradas + 1;
      continue;
    end if;
    v_km := nullif(it->>'km', '')::numeric;
    v_entregador := nullif(trim(coalesce(it->>'entregador', '')), '');
    v_taxa_ent := nullif(it->>'taxa_entregador', '')::numeric;
    v_taxa_cli := nullif(it->>'taxa_cliente', '')::numeric;
    v_entregue := nullif(it->>'entregue_em', '')::timestamptz;
    v_canal := nullif(trim(coalesce(it->>'canal', '')), '');

    -- Vínculo do entregador (nome normalizado) → colaborador.
    v_colab := null;
    if v_entregador is not null then
      select fe.colaborador_id into v_colab
        from public.foody_entregadores fe
       where fe.nome_norm = public.fn_foody_norm(v_entregador)
       limit 1;
    end if;

    -- numero_pedido é único na tabela: procura por ele.
    v_orig := null;
    select e.origem into v_orig from public.entregas e where e.numero_pedido = v_num limit 1;

    if v_orig is null then
      -- Novo: grava.
      insert into public.entregas
        (data, numero_pedido, canal, quem_entregou, colaborador_id, distancia_km, taxa_cobrada, valor_pago,
         entregador_foody, entregue_em, origem, registrado_por)
      values
        (v_data, v_num, coalesce(v_canal, 'outro'), 'loja', v_colab, v_km, v_taxa_cli, v_taxa_ent,
         v_entregador, v_entregue, 'foody_relatorio', 'Relatório Foody');
      v_importadas := v_importadas + 1;
    elsif v_orig = 'foody_relatorio' then
      -- Já importado antes: atualiza (reimportar o mesmo período não duplica).
      update public.entregas e set
        data = v_data,
        canal = coalesce(v_canal, e.canal),
        distancia_km = v_km,
        taxa_cobrada = v_taxa_cli,
        valor_pago = v_taxa_ent,
        entregador_foody = v_entregador,
        entregue_em = v_entregue,
        colaborador_id = coalesce(v_colab, e.colaborador_id),
        quem_entregou = 'loja',
        updated_at = now()
      where e.numero_pedido = v_num;
      v_atualizadas := v_atualizadas + 1;
    else
      -- Linha de origem manual ou do webhook: nunca mexe.
      v_ja_registradas := v_ja_registradas + 1;
      continue;
    end if;

    if v_ini is null or v_data < v_ini then v_ini := v_data; end if;
    if v_fim is null or v_data > v_fim then v_fim := v_data; end if;
  end loop;

  return jsonb_build_object(
    'importadas', v_importadas,
    'atualizadas', v_atualizadas,
    'ignoradas', v_ignoradas,
    'ja_registradas', v_ja_registradas,
    'periodo_inicio', v_ini,
    'periodo_fim', v_fim
  );
end $$;

revoke execute on function public.fn_entregas_importar_foody(jsonb) from public, anon;
grant execute on function public.fn_entregas_importar_foody(jsonb) to authenticated, service_role;

-- ═══════════ 2. Resumo por dia e por entregador ═══════════
-- "quanto o entregador X recebeu no dia Y": n_entregas, taxa do cliente, pago ao entregador,
-- km total e loja_fica = taxa_cobrada − valor_pago. security_invoker: usa a RLS de quem consulta.
create or replace view public.v_entregas_resumo
with (security_invoker = true) as
select
  e.data,
  coalesce(c.nome, e.entregador_foody, 'Sem entregador') as entregador,
  e.colaborador_id,
  e.entregador_foody,
  count(*)::int                                   as n_entregas,
  coalesce(sum(e.taxa_cobrada), 0)                as taxa_cobrada,
  coalesce(sum(e.valor_pago), 0)                  as valor_pago,
  coalesce(sum(e.distancia_km), 0)                as km_total,
  coalesce(sum(e.taxa_cobrada), 0) - coalesce(sum(e.valor_pago), 0) as loja_fica
from public.entregas e
left join public.colaboradores c on c.id = e.colaborador_id
group by e.data, coalesce(c.nome, e.entregador_foody, 'Sem entregador'), e.colaborador_id, e.entregador_foody;

revoke all on public.v_entregas_resumo from anon, public;
grant select on public.v_entregas_resumo to authenticated, service_role;

-- ═══════════ 3. Config de combustível (custo por km = preço do litro ÷ km por litro) ═══════════
-- Fica em configuracoes (bloqueada para o operador). Cria o padrão só se ainda não existir.
insert into public.configuracoes (chave, valor, descricao)
select 'combustivel_entrega',
       jsonb_build_object('preco_litro', 6.52, 'km_por_litro', 35),
       'Custo de combustível das entregas: preço do litro e km por litro (custo por km = preço ÷ km/l).'
where not exists (select 1 from public.configuracoes where chave = 'combustivel_entrega');

-- ═══════════ 4. RLS ═══════════
-- A tabela `entregas` JÁ tem RLS (auth_all + gos_somente_autorizados, migração 20261221070000).
-- NÃO recebe gos_block_operador DE PROPÓSITO: a cozinha (operador) usa "Entregas do dia".
-- Os valores de dinheiro ficam escondidos na tela para o operador, igual ao resto do módulo.
-- Portanto nada a mudar aqui na RLS de entregas.

-- Atualiza o cache do PostgREST.
notify pgrst, 'reload schema';
