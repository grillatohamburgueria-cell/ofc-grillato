-- Códigos de barras dos insumos (leitor USB/Bluetooth e câmera do celular).
-- Usado pelo Recebimento, Contagem e Perdas (src/lib/codigo/).
--
-- A tabela insumo_codigos JÁ EXISTE no banco (codigo único, insumo_id, tipo 'ean'|'interno',
-- descricao_embalagem, origem, criado_em) com os 53 códigos internos de insumos.codigo_barras.
-- Esta migração só completa o que falta:
--   1. fator: quantas unidades de COMPRA o código representa (fardo x lata avulsa);
--   2. created_by: quem cadastrou (preenchido pelo banco, não pelo navegador);
--   3. permissões: operador da cozinha pode CADASTRAR código novo (bipa no recebimento),
--      mas só gestor altera ou apaga;
--   4. semente: copia insumos.codigo_barras / insumos.ean13 que ainda não estiverem na tabela.
-- Idempotente: pode rodar de novo sem estragar nada.

-- Garante a tabela caso este arquivo rode num banco novo (no atual ela já existe).
create table if not exists public.insumo_codigos (
  id uuid primary key default gen_random_uuid(),
  insumo_id uuid not null references public.insumos(id) on delete cascade,
  codigo text not null unique,
  tipo text not null default 'ean' check (tipo in ('ean', 'interno')),
  descricao_embalagem text,
  origem text not null default 'manual',
  criado_em timestamptz not null default now()
);
create index if not exists ix_insumo_codigos on public.insumo_codigos (insumo_id);

alter table public.insumo_codigos
  add column if not exists fator numeric not null default 1,
  add column if not exists created_by uuid default auth.uid();

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'insumo_codigos_fator_positivo') then
    alter table public.insumo_codigos add constraint insumo_codigos_fator_positivo check (fator > 0 and fator <= 100000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'insumo_codigos_codigo_formato') then
    -- Sem espaços nem caracteres de controle; até 120 caracteres (QR de etiqueta interna).
    alter table public.insumo_codigos add constraint insumo_codigos_codigo_formato
      check (length(codigo) between 3 and 120 and codigo !~ '[[:space:][:cntrl:]]') not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'insumo_codigos_descricao_tam') then
    alter table public.insumo_codigos add constraint insumo_codigos_descricao_tam
      check (descricao_embalagem is null or length(descricao_embalagem) <= 120) not valid;
  end if;
end $$;

-- Quem cadastrou vem do login, nunca do que o navegador manda. Operador não escolhe a origem.
create or replace function public.trg_insumo_codigos_autor()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.criado_em := now();
    new.codigo := btrim(new.codigo);
  else
    -- Autor e data de criação não mudam.
    new.created_by := old.created_by;
    new.criado_em := old.criado_em;
  end if;
  return new;
end $$;
revoke all on function public.trg_insumo_codigos_autor() from public, anon, authenticated;

drop trigger if exists insumo_codigos_autor on public.insumo_codigos;
create trigger insumo_codigos_autor before insert or update on public.insumo_codigos
  for each row execute function public.trg_insumo_codigos_autor();

-- ── Regras de acesso (RLS) ──
-- Antes: auth_all (qualquer logado fazia tudo). Agora:
--   ler e cadastrar: qualquer logado autorizado (inclusive operador);
--   alterar e apagar: só gestor (não-operador).
-- A restritiva gos_somente_autorizados continua valendo para tudo.
alter table public.insumo_codigos enable row level security;

drop policy if exists auth_all on public.insumo_codigos;
drop policy if exists codigos_ler on public.insumo_codigos;
drop policy if exists codigos_cadastrar on public.insumo_codigos;
drop policy if exists codigos_alterar_gestor on public.insumo_codigos;
drop policy if exists codigos_apagar_gestor on public.insumo_codigos;

create policy codigos_ler on public.insumo_codigos for select to authenticated using (true);
create policy codigos_cadastrar on public.insumo_codigos for insert to authenticated with check (true);
create policy codigos_alterar_gestor on public.insumo_codigos for update to authenticated
  using (not public.gos_is_operador()) with check (not public.gos_is_operador());
create policy codigos_apagar_gestor on public.insumo_codigos for delete to authenticated
  using (not public.gos_is_operador());

drop policy if exists gos_somente_autorizados on public.insumo_codigos;
create policy gos_somente_autorizados on public.insumo_codigos as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));

revoke all on public.insumo_codigos from anon;
revoke truncate, references, trigger on public.insumo_codigos from authenticated;
grant select, insert, update, delete on public.insumo_codigos to authenticated;

-- ── Semente: códigos já preenchidos no cadastro do insumo ──
insert into public.insumo_codigos (insumo_id, codigo, tipo, origem, descricao_embalagem)
select i.id, btrim(i.ean13), 'ean', 'migracao', null
from public.insumos i
where nullif(btrim(i.ean13), '') is not null
on conflict (codigo) do nothing;

insert into public.insumo_codigos (insumo_id, codigo, tipo, origem, descricao_embalagem)
select i.id, btrim(i.codigo_barras), 'interno', 'migracao', null
from public.insumos i
where nullif(btrim(i.codigo_barras), '') is not null
on conflict (codigo) do nothing;

comment on column public.insumo_codigos.fator is
  'Quantas unidades de COMPRA do insumo este código representa (ex.: 12 = fardo com 12, se a unidade de compra é lata). Padrão 1.';
comment on column public.insumo_codigos.created_by is 'Usuário que cadastrou (preenchido pelo banco).';
