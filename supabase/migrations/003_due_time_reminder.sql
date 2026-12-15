-- ============================================================
-- Leva 2 (uso diário) — hora do prazo + lembrete local
--
-- APLICAR MANUALMENTE no SQL Editor do Supabase (ou supabase db push).
-- Sem esta migration o app continua funcionando: criar/editar missão
-- com hora tenta gravar e, se as colunas não existirem, grava sem
-- hora/lembrete (o restante da missão não se perde). Com ela, a
-- hora do prazo e o lembrete persistem entre dispositivos.
--
-- due_time é `time` (hora local do capitão, sem fuso), combinada com
-- due_date (`date`) na interface. reminder liga o lembrete no
-- navegador (Notification API) — sem backend de push, o aviso só
-- dispara com o app aberto numa aba.
-- ============================================================

alter table public.missions
  add column if not exists due_time time,
  add column if not exists reminder boolean not null default false;

comment on column public.missions.due_time is
  'Hora local opcional do prazo (combina com due_date). Null = só a data.';
comment on column public.missions.reminder is
  'Lembrete no navegador na data+hora do prazo. Exige due_date e due_time.';
