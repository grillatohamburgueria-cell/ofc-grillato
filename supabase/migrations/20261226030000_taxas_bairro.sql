-- Tabela de taxas de entrega por bairro (o que o cliente paga e o que o entregador recebe por bairro).
-- Tela: Entregas → Taxas por bairro. Serve de referência para cadastrar no Anota Aí/iFood (cliente)
-- e na Foody (entregador), e para conferir se a entrega foi cobrada certo (compara com v_entregas_resumo).
-- Não é cobrança automática: é a tabela de referência da loja.

create table if not exists public.taxas_bairro (
  id uuid primary key default gen_random_uuid(),
  bairro text not null,
  bairro_norm text generated always as (public.fn_foody_norm(bairro)) stored,
  km_referencia numeric,              -- distância aproximada (raio), só referência
  taxa_cliente numeric not null default 0,   -- o que o cliente paga
  taxa_entregador numeric not null default 0,-- o que o entregador recebe
  ativo boolean not null default true,
  observacao text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists taxas_bairro_norm_uk on public.taxas_bairro (bairro_norm);

alter table public.taxas_bairro enable row level security;
drop policy if exists auth_all on public.taxas_bairro;
create policy auth_all on public.taxas_bairro for all to authenticated using (true) with check (true);
drop policy if exists gos_block_operador on public.taxas_bairro;
create policy gos_block_operador on public.taxas_bairro as restrictive for all to authenticated using (not gos_is_operador()) with check (not gos_is_operador());
drop policy if exists gos_somente_autorizados on public.taxas_bairro;
create policy gos_somente_autorizados on public.taxas_bairro as restrictive for all to authenticated using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.taxas_bairro from anon, public;
grant select, insert, update, delete on public.taxas_bairro to authenticated;
grant all on public.taxas_bairro to service_role;

-- Semente: 13 bairros tirados do relatório da Foody (distância em raio). Loja fica = cliente − entregador.
insert into public.taxas_bairro (bairro, km_referencia, taxa_cliente, taxa_entregador, observacao) values
  ('Jardim Casa Grande', 0.1, 0, 3, 'Perto: entrega grátis pro cliente'),
  ('Conjunto Ulisses Guimarães', 0.2, 0, 3, 'Perto: entrega grátis pro cliente'),
  ('Jardim Nova Baroneza', 0.5, 0, 3, 'Perto: entrega grátis pro cliente'),
  ('Jardim Santo Antônio', 0.6, 0, 3, 'Perto: entrega grátis pro cliente'),
  ('Jardim do Sol', 0.7, 0, 3, 'Perto: entrega grátis pro cliente'),
  ('Vila Brasil', 1.1, 4, 3, null),
  ('Jardim Columbia IV', 2.6, 7, 5, null),
  ('Jardim San Rafael II', 3.0, 7, 5, null),
  ('Jardim Morumbi', 3.4, 9, 6, null),
  ('Tereza Bononi', 4.3, 9, 6, null),
  ('Jardim Primavera', 4.7, 10, 7, null),
  ('Jardim Baroneza', 4.7, 10, 7, null),
  ('Jardim Petrópolis', 4.8, 10, 7, null)
on conflict (bairro_norm) do nothing;

notify pgrst, 'reload schema';
