-- Integração com o Foody Delivery (sistema que despacha os pedidos para os motoboys).
-- O Foody chama a edge function webhook-foody a cada mudança de uma entrega (aceita, coletada, entregue,
-- cancelada). A função guarda o aviso SEM dados do cliente em foody_eventos e, quando dá, cria/atualiza a
-- linha em entregas com o entregador — assim a tela "Entregas do dia" já aparece marcada.
--
-- Depende de 20261221070000_entregas_fechamento_caixa.sql (tabela entregas).
--
-- Quem pode o quê:
--   * Gestor: lê foody_eventos e cadastra o vínculo "nome no Foody → colaborador" (foody_entregadores).
--   * Cozinha/balcão (operador): não vê foody_eventos nem os vínculos; vê as entregas criadas pelo Foody.
--   * Só a edge function (service_role) grava foody_eventos e chama fn_foody_aplicar.
--
-- Regra de ouro: o que o gestor/cozinha marcou à mão NUNCA é trocado pelo Foody. O Foody só preenche
-- campos vazios (horários, distância, taxa) nas entregas marcadas à mão.

-- ═══════════ Normalização de nomes (mesma regra de normNome em webhook-foody/regras.ts) ═══════════
create or replace function public.fn_foody_norm(p text)
returns text language sql immutable parallel safe set search_path = public as $$
  select btrim(regexp_replace(
    translate(lower(coalesce(p, '')),
      'áàâãäåéèêëíìîïóòôõöúùûüçñý',
      'aaaaaaeeeeiiiiooooouuuucny'),
    '\s+', ' ', 'g'));
$$;
revoke execute on function public.fn_foody_norm(text) from public, anon;
grant execute on function public.fn_foody_norm(text) to authenticated, service_role;

-- ═══════════ Colunas novas em entregas ═══════════
alter table public.entregas add column if not exists origem text not null default 'manual';
do $$ begin
  alter table public.entregas add constraint entregas_origem_ck check (origem in ('manual','foody'));
exception when duplicate_object then null; end $$;
alter table public.entregas add column if not exists foody_pedido_id text check (foody_pedido_id is null or length(foody_pedido_id) <= 120);
alter table public.entregas add column if not exists entregador_foody text check (entregador_foody is null or length(entregador_foody) <= 80);
alter table public.entregas add column if not exists coletado_em timestamptz;
alter table public.entregas add column if not exists entregue_em timestamptz;
-- true = alguém trocou à mão o entregador de uma entrega que veio do Foody; o Foody não mexe mais nela.
alter table public.entregas add column if not exists ajuste_manual boolean not null default false;
create unique index if not exists entregas_foody_pedido_uk on public.entregas (foody_pedido_id) where foody_pedido_id is not null;

-- Marca ajuste_manual quando uma pessoa troca o entregador de uma entrega do Foody.
-- (fn_foody_aplicar liga a variável gos.foody_auto durante a própria gravação.)
create or replace function public.fn_trg_entregas_foody_manual()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.origem = 'foody' and coalesce(current_setting('gos.foody_auto', true), '') <> '1'
     and (new.colaborador_id is distinct from old.colaborador_id or new.quem_entregou is distinct from old.quem_entregou) then
    new.ajuste_manual := true;
  end if;
  -- Ninguém muda a origem nem os campos do Foody à mão.
  if coalesce(current_setting('gos.foody_auto', true), '') <> '1' then
    new.origem := old.origem;
    new.foody_pedido_id := old.foody_pedido_id;
    new.entregador_foody := old.entregador_foody;
  end if;
  return new;
end $$;
drop trigger if exists entregas_foody_manual on public.entregas;
create trigger entregas_foody_manual before update on public.entregas
  for each row execute function public.fn_trg_entregas_foody_manual();

-- Inserção feita pelo app (cozinha/gestor) é sempre 'manual'.
create or replace function public.fn_trg_entregas_foody_origem()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('gos.foody_auto', true), '') <> '1' then
    new.origem := 'manual';
    new.foody_pedido_id := null;
    new.entregador_foody := null;
    new.ajuste_manual := false;
  end if;
  return new;
end $$;
drop trigger if exists entregas_foody_origem on public.entregas;
create trigger entregas_foody_origem before insert on public.entregas
  for each row execute function public.fn_trg_entregas_foody_origem();

