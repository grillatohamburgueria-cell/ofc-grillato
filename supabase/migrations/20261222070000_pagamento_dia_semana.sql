-- Pagamento semanal em dia fixo da semana (ex.: diarista recebe toda terça).
-- Usada pela tela Equipe → Colaboradores e pela data prevista em Equipe → Pagamentos (src/modules/equipe/pagamento.ts).
--
--   colaboradores.dia_semana_pagamento ... 0 = domingo, 1 = segunda … 6 = sábado (mesma convenção do Date.getDay()
--                                          e do extract(dow) do Postgres). Vazio = sem dia fixo.
--   colaboradores.dia_pagamento .......... continua valendo para quem recebe por mês (dia do mês, 1 a 31).
--
-- Regra da data prevista (no app): frequência semanal com dia da semana → próximo dia da semana DEPOIS do fim
-- do período (semana de segunda a domingo, pagamento na terça → a terça seguinte). Sem dia da semana → como antes.
--
-- Idempotente. Não altera nenhuma linha existente: a coluna nasce vazia para todos.

alter table public.colaboradores
  add column if not exists dia_semana_pagamento smallint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'colaboradores_dia_semana_pagamento_check' and conrelid = 'public.colaboradores'::regclass
  ) then
    alter table public.colaboradores
      add constraint colaboradores_dia_semana_pagamento_check check (dia_semana_pagamento between 0 and 6);
  end if;
end $$;

comment on column public.colaboradores.dia_semana_pagamento is
  'Dia da semana do pagamento semanal: 0 = domingo … 6 = sábado. Vazio = sem dia fixo (dia seguinte ao fim do período).';
