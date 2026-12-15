-- ============================================================
-- Alinhamento da tripulação ao GDD v4.1
--
-- APLICAR MANUALMENTE no SQL Editor do Supabase (ou supabase db push).
-- Sem esta migration o app já funciona alinhado: o cliente converte
-- a ficha antiga (FOR/AGI/TÉC/INT/INF/PER) na leitura e o
-- crescimento continua na coluna do principal antigo.
-- Com ela: colunas vig/car existem, as fichas gravadas são
-- convertidas uma única vez (gdd_aligned) e seed/grow passam a
-- falar os atributos do GDD (Força, Agilidade, Vigor, Intelecto,
-- Percepção, Carisma). Idempotente: rodar de novo não reconverte
-- nem zera ninguém.
--
-- Escala interna: valor = modificador do GDD + 2 (principal +3
-- vira 5, fraqueza -1 vira 1) — a mesma escala da ficha antiga.
-- Conversão: base fixa do GDD + crescimento acumulado (níveis
-- ganhos no principal antigo, valor - 5, vão para o principal
-- novo com o XP de progresso; excedente acima de 5 em outro
-- atributo soma no correspondente, TÉC->Vigor e INF->Carisma).
-- tec/inf continuam existindo e espelhando vig/car, para funções
-- antigas do servidor que ainda leiam as colunas velhas.
-- ============================================================

alter table public.crew
  add column if not exists vig integer,
  add column if not exists vig_xp integer not null default 0,
  add column if not exists car integer,
  add column if not exists car_xp integer not null default 0,
  add column if not exists gdd_aligned boolean not null default false;

comment on column public.crew.vig is 'Vigor (GDD v4.1), escala interna = modificador + 2.';
comment on column public.crew.car is 'Carisma (GDD v4.1), escala interna = modificador + 2.';
comment on column public.crew.gdd_aligned is 'Ficha já convertida para os atributos do GDD v4.1.';

-- ── Conversão das fichas existentes (uma vez) ─────────────────
-- Bases internas por tripulante (modificador + 2):
--   iakop   for1 agi2 vig2 int4 per3 car5  (principal antigo: inf)
--   dani    for2 agi4 vig2 int5 per3 car1  (principal antigo: agi)
--   aadan   for5 agi3 vig4 int2 per2 car1  (principal antigo: for)
--   connor  for2 agi5 vig1 int2 per4 car3  (principal antigo: tec)
--   kira    for1 agi2 vig2 int4 per5 car3  (principal antigo: int)
--   blanche for2 agi1 vig3 int5 per4 car2  (principal antigo: per)
with conv as (
  select
    user_id,
    crew_id,
    greatest(0, coalesce(
      case crew_id
        when 'iakop' then inf
        when 'dani' then agi
        when 'aadan' then "for"
        when 'connor' then tec
        when 'kira' then int
        when 'blanche' then per
      end, 5) - 5) as growth,
    coalesce(
      case crew_id
        when 'iakop' then inf_xp
        when 'dani' then agi_xp
        when 'aadan' then for_xp
        when 'connor' then tec_xp
        when 'kira' then int_xp
        when 'blanche' then per_xp
      end, 0) as main_xp
  from public.crew
  where not gdd_aligned
)
update public.crew c set
  "for" = (case c.crew_id when 'iakop' then 1 when 'dani' then 2 when 'aadan' then 5
              when 'connor' then 2 when 'kira' then 1 when 'blanche' then 2 else 2 end)
          + case when c.crew_id = 'aadan' then v.growth
                 else greatest(0, coalesce(c."for", 5) - 5) end,
  agi   = (case c.crew_id when 'iakop' then 2 when 'dani' then 4 when 'aadan' then 3
              when 'connor' then 5 when 'kira' then 2 when 'blanche' then 1 else 2 end)
          + case when c.crew_id = 'connor' then v.growth
                 else greatest(0, coalesce(c.agi, 5) - 5) end,
  vig   = (case c.crew_id when 'iakop' then 2 when 'dani' then 2 when 'aadan' then 4
              when 'connor' then 1 when 'kira' then 2 when 'blanche' then 3 else 2 end)
          + greatest(0, coalesce(c.tec, 5) - 5)
            * case when c.crew_id = 'connor' then 0 else 1 end,
  int   = (case c.crew_id when 'iakop' then 4 when 'dani' then 5 when 'aadan' then 2
              when 'connor' then 2 when 'kira' then 4 when 'blanche' then 5 else 2 end)
          + case when c.crew_id in ('dani', 'blanche') then v.growth
                 else greatest(0, coalesce(c.int, 5) - 5) end,
  per   = (case c.crew_id when 'iakop' then 3 when 'dani' then 3 when 'aadan' then 2
              when 'connor' then 4 when 'kira' then 5 when 'blanche' then 4 else 2 end)
          + case when c.crew_id = 'kira' then v.growth
                 else greatest(0, coalesce(c.per, 5) - 5) end,
  car   = (case c.crew_id when 'iakop' then 5 when 'dani' then 1 when 'aadan' then 1
              when 'connor' then 3 when 'kira' then 3 when 'blanche' then 2 else 2 end)
          + case when c.crew_id = 'iakop' then v.growth
                 else greatest(0, coalesce(c.inf, 5) - 5) end,
  for_xp = case when c.crew_id = 'aadan' then v.main_xp else coalesce(c.for_xp, 0) end,
  agi_xp = case when c.crew_id = 'connor' then v.main_xp else coalesce(c.agi_xp, 0) end,
  vig_xp = coalesce(c.tec_xp, 0),
  int_xp = case when c.crew_id in ('dani', 'blanche') then v.main_xp else coalesce(c.int_xp, 0) end,
  per_xp = case when c.crew_id = 'kira' then v.main_xp else coalesce(c.per_xp, 0) end,
  car_xp = case when c.crew_id = 'iakop' then v.main_xp else coalesce(c.inf_xp, 0) end,
  gdd_aligned = true
