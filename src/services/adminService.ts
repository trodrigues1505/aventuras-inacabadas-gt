import { supabase } from '../lib/supabase'
import type { Mission, PlayerState, Profile, World } from '../types/database'

export type AdminWorld = World & { biome?: string | null }
export type AdminPlayerWorld = { player_id: string; world_id: string }

export type AdminSnapshot = {
  profiles: Profile[]
  states: PlayerState[]
  /** Catálogo fixo de planetas (sem user_id). */
  worlds: AdminWorld[]
  /** Colonizações: é daqui que sai "quantos planetas cada um tem". */
  playerWorlds: AdminPlayerWorld[]
  missions: Mission[]
}

/**
 * Uma leitura só, em paralelo. Quem autoriza é a policy is_admin()
 * no Postgres — a interface nunca decide acesso, apenas deixa de
 * desenhar o que não vai vir. Um não-admin recebe listas vazias.
 */
export async function loadAdminSnapshot(): Promise<AdminSnapshot> {
  const [profiles, states, worlds, playerWorlds, missions] = await Promise.all([
    supabase.from('profiles').select('*'),
    supabase.from('player_state').select('*'),
    supabase.from('worlds').select('*'),
    supabase.from('player_worlds').select('player_id, world_id'),
    supabase.from('missions').select('*').order('created_at', { ascending: false }),
  ])

  const failed = [profiles, states, worlds, playerWorlds, missions].find((r) => r.error)
  if (failed?.error) throw failed.error

  return {
    profiles: (profiles.data ?? []) as Profile[],
    states: (states.data ?? []) as PlayerState[],
    worlds: (worlds.data ?? []) as AdminWorld[],
    playerWorlds: (playerWorlds.data ?? []) as AdminPlayerWorld[],
    missions: (missions.data ?? []) as Mission[],
  }
}

export async function adminUpdateState(
  userId: string,
  patch: { level?: number; xp?: number; currency?: number },
): Promise<PlayerState> {
  const { data, error } = await supabase
    .from('player_state')
    .update(patch)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) throw error
  return data as PlayerState
}

export async function adminUpdateProfile(
  userId: string,
  patch: { display_name?: string },
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles')
    .update(patch)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) throw error
  return data as Profile
}
