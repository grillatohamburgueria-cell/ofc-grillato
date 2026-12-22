-- NÃO APLICADA. Revisar antes de rodar.
-- Cadastro de insumos só por gestor.
--
-- Situação verificada em produção (pg_policies, 22/12/2026): a tabela insumos tem só
-- auth_all (permissiva) + gos_somente_autorizados (restritiva). NÃO há gos_block_operador,
-- então hoje um operador consegue alterar o cadastro direto pela API. A tela nova
-- (CMV → Insumos → Editar/Novo) já esconde os botões do operador, mas a regra precisa estar no banco.
--
-- Por que não usar gos_block_operador (restritiva FOR ALL/UPDATE): operadores PRECISAM gravar em
-- insumos para mexer no estoque e no custo (app_mov, app_ajuste, app_entrada_bipe,
-- fn_contagem_finalizar, app_set_codigo_barras... rodam com o login do operador e fazem
-- UPDATE insumos SET estoque_atual / custo_unitario / codigo_barras). Bloquear o UPDATE inteiro
-- quebraria contagem, perdas e entradas. Por isso o bloqueio é por coluna, num gatilho:
-- operador não cria, não apaga e não muda as colunas de CADASTRO.
-- Conferido: nenhuma função do banco muda essas colunas; só app_novo_insumo faz INSERT
-- (chamada pelo painel-ops só para admin, com a chave de serviço, sem JWT de operador).

create or replace function seguranca.trg_insumos_cadastro_so_gestor()
returns trigger language plpgsql set search_path = public, seguranca as $$
begin
  if auth.uid() is null or not public.gos_is_operador() then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT' then
    raise exception 'Só gestores cadastram insumos.' using errcode = '42501';
  elsif tg_op = 'DELETE' then
    raise exception 'Só gestores apagam insumos.' using errcode = '42501';
  elsif (new.nome, new.categoria_id, new.unidade_compra, new.unidade_uso, new.fator_conversao,
         new.estoque_minimo, new.fornecedor_principal_id, new.ativo)
        is distinct from
        (old.nome, old.categoria_id, old.unidade_compra, old.unidade_uso, old.fator_conversao,
         old.estoque_minimo, old.fornecedor_principal_id, old.ativo) then
    raise exception 'Só gestores alteram o cadastro do insumo (nome, unidades, conversão, mínimo, fornecedor, ativo).' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists gos_cadastro_so_gestor on public.insumos;
create trigger gos_cadastro_so_gestor
  before insert or update or delete on public.insumos
  for each row execute function seguranca.trg_insumos_cadastro_so_gestor();
