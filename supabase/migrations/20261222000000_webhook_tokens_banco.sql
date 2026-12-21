-- Senhas dos webhooks guardadas no banco só como SHA-256 (o valor nunca é gravado aqui).
-- Usado quando o segredo correspondente não existe nas Edge Functions.
-- O hash de cada webhook é inserido direto no banco, fora do repositório.
create table if not exists seguranca.webhook_tokens (
  nome text primary key,
  hash text not null check (hash ~ '^[0-9a-f]{64}$'),
  atualizado_em timestamptz not null default now()
);
revoke all on seguranca.webhook_tokens from public, anon, authenticated;
create or replace function public.fn_webhook_token_hash(p_nome text)
returns text language sql stable security definer set search_path = '' as $$
  select hash from seguranca.webhook_tokens where nome = p_nome;
$$;
revoke all on function public.fn_webhook_token_hash(text) from public, anon, authenticated;
grant execute on function public.fn_webhook_token_hash(text) to service_role;
