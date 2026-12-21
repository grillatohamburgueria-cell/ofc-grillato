-- Token do webhook do Foody guardado no banco só como SHA-256 (o valor em si nunca é gravado).
-- Usado quando o segredo FOODY_WEBHOOK_TOKEN não existe nas Edge Functions.
create table if not exists seguranca.foody_token (
  id int primary key default 1 check (id = 1),
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  atualizado_em timestamptz not null default now()
);
revoke all on seguranca.foody_token from public, anon, authenticated;

create or replace function public.fn_foody_token_hash()
returns text language sql stable security definer set search_path = '' as $$
  select hash from seguranca.foody_token where id = 1;
$$;
revoke all on function public.fn_foody_token_hash() from public, anon, authenticated;
grant execute on function public.fn_foody_token_hash() to service_role;
