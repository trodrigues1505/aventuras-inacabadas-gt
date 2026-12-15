-- ============================================================
-- Leva 3 (retenção/produto) — inventário da loja + excluir conta
--
-- APLICAR MANUALMENTE no SQL Editor do Supabase (ou supabase db push).
-- Sem esta migration o app continua funcionando: consumíveis e
-- reparo da loja operam em player_state; itens permanentes da loja
-- avisam que precisam dela; excluir conta apaga os dados do jogo
-- pelo cliente, mas o usuário do Auth permanece.
-- Com ela: itens permanentes persistem e delete_my_account()
-- apaga dados + usuário do Auth numa transação.
-- ============================================================

-- ------------------------------------------------------------
-- player_inventory — itens permanentes comprados na loja
-- ------------------------------------------------------------
create table if not exists public.player_inventory (
  user_id     uuid not null references auth.users (id) on delete cascade,
  item_key    text not null,
  quantity    integer not null default 1 check (quantity >= 1),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_key)
);

alter table public.player_inventory enable row level security;

drop policy if exists player_inventory_select_own on public.player_inventory;
create policy player_inventory_select_own on public.player_inventory
  for select using (auth.uid() = user_id);

drop policy if exists player_inventory_insert_own on public.player_inventory;
create policy player_inventory_insert_own on public.player_inventory
  for insert with check (auth.uid() = user_id);

drop policy if exists player_inventory_update_own on public.player_inventory;
create policy player_inventory_update_own on public.player_inventory
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists player_inventory_delete_own on public.player_inventory;
create policy player_inventory_delete_own on public.player_inventory
  for delete using (auth.uid() = user_id);

-- ------------------------------------------------------------
-- delete_my_account — apaga os dados do jogador e o usuário
-- do Auth. security definer porque o cliente não pode apagar
-- de auth.users; o alvo é sempre auth.uid(), nunca um parâmetro,
-- então ninguém apaga a conta de outra pessoa.
-- ------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'sem sessão';
  end if;

  -- Tabelas do jogo, das dependentes para as principais.
  -- to_regclass protege contra tabela que não existe nesta base.
  if to_regclass('public.mission_tags') is not null then
    delete from public.mission_tags
     where mission_id in (select id from public.missions where user_id = uid);
  end if;
  if to_regclass('public.subtasks') is not null then
    delete from public.subtasks where user_id = uid;
  end if;
  if to_regclass('public.mission_links') is not null then
    delete from public.mission_links where user_id = uid;
  end if;
  if to_regclass('public.challenge_attempts') is not null then
    delete from public.challenge_attempts
     where challenge_id in (
       select id from public.narrative_challenges where user_id = uid
       union
       select id from public.bridge_challenges where user_id = uid
     );
  end if;
  if to_regclass('public.narrative_challenges') is not null then
    delete from public.narrative_challenges where user_id = uid;
  end if;
  if to_regclass('public.bridge_challenges') is not null then
    delete from public.bridge_challenges where user_id = uid;
  end if;
  delete from public.missions where user_id = uid;
  if to_regclass('public.tags') is not null then
    delete from public.tags where user_id = uid;
  end if;
  if to_regclass('public.kanban_columns') is not null then
    delete from public.kanban_columns where user_id = uid;
  end if;
  delete from public.player_inventory where user_id = uid;
  if to_regclass('public.crew') is not null then
    delete from public.crew where user_id = uid;
  end if;
  if to_regclass('public.player_worlds') is not null then
    delete from public.player_worlds where player_id = uid;
  end if;
  delete from public.player_state where user_id = uid;
  delete from public.profiles where user_id = uid;

  -- Por fim, o usuário do Auth (cascata limpa o que restar).
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
