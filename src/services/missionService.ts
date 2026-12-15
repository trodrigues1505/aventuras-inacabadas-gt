import { supabase } from '../lib/supabase'
import { localDateISO } from '../lib/date'
import { nextDueDate } from '../lib/recurrence'
import type {
  Mission,
  MissionLink,
  MissionStatus,
  MissionType,
  PlayerState,
  Priority,
  Recurrence,
  Subtask,
  Tag,
} from '../types/database'
import {
  CREDITS_BY_PRIORITY,
  CREDITS_ON_TIME_BONUS,
  XP_BY_PRIORITY,
  XP_ON_TIME_BONUS,
  RESOURCE_BY_TYPE_PRIORITY,
  MISSION_TYPE_RESOURCE,
  getXpRequiredForLevel,
  normalizePriority,
} from '../data/gameConfig'
import { applyBonus, findCrew } from '../data/crew'
import { EXPEDITION_CONFIG } from '../data/challenges'
import { growCrewAttribute } from './crewService'

// ─── Tipos de rascunho ────────────────────────────────────────────

export type MissionDraft = {
  title: string
  description: string | null
  world_id: string | null
  priority: Priority
  type: import('../types/database').MissionType
  due_date: string | null
  due_time: string | null
  reminder: boolean
  estimated_minutes: number | null
  recurrence: Recurrence | null
  recurrence_days: number | null
  depends_on: string | null
}

type MissionUpdate = Partial<MissionDraft> & { status?: MissionStatus }

export type SubtaskDraft = { title: string }

// ─── Bônus de planeta ─────────────────────────────────────────────

/**
 * Busca o trait_key do planeta fixo vinculado à missão.
 * Retorna null se a missão não tiver world_id ou se a query falhar.
 */
async function fetchPlanetTraitKey(worldId: string | null): Promise<string | null> {
  if (!worldId) return null
  const { data, error } = await supabase
    .from('worlds')
    .select('trait_key')
    .eq('id', worldId)
    .maybeSingle()
  if (error || !data) return null
  return ((data as unknown) as { trait_key: string }).trait_key ?? null
}

/**
 * Fase 6 — planeta afetado: uma expedição que falhou (abandono ou prazo)
 * deixa o planeta com −15% de XP nas missões por 48 h. O servidor grava
 * `player_worlds.affected_until`; aqui só se lê. Se a coluna ainda não
 * existe (SQL da Fase 6 não aplicado), a leitura falha e vale "sem efeito".
 */
async function isPlanetAffected(worldId: string | null, userId: string): Promise<boolean> {
  if (!worldId) return false
  const { data, error } = await (supabase.from('player_worlds') as any)
    .select('affected_until')
    .eq('world_id', worldId)
    .eq('player_id', userId)
    .maybeSingle()
  if (error || !data?.affected_until) return false
  return new Date(data.affected_until).getTime() > Date.now()
}

type PlanetBonus = { xp: number; credits: number; note: string | null }

/**
 * Aplica o bônus passivo do planeta à missão sendo concluída.
 * Os trait_keys correspondem aos 5 planetas do Setor Âncora definidos no GDD.
 */
function applyPlanetBonus(
  traitKey: string | null,
  mission: Mission,
  hoje: string,
  allMissions: Mission[],
): PlanetBonus {
  const none: PlanetBonus = { xp: 0, credits: 0, note: null }
  if (!traitKey) return none

  switch (traitKey) {
    // Varda — Missões recorrentes +5 XP
    case 'recurrent_bonus':
      return mission.recurrence
        ? { xp: 5, credits: 0, note: 'Varda: rotina reforçada +5 XP' }
        : none

    // Thalassa — Missões com estimated_minutes >= 120 +8 XP
    case 'long_mission_bonus':
      return (mission.estimated_minutes ?? 0) >= 120
        ? { xp: 8, credits: 0, note: 'Thalassa: missão longa +8 XP' }
        : none

    // Zerion — Missões de prioridade high +6 XP
    case 'emergency_bonus':
      return normalizePriority(mission.priority) === 'high'
        ? { xp: 6, credits: 0, note: 'Zerion: emergência respondida +6 XP' }
        : none

    // Kestrel — Concluir no prazo +5 créditos extras
    case 'deadline_credits': {
      const onTime = mission.due_date ? mission.due_date >= hoje : false
      return onTime
        ? { xp: 0, credits: 5, note: 'Kestrel: dentro do prazo +5 créditos' }
        : none
    }

    // Nyx — Primeira missão concluída do dia +10 XP
    case 'first_mission_bonus': {
      const todayDone = allMissions.filter(
        (m) =>
          m.id !== mission.id &&
          m.status === 'done' &&
          m.completed_at?.slice(0, 10) === hoje,
      )
      return todayDone.length === 0
        ? { xp: 10, credits: 0, note: 'Nyx: primeira missão do dia +10 XP' }
        : none
    }

    default:
      return none
  }
}