from conv v
where c.user_id = v.user_id and c.crew_id = v.crew_id and not c.gdd_aligned;

-- Espelho legado: tec = vig, inf = car (valores e XP).
update public.crew
set tec = vig, tec_xp = vig_xp, inf = car, inf_xp = car_xp
where gdd_aligned and (tec is distinct from vig or inf is distinct from car
       or tec_xp is distinct from vig_xp or inf_xp is distinct from car_xp);

-- ── Seed: ficha nova já nasce alinhada ────────────────────────
create or replace function public.seed_crew_for_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'sem permissão para semear a tripulação de outro jogador';
  end if;

  insert into public.crew
    (user_id, crew_id, "for", agi, vig, int, per, car, tec, inf, gdd_aligned)
  values
    (p_user_id, 'iakop',   1, 2, 2, 4, 3, 5, 2, 5, true),
    (p_user_id, 'dani',    2, 4, 2, 5, 3, 1, 2, 1, true),
    (p_user_id, 'aadan',   5, 3, 4, 2, 2, 1, 4, 1, true),
    (p_user_id, 'connor',  2, 5, 1, 2, 4, 3, 1, 3, true),
    (p_user_id, 'kira',    1, 2, 2, 4, 5, 3, 2, 3, true),
    (p_user_id, 'blanche', 2, 1, 3, 5, 4, 2, 3, 2, true)
  on conflict (user_id, crew_id) do nothing;
end;
$$;

