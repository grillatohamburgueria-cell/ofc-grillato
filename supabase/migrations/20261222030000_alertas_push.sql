-- Alertas no celular (Web Push, sem serviço pago).
-- Usado pela edge function `alertas` e pela tela Sistema → Alertas no celular (src/modules/sistema).
-- NÃO APLICAR sem o diretor geral. Pode rodar de novo sem estragar nada.
--
-- 1. push_inscricoes ...... aparelhos que aceitaram receber alertas (cada pessoa vê e mexe só nos seus)
-- 2. alertas_enviados ..... o que já foi enviado hoje para cada aparelho (não repetir); só a função lê
-- 3. seguranca.vapid_chaves  chave privada VAPID guardada só no servidor (alternativa aos Secrets)
-- 4. código da rotina ..... configuracoes 'alertas_cron_token' (o app não lê: a regra
--                           gos_config_sem_segredos esconde chaves com "token")
-- 5. agendamentos (pg_cron roda em UTC; São Paulo = UTC−3, sem horário de verão)

-- ═══════════ 1. Aparelhos inscritos ═══════════
create table if not exists public.push_inscricoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{16,40}$'),
  aparelho text not null default 'Aparelho' check (length(trim(aparelho)) between 1 and 60),
  prefs jsonb not null default '{}'::jsonb check (jsonb_typeof(prefs) = 'object'),
  created_at timestamptz not null default now(),
  last_ok timestamptz,
  ultimo_erro text check (ultimo_erro is null or length(ultimo_erro) <= 200),
  falhas int not null default 0
);
create index if not exists push_inscricoes_user on public.push_inscricoes (user_id);

alter table public.push_inscricoes enable row level security;
drop policy if exists push_proprias on public.push_inscricoes;
create policy push_proprias on public.push_inscricoes for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists gos_somente_autorizados on public.push_inscricoes;
create policy gos_somente_autorizados on public.push_inscricoes as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.push_inscricoes from anon, authenticated;
-- O app lê os próprios aparelhos, troca nome/preferências e remove. Inscrever é pela função abaixo.
grant select, delete on public.push_inscricoes to authenticated;
grant update (aparelho, prefs) on public.push_inscricoes to authenticated;
grant all on public.push_inscricoes to service_role;

