-- Código aleatório da rotina diária (fica só no banco) e agendamento da sincronização Pluggy.
insert into public.configuracoes (chave, valor, descricao)
select 'pluggy_cron', jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
       'Código interno da rotina diária de sincronização bancária (Pluggy)'
where not exists (select 1 from public.configuracoes where chave = 'pluggy_cron');

select cron.unschedule(jobid) from cron.job where jobname = 'pluggy_sync_diario';
select cron.schedule('pluggy_sync_diario', '15 9 * * *', $$
  select net.http_post(
    url := 'https://xyyhydygqxvzqwoyllaj.supabase.co/functions/v1/pluggy',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-token', (select valor->>'token' from public.configuracoes where chave = 'pluggy_cron')),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