// ─── Atualizar contadores do planeta ──────────────────────────────

/**
 * Ajusta um contador do planeta por delta (+1/−1), nunca abaixo de 0.
 * Os contadores gravados são só um espelho: a exibição (Planetas/Galáxia)
 * deriva os números das missões, então um contador dessincronizado aqui
 * não volta a mostrar "7 missões / 19 concluídas".
 */
async function adjustPlanetCounter(
  worldId: string | null,
  playerId: string,
  field: 'missions_total' | 'missions_won',
  delta: number,
): Promise<void> {
  if (!worldId || delta === 0) return
  const { data } = await supabase
    .from('player_worlds')
    .select(field)
    .eq('world_id', worldId)
    .eq('player_id', playerId)
    .maybeSingle()
  if (!data) return
  const current = ((data as Record<string, number>)[field] ?? 0)
  await (supabase.from('player_worlds') as any)
    .update({ [field]: Math.max(0, current + delta) })
    .eq('world_id', worldId)
    .eq('player_id', playerId)
}


// ─── Cálculo único de recompensa ──────────────────────────────────
// Prévia (modal) e pagamento (conclusão) usam ESTA função. Antes cada
// um calculava por conta própria e divergiam: a prévia prometia
// +30 XP/+35 e a conclusão pagava +38 XP/+35 créditos/+16 dados,
// sem explicar os bônus de tripulante e planeta.

export type RewardLine = { label: string; detail: string }
export type MissionReward = {
  xp: number
  credits: number
  resourceKey: 'suprimentos' | 'dados' | 'pulsos'
  resourceAmount: number
  crewNote: string | null
  planetNote: string | null
  lines: RewardLine[]
}

const RESOURCE_LABEL: Record<MissionReward['resourceKey'], string> = {
  suprimentos: 'Suprimentos',
  dados: 'Dados',
  pulsos: 'Pulsos',
}

export function computeMissionReward(args: {
  mission: Pick<Mission, 'id' | 'priority' | 'type' | 'due_date' | 'estimated_minutes' | 'recurrence' | 'world_id'>
  crewId: string | null
  traitKey: string | null
  planetAffected: boolean
  allMissions: Mission[]
  hoje?: string
}): MissionReward {
  const { mission, crewId, traitKey, planetAffected, allMissions } = args
  const hoje = args.hoje ?? localDateISO()
  const lines: RewardLine[] = []

  const priority = normalizePriority(mission.priority)
  const baseXp = XP_BY_PRIORITY[priority]
  const baseCredits = CREDITS_BY_PRIORITY[priority]
  lines.push({ label: 'Base', detail: `+${baseXp} XP · +${baseCredits} créditos` })

  const onTime = mission.due_date ? mission.due_date >= hoje : false
  const onTimeXp = onTime ? XP_ON_TIME_BONUS : 0
  const onTimeCredits = onTime ? CREDITS_ON_TIME_BONUS : 0
  if (onTime) {
    lines.push({
      label: 'Dentro do prazo',
      detail: `+${onTimeXp} XP · +${onTimeCredits} créditos · +2 de recurso`,
    })
  }

  // Bônus passivo do tripulante ativo (mantido por decisão do
  // thiago em 15/dez/2026, valores de antes do PR #4). Percentuais
  // incidem sobre base + bônus de prazo, como sempre foi.
  const bonus = applyBonus(
    crewId,
    { ...mission, priority } as Mission,
    baseXp + onTimeXp,
    baseCredits + onTimeCredits,
    allMissions,
    hoje,
  )
  if (bonus.xp || bonus.credits) {
    const parts = [
      bonus.xp ? `+${bonus.xp} XP` : null,
      bonus.credits ? `+${bonus.credits} créditos` : null,
    ].filter(Boolean)
    lines.push({ label: 'Tripulante ativo', detail: parts.join(' · ') })
  }

  const planetBonus = applyPlanetBonus(traitKey, mission as Mission, hoje, allMissions)
  if (planetBonus.xp || planetBonus.credits) {
    const parts = [
      planetBonus.xp ? `+${planetBonus.xp} XP` : null,
      planetBonus.credits ? `+${planetBonus.credits} créditos` : null,
    ].filter(Boolean)
    lines.push({ label: 'Traço do planeta', detail: parts.join(' · ') })
  }

  const grossXp = baseXp + onTimeXp + bonus.xp + planetBonus.xp
  const credits = baseCredits + onTimeCredits + bonus.credits + planetBonus.credits
  const xp = planetAffected
    ? Math.round(grossXp * (1 - EXPEDITION_CONFIG.planetAffectedXpPenalty))
    : grossXp
  if (planetAffected && xp !== grossXp) {
    lines.push({ label: 'Planeta afetado (−15% de XP)', detail: `${xp - grossXp} XP` })
  }

  const missionType: MissionType = mission.type ?? 'operacao'
  const resourceKey = MISSION_TYPE_RESOURCE[missionType]
  const resourceAmount =
    RESOURCE_BY_TYPE_PRIORITY[missionType][priority] + (onTime ? 2 : 0)
  lines.push({
    label: RESOURCE_LABEL[resourceKey],
    detail: `+${resourceAmount} ${RESOURCE_LABEL[resourceKey].toLowerCase()}`,
  })

  return {
    xp,
    credits,
    resourceKey,
    resourceAmount,
    crewNote: bonus.note,
    planetNote: planetAffected
      ? [planetBonus.note, 'Planeta afetado: −15% de XP por enquanto.'].filter(Boolean).join(' · ')
      : planetBonus.note,
    lines,
  }
}