-- Inscreve (ou atualiza) este aparelho para a pessoa logada. O endereço de push é secreto e
-- só o navegador que o criou conhece: se ele estava com outra conta (aparelho compartilhado),
-- passa a ser desta.
create or replace function public.fn_push_inscrever(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null or not seguranca.usuario_autorizado() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 1000 then raise exception 'Endereço de push inválido'; end if;
  delete from public.push_inscricoes where endpoint = p_endpoint and user_id <> v_uid;
  if (select count(*) from public.push_inscricoes where user_id = v_uid and endpoint <> p_endpoint) >= 10 then
    raise exception 'Limite de 10 aparelhos. Remova um aparelho antigo.';
  end if;
  insert into public.push_inscricoes (user_id, endpoint, p256dh, auth, aparelho)
  values (v_uid, p_endpoint, p_p256dh, p_auth, coalesce(nullif(left(trim(coalesce(p_aparelho, '')), 60), ''), 'Aparelho'))
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth,
    aparelho = coalesce(nullif(left(trim(coalesce(p_aparelho, '')), 60), ''), public.push_inscricoes.aparelho),
    falhas = 0, ultimo_erro = null
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.fn_push_inscrever(text, text, text, text) from public, anon;
grant execute on function public.fn_push_inscrever(text, text, text, text) to authenticated;

-- ═══════════ 2. Alertas já enviados (não repetir no mesmo dia) ═══════════
create table if not exists public.alertas_enviados (
  id bigint generated always as identity primary key,
  inscricao_id uuid not null references public.push_inscricoes (id) on delete cascade,
  dia date not null,
  chave text not null check (length(chave) <= 200),
  enviado_em timestamptz not null default now(),
  unique (inscricao_id, dia, chave)
);
create index if not exists alertas_enviados_dia on public.alertas_enviados (dia);
alter table public.alertas_enviados enable row level security;
drop policy if exists gos_somente_autorizados on public.alertas_enviados;
create policy gos_somente_autorizados on public.alertas_enviados as restrictive for all to authenticated
  using ((select seguranca.usuario_autorizado())) with check ((select seguranca.usuario_autorizado()));
revoke all on public.alertas_enviados from anon, authenticated;   -- sem política permissiva: só service_role
grant all on public.alertas_enviados to service_role;

-- ═══════════ 3. Chaves VAPID guardadas no servidor ═══════════
-- Sem Secrets VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY e sem linha aqui, a função `alertas` gera o par
-- sozinha na primeira chamada e grava por fn_vapid_salvar: ninguém vê a chave privada.
-- (Opcional: scripts/gerar-chaves-vapid.mjs gera um par à mão; nunca commitar a privada.)
create table if not exists seguranca.vapid_chaves (
  id int primary key default 1 check (id = 1),
  publica text not null check (publica ~ '^[A-Za-z0-9_-]{86,88}$'),
  privada text not null check (privada ~ '^[A-Za-z0-9_-]{42,44}$'),
  assunto text not null check (assunto ~ '^(mailto:|https://)'),
  atualizado_em timestamptz not null default now()
);
revoke all on seguranca.vapid_chaves from public, anon, authenticated;

create or replace function public.fn_vapid_chaves()
returns table (publica text, privada text, assunto text) language sql stable security definer set search_path = '' as $$
  select v.publica, v.privada, v.assunto from seguranca.vapid_chaves v where v.id = 1;
$$;
revoke all on function public.fn_vapid_chaves() from public, anon, authenticated;
grant execute on function public.fn_vapid_chaves() to service_role;

-- Grava o par gerado pela função SÓ se ainda não houver chave (duas execuções ao mesmo tempo:
-- a primeira vence) e devolve a linha que ficou guardada, que é a que deve ser usada.
create or replace function public.fn_vapid_salvar(p_publica text, p_privada text, p_assunto text)
returns table (publica text, privada text, assunto text) language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into seguranca.vapid_chaves (id, publica, privada, assunto)
  values (1, p_publica, p_privada, p_assunto)
  on conflict (id) do nothing;
  return query select v.publica, v.privada, v.assunto from seguranca.vapid_chaves v where v.id = 1;
end $$;
revoke all on function public.fn_vapid_salvar(text, text, text) from public, anon, authenticated;
grant execute on function public.fn_vapid_salvar(text, text, text) to service_role;

-- ═══════════ 4. Código da rotina (fica só no banco) ═══════════
insert into public.configuracoes (chave, valor, descricao)
select 'alertas_cron_token', jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
       'Código interno da rotina de alertas no celular'
where not exists (select 1 from public.configuracoes where chave = 'alertas_cron_token');

-- ═══════════ 5. Agendamentos (horários em UTC) ═══════════
-- Alertas gerais: 08:10 e 18:10 de São Paulo = 11:10 e 21:10 UTC.
-- Temperatura: de hora em hora, 10h–23h de São Paulo (minuto 05) = 13h–23h e 0h–2h UTC.
select cron.unschedule(jobid) from cron.job where jobname in ('alertas_manha', 'alertas_noite', 'alertas_temperatura');

select cron.schedule('alertas_manha', '10 11 * * *', $$
  select net.http_post(
    url := 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/alertas',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select valor->>'token' from public.configuracoes where chave = 'alertas_cron_token')),
    body := '{"rodada":"geral"}'::jsonb, timeout_milliseconds := 60000);
$$);
select cron.schedule('alertas_noite', '10 21 * * *', $$
  select net.http_post(
    url := 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/alertas',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select valor->>'token' from public.configuracoes where chave = 'alertas_cron_token')),
    body := '{"rodada":"geral"}'::jsonb, timeout_milliseconds := 60000);
$$);
select cron.schedule('alertas_temperatura', '5 13-23,0-2 * * *', $$
  select net.http_post(
    url := 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/alertas',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-token', (select valor->>'token' from public.configuracoes where chave = 'alertas_cron_token')),
    body := '{"rodada":"temperatura"}'::jsonb, timeout_milliseconds := 60000);
$$);