-- ── Crescimento: atributos do GDD (+ aliases legados tec/inf) ─
-- Limiares espelham a tela Tripulação (valor 5->10 XP, 6->20,
-- 7->35, 8->55, 9->80; abaixo de 5, 10; teto 10).
create or replace function public.grow_crew_attribute(
  p_user_id uuid,
  p_crew_id text,
  p_attribute text,
  p_role text default 'principal',
  p_base_points integer default 1
)
returns table (new_value integer, leveled_up boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  attr text := case p_attribute when 'tec' then 'vig' when 'inf' then 'car' else p_attribute end;
  mult numeric := case p_role when 'secundario' then 0.6 when 'terciario' then 0.3 else 1 end;
  gain integer := greatest(1, round(coalesce(p_base_points, 1) * mult));
  cur_value integer;
  cur_xp integer;
  threshold integer;
  leveled boolean := false;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id then
    raise exception 'sem permissão para crescer atributo de outro jogador';
  end if;
  if attr not in ('for', 'agi', 'vig', 'int', 'per', 'car') then
    raise exception 'atributo desconhecido: %', p_attribute;
  end if;

  select
    case attr when 'for' then "for" when 'agi' then agi when 'vig' then vig
              when 'int' then int when 'per' then per when 'car' then car end,
    case attr when 'for' then for_xp when 'agi' then agi_xp when 'vig' then vig_xp
              when 'int' then int_xp when 'per' then per_xp when 'car' then car_xp end
  into cur_value, cur_xp
  from public.crew
  where user_id = p_user_id and crew_id = p_crew_id
  for update;

  if cur_value is null then
    raise exception 'ficha não encontrada: %', p_crew_id;
  end if;

  cur_xp := coalesce(cur_xp, 0) + gain;
  loop
    threshold := case cur_value when 5 then 10 when 6 then 20 when 7 then 35
                                 when 8 then 55 when 9 then 80 else 10 end;
    exit when cur_value >= 10 or cur_xp < threshold;
    cur_xp := cur_xp - threshold;
    cur_value := cur_value + 1;
    leveled := true;
  end loop;
  if cur_value >= 10 then
    cur_value := 10;
    cur_xp := 0;
  end if;

  update public.crew set
    "for"  = case when attr = 'for' then cur_value else "for" end,
    for_xp = case when attr = 'for' then cur_xp else for_xp end,
    agi    = case when attr = 'agi' then cur_value else agi end,
    agi_xp = case when attr = 'agi' then cur_xp else agi_xp end,
    vig    = case when attr = 'vig' then cur_value else vig end,
    vig_xp = case when attr = 'vig' then cur_xp else vig_xp end,
    int    = case when attr = 'int' then cur_value else int end,
    int_xp = case when attr = 'int' then cur_xp else int_xp end,
    per    = case when attr = 'per' then cur_value else per end,
    per_xp = case when attr = 'per' then cur_xp else per_xp end,
    car    = case when attr = 'car' then cur_value else car end,
    car_xp = case when attr = 'car' then cur_xp else car_xp end,
    tec    = case when attr = 'vig' then cur_value else tec end,
    tec_xp = case when attr = 'vig' then cur_xp else tec_xp end,
    inf    = case when attr = 'car' then cur_value else inf end,
    inf_xp = case when attr = 'car' then cur_xp else inf_xp end
  where user_id = p_user_id and crew_id = p_crew_id;

  return query select cur_value, leveled;
end;
$$;

-- ── Desafios já gravados: attr antigo no jsonb ────────────────
-- negociacao inf->car, pilotagem tec->int; qualquer outro tec/inf
-- vira vig/car. Idempotente: só toca linhas que ainda têm tec/inf.
do $$
begin
  if to_regclass('public.narrative_challenges') is not null then
    update public.narrative_challenges
    set approaches = (
      select jsonb_agg(
        case
          when elem->>'attr' in ('tec', 'inf') then
            jsonb_set(elem, '{attr}', to_jsonb(
              case
                when elem->>'key' = 'negociacao' then 'car'
                when elem->>'key' = 'pilotagem' then 'int'
                when elem->>'attr' = 'tec' then 'vig'
                else 'car'
              end))
          else elem
        end)
      from jsonb_array_elements(approaches) as elem
    )
    where approaches::text like '%"tec"%' or approaches::text like '%"inf"%';

    update public.narrative_challenges
    set graph = jsonb_set(graph, '{nodes}', (
      select jsonb_agg(
        case
          when elem->>'attr' in ('tec', 'inf') then
            jsonb_set(elem, '{attr}', to_jsonb(
              case
                when elem->>'approach' = 'negociacao' then 'car'
                when elem->>'approach' = 'pilotagem' then 'int'
                when elem->>'attr' = 'tec' then 'vig'
                else 'car'
              end))
          else elem
        end)
      from jsonb_array_elements(graph->'nodes') as elem
    ))
    where graph is not null
      and (graph::text like '%"tec"%' or graph::text like '%"inf"%');
  end if;

  if to_regclass('public.bridge_challenges') is not null then
    update public.bridge_challenges
    set approaches = (
      select jsonb_agg(
        case
          when elem->>'attr' in ('tec', 'inf') then
            jsonb_set(elem, '{attr}', to_jsonb(
              case
                when elem->>'key' = 'negociacao' then 'car'
                when elem->>'key' = 'pilotagem' then 'int'
                when elem->>'attr' = 'tec' then 'vig'
                else 'car'
              end))
          else elem
        end)
      from jsonb_array_elements(approaches) as elem
    )
    where approaches::text like '%"tec"%' or approaches::text like '%"inf"%';
  end if;
end;
$$;