/**
 * Reverte exatamente a recompensa registrada na missão (migration 002)
 * do estado do jogador, incluindo descer de nível se o XP revertido
 * cruzar o limiar. Créditos/recurso já gastos não vão abaixo de 0.
 * Missão sem registro (concluída antes da migration) não reverte nada:
 * estimar o valor tiraria XP errado do jogador.
 */
function revertReward(state: PlayerState, mission: Mission): PlayerState {
  const xpBack = mission.reward_xp ?? 0
  const creditsBack = mission.reward_credits ?? 0
  const resourceKey = mission.reward_resource ?? null
  const resourceBack = mission.reward_resource_amount ?? 0
  if (!mission.reward_granted_at || (xpBack === 0 && creditsBack === 0 && resourceBack === 0)) {
    return state
  }
  let level = state.level
  let xp = state.xp - xpBack
  while (xp < 0 && level > 1) {
    level -= 1
    xp += getXpRequiredForLevel(level)
  }
  if (xp < 0) xp = 0
  const next: PlayerState = {
    ...state,
    level,
    xp,
    currency: Math.max(0, state.currency - creditsBack),
  }
  if (resourceKey && resourceBack > 0) {
    const bag = next as unknown as Record<string, number>
    bag[resourceKey] = Math.max(0, (bag[resourceKey] ?? 0) - resourceBack)
  }
  return next
}

async function persistPlayerState(state: PlayerState): Promise<PlayerState> {
  const { data, error } = await (supabase.from('player_state') as any)
    .update({
      xp: state.xp,
      level: state.level,
      currency: state.currency,
      suprimentos: state.suprimentos,
      dados: state.dados,
      pulsos: state.pulsos,
    })
    .eq('user_id', state.user_id)
    .select()
    .single()
  if (error) throw error
  return data as PlayerState
}

const REWARD_CLEAR = {
  reward_xp: null,
  reward_credits: null,
  reward_resource: null,
  reward_resource_amount: null,
  reward_granted_at: null,
}

// ─── Missões ─────────────────────────────────────────────────────

