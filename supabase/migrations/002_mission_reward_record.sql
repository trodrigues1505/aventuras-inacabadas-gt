-- ============================================================
-- Leva 1 — registro da recompensa concedida por missão
--
-- APLICAR MANUALMENTE no SQL Editor do Supabase (ou supabase db push).
-- Sem esta migration o app continua funcionando, mas reabrir/excluir
-- uma missão concluída NÃO reverte XP/créditos/recurso, porque não há
-- onde registrar quanto foi concedido.
--
-- Com ela: concluir grava exatamente o que foi pago nestas colunas;
-- reabrir/excluir devolve esse valor ao jogador e limpa o registro,
-- então concluir → reabrir → concluir tem ganho líquido zero.
-- Missões concluídas antes desta migration ficam com as colunas
-- nulas e não revertem nada (estimar o valor tiraria XP errado).
-- ============================================================

alter table public.missions
  add column if not exists reward_xp              integer,
  add column if not exists reward_credits         integer,
  add column if not exists reward_resource        text
    check (reward_resource in ('suprimentos', 'dados', 'pulsos')),
  add column if not exists reward_resource_amount integer,
  add column if not exists reward_granted_at      timestamptz;

comment on column public.missions.reward_xp is
  'XP concedido na conclusão atual; revertido ao reabrir/excluir.';
comment on column public.missions.reward_credits is
  'Créditos concedidos na conclusão atual; revertidos ao reabrir/excluir.';
comment on column public.missions.reward_resource is
  'Recurso concedido na conclusão atual (suprimentos/dados/pulsos).';
comment on column public.missions.reward_resource_amount is
  'Quantidade do recurso concedido na conclusão atual.';
comment on column public.missions.reward_granted_at is
  'Quando a recompensa atual foi concedida. Null = nada a reverter.';