-- ═══════════ Avisos recebidos do Foody (sem dados do cliente) ═══════════
create table if not exists public.foody_eventos (
  id uuid primary key default gen_random_uuid(),
  recebido_em timestamptz not null default now(),
  chave text not null unique check (length(chave) <= 320),        -- idempotência: pedido|tipo|hora (ou hash do corpo)
  tipo_evento text check (tipo_evento is null or length(tipo_evento) <= 60),
  status text not null default 'outro' check (status in ('pendente','aceito','coletado','entregue','cancelado','outro')),
  evento_em timestamptz,                                           -- hora do evento informada pelo Foody
  pedido_externo text check (pedido_externo is null or length(pedido_externo) <= 120),  -- orderId
  pedido_display text check (pedido_display is null or length(pedido_display) <= 40),   -- orderDisplayId (número curto)
  entrega_externa text check (entrega_externa is null or length(entrega_externa) <= 120), -- deliveryId
  numero_pedido text check (numero_pedido is null or length(numero_pedido) <= 80),       -- nosso pedido (anotaai_eventos.pedido_ref) se casou
  canal text check (canal is null or canal in ('ifood','anotaai','whatsapp','balcao','outro')),
  entregador_id_foody text check (entregador_id_foody is null or length(entregador_id_foody) <= 80),
  entregador_nome text check (entregador_nome is null or length(entregador_nome) <= 80),
  colaborador_id uuid references public.colaboradores(id) on delete set null,
  distancia_km numeric check (distancia_km is null or (distancia_km >= 0 and distancia_km <= 200)),
  taxa_entrega numeric check (taxa_entrega is null or (taxa_entrega >= 0 and taxa_entrega <= 10000)),
  valor_logistica numeric check (valor_logistica is null or (valor_logistica >= 0 and valor_logistica <= 10000)),
  bairro text check (bairro is null or length(bairro) <= 80),
  cidade text check (cidade is null or length(cidade) <= 80),
  entrega_id uuid references public.entregas(id) on delete set null,
  resultado text check (resultado is null or length(resultado) <= 60),
  processado_em timestamptz,
  payload jsonb not null default '{}'::jsonb                       -- cópia do aviso com dados do cliente removidos
);
create index if not exists foody_eventos_recebido on public.foody_eventos (recebido_em desc);
create index if not exists foody_eventos_pedido on public.foody_eventos (pedido_externo);
create index if not exists foody_eventos_sem_vinculo on public.foody_eventos (resultado) where resultado = 'entregador_sem_vinculo';