export async function listMissions(userId: string): Promise<Mission[]> {
  const { data, error } = await supabase
    .from('missions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Mission[]
}

export async function createMission(
  userId: string,
  draft: MissionDraft,
): Promise<Mission> {
  // Créditos calculados automaticamente — usuário não edita
  const reward = CREDITS_BY_PRIORITY[draft.priority]
  const row = { ...draft, user_id: userId, status: 'open' as const, reward, type: draft.type ?? 'operacao' }
  let { data, error } = await supabase.from('missions').insert(row).select().single()
  if (error && (draft.due_time || draft.reminder)) {
    // Migration 003 ainda não aplicada: registra sem hora/lembrete em
    // vez de perder a missão inteira.
    const { due_time: _t, reminder: _r, ...rest } = row
    ;({ data, error } = await supabase.from('missions').insert(rest).select().single())
  }
  if (error) throw error
  // Incrementar contador de missões do planeta
  await adjustPlanetCounter(draft.world_id, userId, 'missions_total', 1)
  return data as Mission
}

export async function updateMission(
  id: string,
  update: MissionUpdate,
): Promise<Mission> {
  // Se prioridade mudou, recalcula recompensa
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const patch: any = update.priority
    ? { ...update, reward: CREDITS_BY_PRIORITY[update.priority] }
    : update
  let { data, error } = await supabase
    .from('missions')
    .update(patch)
    .eq('id', id)
    .select()
    .single()
  if (error && ('due_time' in patch || 'reminder' in patch)) {
    // Migration 003 ainda não aplicada: salva o resto sem hora/lembrete.
    const { due_time: _t, reminder: _r, ...rest } = patch
    ;({ data, error } = await supabase
      .from('missions')
      .update(rest)
      .eq('id', id)
      .select()
      .single())
  }
  if (error) throw error
  return data as Mission
}

/**
 * Exclui a missão revertendo a recompensa registrada, se houver —
 * excluir não pode ser um jeito de ficar com o XP de uma missão que
 * deixou de existir. Devolve o estado do jogador já persistido (ou o
 * mesmo estado, se não havia nada a reverter).
 */
export async function deleteMission(
  mission: Mission,
  state: PlayerState | null,
): Promise<PlayerState | null> {
  const { error } = await supabase.from('missions').delete().eq('id', mission.id)
  if (error) throw error
  await adjustPlanetCounter(mission.world_id, mission.user_id, 'missions_total', -1)
  if (mission.status === 'done') {
    await adjustPlanetCounter(mission.world_id, mission.user_id, 'missions_won', -1)
  }
  if (!state) return null
  const reverted = revertReward(state, mission)
  return reverted === state ? state : persistPlayerState(reverted)
}

// ─── Conclusão / reabertura ───────────────────────────────────────

export type CompletionResult = {
  mission: Mission
  state: PlayerState
  xpGained: number
  creditsGained: number
  /** Recurso concedido junto (suprimentos/dados/pulsos) — o toast
   *  de conclusão precisa mencionar, senão o saldo sobe "do nada". */
  resourceKey: 'suprimentos' | 'dados' | 'pulsos'
  resourceGained: number
  leveledUpTo: number | null
  crewNote: string | null
  crewId: string | null    // para exibir portrait no toast
  planetNote: string | null
  /** Fase 4 — preenchido só quando o atributo principal do tripulante
   *  ativo sobe de nível ao concluir esta missão. */
  attributeLevelUp: { crewId: string; attribute: string; newValue: number } | null
}

export async function toggleMission(
  mission: Mission,
  state: PlayerState,
  allMissions: Mission[],
): Promise<CompletionResult> {
  // Reabrir: reverte exatamente a recompensa registrada na conclusão
  // e limpa o registro, para concluir de novo conceder de novo —
  // concluir → reabrir → concluir tem ganho líquido zero, sem farm
  // e sem punir quem reabriu por engano. completed_at fica como
  // histórico (e impede gerar outra recorrência a cada ciclo).
  if (mission.status === 'done') {
    const reverted = revertReward(state, mission)
    const [missionResult, nextState] = await Promise.all([
      (supabase.from('missions') as any)
        .update({ status: 'open', ...REWARD_CLEAR })
        .eq('id', mission.id)
        .select()
        .single(),
      reverted === state ? Promise.resolve(state) : persistPlayerState(reverted),
    ])
    // Se as colunas da migration 002 ainda não existem, o update acima
    // falha inteiro; tenta só o status para não travar a reabertura.
    let missionData = missionResult.data as Mission | null
    if (missionResult.error) {
      const retry = await supabase
        .from('missions')
        .update({ status: 'open' })
        .eq('id', mission.id)
        .select()
        .single()
      if (retry.error) throw retry.error
      missionData = retry.data as Mission
    }
    await adjustPlanetCounter(mission.world_id, state.user_id, 'missions_won', -1)
    return {
      mission: missionData as Mission,
      state: nextState,
      xpGained: 0,
      creditsGained: 0,
      resourceKey: MISSION_TYPE_RESOURCE[mission.type ?? 'operacao'],
      resourceGained: 0,
      leveledUpTo: null,
      crewNote: null,
      crewId: null,
      planetNote: null,
      attributeLevelUp: null,
    }
  }

  // Concluir: concede só se ainda não há recompensa registrada para
  // esta conclusão. Missões concluídas antes da migration 002 têm
  // completed_at sem registro — para elas vale a regra antiga
  // (não conceder de novo), senão reabrir+concluir viraria farm.
  const legacyCompleted = Boolean(mission.completed_at) && !mission.reward_granted_at
  const applyRewards = !legacyCompleted

  const hoje = localDateISO()
  const traitKey = applyRewards ? await fetchPlanetTraitKey(mission.world_id) : null
  const affected = applyRewards
    ? await isPlanetAffected(mission.world_id, state.user_id)
    : false
  const reward = applyRewards
    ? computeMissionReward({
        mission,
        crewId: state.crew_id,
        traitKey,
        planetAffected: affected,
        allMissions,
        hoje,
      })
    : null

  const xpGained = reward?.xp ?? 0
  const creditsGained = reward?.credits ?? 0
  const resourceKey = reward?.resourceKey ?? MISSION_TYPE_RESOURCE[mission.type ?? 'operacao']
  const resourceGained = reward?.resourceAmount ?? 0

  // Level up (só se xpGained > 0)
  let newXp = state.xp + xpGained
  let newLevel = state.level
  let leveledUpTo: number | null = null
  if (xpGained > 0) {
    const required = getXpRequiredForLevel(newLevel)
    if (newXp >= required) {
      newXp -= required
      newLevel += 1
      leveledUpTo = newLevel
    }
  }

  const completedAt = mission.completed_at ?? new Date().toISOString()
  const [missionResult, stateResult] = await Promise.all([
    supabase
      .from('missions')
      .update({ status: 'done', completed_at: completedAt })
      .eq('id', mission.id)
      .select()
      .single(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase.from('player_state') as any)
      .update({
        xp: newXp,
        level: newLevel,
        currency: state.currency + creditsGained,
        [resourceKey]: ((state as unknown as Record<string, number>)[resourceKey] ?? 0) + resourceGained,
      })
      .eq('user_id', state.user_id)
      .select()
      .single(),
  ])

  if (missionResult.error) throw missionResult.error
  if (stateResult.error) throw stateResult.error

  // Registra o que foi concedido, para reverter exatamente ao
  // reabrir/excluir. Separado do update principal: se a migration 002
  // ainda não foi aplicada no Supabase, a conclusão continua valendo
  // (só a reversão fica indisponível até a migration rodar).
  let savedMission = missionResult.data as Mission
  if (reward) {
    const { data: recorded } = await (supabase.from('missions') as any)
      .update({
        reward_xp: reward.xp,
        reward_credits: reward.credits,
        reward_resource: reward.resourceKey,
        reward_resource_amount: reward.resourceAmount,
        reward_granted_at: new Date().toISOString(),
      })
      .eq('id', mission.id)
      .select()
      .single()
    if (recorded) savedMission = recorded as Mission
  }

  // Recorrência: gera a próxima só na primeira conclusão da missão,
  // não a cada ciclo de reabrir/concluir.
  if (mission.recurrence && !mission.completed_at) {
    await spawnNextRecurrence(mission)
  }

  await adjustPlanetCounter(mission.world_id, state.user_id, 'missions_won', 1)

  // Crescimento de atributo: só na primeira conclusão da missão
  // (completed_at ainda vazio), para reabrir/concluir não farmar
  // atributo — não há como reverter crescimento via RPC.
  let attributeLevelUp: CompletionResult['attributeLevelUp'] = null
  if (applyRewards && !mission.completed_at && state.crew_id) {
    const activeCrew = findCrew(state.crew_id)
    if (activeCrew) {
      try {
        const result = await growCrewAttribute(
          state.user_id,
          activeCrew.id,
          activeCrew.mainAttribute,
          'principal',
        )
        if (result.leveledUp) {
          attributeLevelUp = {
            crewId: activeCrew.id,
            attribute: activeCrew.mainAttribute,
            newValue: result.newValue,
          }
        }
      } catch (e) {
        console.error('Falha ao aplicar crescimento de atributo:', e)
      }
    }
  }

  return {
    mission: savedMission,
    state: stateResult.data as PlayerState,
    xpGained,
    creditsGained,
    resourceKey,
    resourceGained,
    leveledUpTo,
    crewNote: reward?.crewNote ?? null,
    crewId: reward?.crewNote ? state.crew_id : null,
    planetNote: reward?.planetNote ?? null,
    attributeLevelUp,
  }
}

async function spawnNextRecurrence(mission: Mission): Promise<void> {
  const next = nextDueDate(mission.due_date, mission.recurrence!, mission.recurrence_days)
  const reward = CREDITS_BY_PRIORITY[mission.priority]
  const row = {
    user_id: mission.user_id,
    world_id: mission.world_id,
    title: mission.title,
    description: mission.description,
    priority: mission.priority,
    status: 'open' as const,
    type: mission.type ?? 'operacao',
    due_date: next,
    due_time: mission.due_time ?? null,
    reminder: mission.reminder ?? false,
    reward,
    estimated_minutes: mission.estimated_minutes,
    recurrence: mission.recurrence,
    recurrence_days: mission.recurrence_days,
    depends_on: null,
  }
  const { error } = await supabase.from('missions').insert(row)
  if (error && (row.due_time || row.reminder)) {
    const { due_time: _t, reminder: _r, ...rest } = row
    await supabase.from('missions').insert(rest)
  }
  await adjustPlanetCounter(mission.world_id, mission.user_id, 'missions_total', 1)
}

// ─── Subtarefas ───────────────────────────────────────────────────

export async function listSubtasks(missionId: string): Promise<Subtask[]> {
  const { data, error } = await supabase
    .from('subtasks')
    .select('*')
    .eq('mission_id', missionId)
    .order('position', { ascending: true })
  if (error) throw error
  return (data ?? []) as Subtask[]
}

export async function createSubtask(
  userId: string,
  missionId: string,
  title: string,
  position: number,
): Promise<Subtask> {
  const { data, error } = await supabase
    .from('subtasks')
    .insert({ user_id: userId, mission_id: missionId, title, position })
    .select()
    .single()
  if (error) throw error
  return data as Subtask
}

export async function toggleSubtask(id: string, done: boolean): Promise<Subtask> {
  const { data, error } = await supabase
    .from('subtasks')
    .update({ done })
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data as Subtask
}

export async function deleteSubtask(id: string): Promise<void> {
  const { error } = await supabase.from('subtasks').delete().eq('id', id)
  if (error) throw error
}

// ─── Tags ─────────────────────────────────────────────────────────

export async function listTags(userId: string): Promise<Tag[]> {
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .eq('user_id', userId)
    .order('name', { ascending: true })
  if (error) throw error
  return (data ?? []) as Tag[]
}

export async function createTag(userId: string, name: string, color: string): Promise<Tag> {
  const { data, error } = await supabase
    .from('tags')
    .insert({ user_id: userId, name, color: color as import('../types/database').WorldAccent })
    .select()
    .single()
  if (error) throw error
  return data as Tag
}

export async function listMissionTags(missionId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('mission_tags')
    .select('tag_id')
    .eq('mission_id', missionId)
  if (error) throw error
  return (data ?? []).map((r: { tag_id: string }) => r.tag_id)
}

export async function setMissionTags(missionId: string, tagIds: string[]): Promise<void> {
  await supabase.from('mission_tags').delete().eq('mission_id', missionId)
  if (tagIds.length === 0) return
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.from('mission_tags') as any).insert(
    tagIds.map((tag_id) => ({ mission_id: missionId, tag_id })),
  )
}

// ─── Links ────────────────────────────────────────────────────────

export async function listLinks(missionId: string): Promise<MissionLink[]> {
  const { data, error } = await supabase
    .from('mission_links')
    .select('*')
    .eq('mission_id', missionId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as MissionLink[]
}

export async function createLink(
  userId: string,
  missionId: string,
  label: string,
  url: string,
): Promise<MissionLink> {
  const { data, error } = await supabase
    .from('mission_links')
    .insert({ user_id: userId, mission_id: missionId, label, url })
    .select()
    .single()
  if (error) throw error
  return data as MissionLink
}

export async function deleteLink(id: string): Promise<void> {
  const { error } = await supabase.from('mission_links').delete().eq('id', id)
  if (error) throw error
}

/** Mapa missão → tags de todas as missões do capitão (filtro por etiqueta). */
export async function listAllMissionTags(): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.from('mission_tags').select('mission_id, tag_id')
  if (error) throw error
  const map = new Map<string, string[]>()
  for (const row of (data ?? []) as { mission_id: string; tag_id: string }[]) {
    const list = map.get(row.mission_id) ?? []
    list.push(row.tag_id)
    map.set(row.mission_id, list)
  }
  return map
}
