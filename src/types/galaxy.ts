// ============================================================
// FASE 2 — tipos: galáxia e planetas
// ============================================================

export type Region =
  | 'setor-ancora'
  | 'corredor-vivo'
  | 'fronteira-cinzenta'
  | 'limiar'

export interface World {
  id: string
  slug: string
  name: string
  region: Region
  region_order: number
  planet_order: number
  biome: string
  xp_required: number
  trait_key: string
  trait_desc: string
  ideal_category: string
  lore_short: string
  lore_full: string
  coord_x: number   // 0-1, posição relativa no SVG
  coord_y: number
  color_primary: string
  color_glow: string
}

export interface PlayerWorld {
  id: string
  player_id: string
  world_id: string
  title: string
  colonized_at: string
  missions_total: number
  missions_won: number
  explored_pct: number
  // joined
  world?: World
}

export type WorldStatus = 'locked' | 'available' | 'colonized'

export interface WorldWithStatus extends World {
  status: WorldStatus
  playerWorld?: PlayerWorld
}

export interface RegionMeta {
  key: Region
  label: string
  xp_required: number
  level_required: number
  system_unlocked: string
  order: number
}

/**
 * Limiares em XP acumulado de vida (ver lib/progress.ts).
 * Leva 3 — rebalanceamento: antes 8.000/25.000/60.000 comparados
 * com o XP dentro do nível, ou seja, 200+ missões para a primeira
 * região nova. Agora, com ganhos de ~15–38 XP/missão: Corredor
 * Vivo em ~20–40 missões (semanas de uso), Fronteira em ~60–120,
 * Limiar em ~120–260. Quem já colonizou não regride: planeta
 * colonizado continua colonizado independente do limiar.
 */
export const REGION_META: RegionMeta[] = [
  {
    key: 'setor-ancora',
    label: 'Setor Âncora',
    xp_required: 0,
    level_required: 1,
    system_unlocked: 'Core loop — missões, tripulação, recompensas, desafios de campo e de bordo',
    order: 1,
  },
  {
    key: 'corredor-vivo',
    label: 'Corredor Vivo',
    xp_required: 600,
    level_required: 5,
    system_unlocked: 'Eventos narrativos maiores + fragmentos de lore',
    order: 2,
  },
  {
    key: 'fronteira-cinzenta',
    label: 'Fronteira Cinzenta',
    xp_required: 1800,
    level_required: 8,
    system_unlocked: 'Sistema de combate à Malha',
    order: 3,
  },
  {
    key: 'limiar',
    label: 'Limiar',
    xp_required: 4000,
    level_required: 11,
    system_unlocked: 'Eventos galácticos + clímax narrativo',
    order: 4,
  },
]