-- ═══════════ Vínculo: entregador no Foody → colaborador ═══════════
create table if not exists public.foody_entregadores (
  id uuid primary key default gen_random_uuid(),
  nome_foody text not null check (length(btrim(nome_foody)) between 1 and 80),
  nome_norm text generated always as (public.fn_foody_norm(nome_foody)) stored,
  entregador_id_foody text check (entregador_id_foody is null or length(entregador_id_foody) <= 80),
  colaborador_id uuid not null references public.colaboradores(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (nome_norm)
);

-- ═══════════ RLS ═══════════
alter table public.foody_eventos enable row level security;
drop policy if exists gestor_le on public.foody_eventos;
create policy gestor_le on public.foody_eventos for select to authenticated using (not gos_is_operador());
drop policy if exists gos_somente_autorizados on public.foody_eventos;
create policy gos_somente_autorizados on public.foody_eventos as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.foody_eventos from anon, authenticated;
grant select on public.foody_eventos to authenticated;

alter table public.foody_entregadores enable row level security;
drop policy if exists auth_all on public.foody_entregadores;
create policy auth_all on public.foody_entregadores for all to authenticated using (true) with check (true);
drop policy if exists gos_block_operador on public.foody_entregadores;
create policy gos_block_operador on public.foody_entregadores as restrictive for all to authenticated
  using (not gos_is_operador()) with check (not gos_is_operador());
drop policy if exists gos_somente_autorizados on public.foody_entregadores;
create policy gos_somente_autorizados on public.foody_entregadores as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.foody_entregadores from anon;
grant select, insert, update, delete on public.foody_entregadores to authenticated;

-- ═══════════ Aplicar um aviso na tabela entregas ═══════════
-- p_colaborador: colaborador já descoberto pela edge function (vínculo ou nome). null = procura no vínculo.
-- Devolve o resultado gravado em foody_eventos.resultado.
create or replace function public.fn_foody_aplicar(p_evento uuid, p_colaborador uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  e foody_eventos;
  ent entregas;
  achou boolean := false;
  col uuid;
  res text;
  ent_id uuid;
  dia date;
begin
  select * into e from foody_eventos where id = p_evento for update;
  if not found then return 'evento_nao_encontrado'; end if;

  if e.status not in ('aceito','coletado','entregue','cancelado') then
    update foody_eventos set resultado = 'so_registro', processado_em = now() where id = e.id;
    return 'so_registro';
  end if;
  if e.pedido_externo is null and e.numero_pedido is null then
    update foody_eventos set resultado = 'sem_pedido', processado_em = now() where id = e.id;
    return 'sem_pedido';
  end if;

  perform set_config('gos.foody_auto', '1', true);

  select * into ent from entregas x
   where (e.pedido_externo is not null and x.foody_pedido_id = e.pedido_externo)
      or (e.numero_pedido is not null and x.numero_pedido = e.numero_pedido)
   order by (x.foody_pedido_id is not distinct from e.pedido_externo) desc
   limit 1 for update;
  achou := found;

  if e.status = 'cancelado' then
    if achou and ent.origem = 'foody' and ent.pagamento_id is null and not ent.ajuste_manual then
      delete from entregas where id = ent.id;
      res := 'removida_cancelada';
    else
      res := 'cancelado_sem_efeito';
      ent_id := case when achou then ent.id end;
    end if;
  else
    col := p_colaborador;
    if col is null then
      select m.colaborador_id into col from foody_entregadores m
       where (e.entregador_id_foody is not null and m.entregador_id_foody = e.entregador_id_foody)
          or (e.entregador_nome is not null and m.nome_norm = fn_foody_norm(e.entregador_nome))
       order by (m.entregador_id_foody is not distinct from e.entregador_id_foody) desc
       limit 1;
    end if;

    if achou then
      update entregas set
        foody_pedido_id  = coalesce(foody_pedido_id, e.pedido_externo),
        entregador_foody = coalesce(e.entregador_nome, entregador_foody),
        coletado_em      = coalesce(coletado_em, case when e.status = 'coletado' then e.evento_em end),
        entregue_em      = coalesce(entregue_em, case when e.status = 'entregue' then e.evento_em end),
        distancia_km     = coalesce(distancia_km, e.distancia_km),
        taxa_cobrada     = coalesce(taxa_cobrada, e.taxa_entrega),
        bairro           = coalesce(bairro, e.bairro),
        -- Só troca o entregador do que o próprio Foody criou, sem ajuste manual e ainda não pago.
        colaborador_id   = case when origem = 'foody' and not ajuste_manual and pagamento_id is null and col is not null
                                then col else colaborador_id end
      where id = ent.id;
      ent_id := ent.id;
      res := case when ent.origem = 'foody' then 'atualizada' else 'completou_manual' end;
    elsif col is null then
      res := 'entregador_sem_vinculo';
    else
      dia := (coalesce(e.evento_em, e.recebido_em) at time zone 'America/Sao_Paulo')::date;
      begin
        insert into entregas (data, numero_pedido, canal, quem_entregou, colaborador_id, bairro, distancia_km, taxa_cobrada,
                              registrado_por, registrado_por_usuario, origem, foody_pedido_id, entregador_foody,
                              coletado_em, entregue_em, observacao)
        values (dia, e.numero_pedido, coalesce(e.canal, 'outro'), 'loja', col, e.bairro, e.distancia_km, e.taxa_entrega,
                'Foody (automático)', null, 'foody', e.pedido_externo, e.entregador_nome,
                case when e.status = 'coletado' then e.evento_em end,
                case when e.status = 'entregue' then e.evento_em end,
                case when e.numero_pedido is null and e.pedido_display is not null then left('Foody: pedido ' || e.pedido_display, 200) end)
        returning id into ent_id;
        res := 'criada';
      exception when unique_violation then
        res := 'duplicado_concorrente';  -- outro aviso do mesmo pedido gravou ao mesmo tempo; o próximo completa
      end;
    end if;
  end if;

  perform set_config('gos.foody_auto', '', true);
  update foody_eventos set resultado = res, entrega_id = ent_id, colaborador_id = coalesce(col, colaborador_id), processado_em = now()
   where id = e.id;
  return res;
end $$;
revoke execute on function public.fn_foody_aplicar(uuid, uuid) from public, anon, authenticated;
grant execute on function public.fn_foody_aplicar(uuid, uuid) to service_role;

-- Quando o gestor vincula um nome, os avisos que estavam esperando esse vínculo viram entregas.
create or replace function public.fn_trg_foody_vinculo()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select id from foody_eventos
     where resultado = 'entregador_sem_vinculo'
       and ((new.entregador_id_foody is not null and entregador_id_foody = new.entregador_id_foody)
            or fn_foody_norm(entregador_nome) = new.nome_norm)
     order by coalesce(evento_em, recebido_em)
     limit 2000
  loop
    perform public.fn_foody_aplicar(r.id, new.colaborador_id);
  end loop;
  return new;
end $$;
revoke execute on function public.fn_trg_foody_vinculo() from public, anon, authenticated;
drop trigger if exists foody_vinculo on public.foody_entregadores;
create trigger foody_vinculo after insert or update of colaborador_id, nome_foody, entregador_id_foody on public.foody_entregadores
  for each row execute function public.fn_trg_foody_vinculo();

-- Limpeza: avisos com mais de 180 dias podem ser apagados pelo gestor do banco (não há rotina automática).
comment on table public.foody_eventos is 'Avisos do Foody Delivery (webhook-foody), sem dados pessoais do cliente. Só service_role grava.';
comment on table public.foody_entregadores is 'Vínculo nome do entregador no Foody → colaborador (gestor).';
