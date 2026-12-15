import type { Mission } from '../types/database'
import { localDateISO } from './date'
import type { MalhaPresence } from './malha'

/**
 * Conquistas derivadas dos dados que já existem (leva 3) — nada é
 * gravado: o marco aparece porque a história do capitão o sustenta.
 * Sem punição, sem "perder" conquista: voltar depois de uma pausa
 * também é marco, no tom da lore (o jogo recompensa voltar).
 */

export type Achievement = {
  key: string
  emoji: string
  title: string
  description: string
  current: number
  target: number
  unlocked: boolean
}

function tier(
  key: string,
  emoji: string,
  title: string,
  description: string,
  current: number,
  target: number,
): Achievement {
  return { key, emoji, title, description, current: Math.min(current, target), target, unlocked: current >= target }
}

/** Dias consecutivos com missão concluída, terminando hoje ou ontem. */
export function completionStreak(missions: Mission[], hoje: string = localDateISO()): number {
  const days = new Set(
    missions
      .filter((m) => m.status === 'done' && m.completed_at)
      .map((m) => m.completed_at!.slice(0, 10)),
  )
  if (days.size === 0) return 0
  const cursor = new Date(`${hoje}T12:00`)
  if (!days.has(hoje)) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  for (;;) {
    const iso = localDateISO(cursor)
    if (!days.has(iso)) break
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

/** Voltou e concluiu depois de uma pausa de 7+ dias entre conclusões. */
export function returnedAfterBreak(missions: Mission[]): boolean {
  const days = [
    ...new Set(
      missions
        .filter((m) => m.status === 'done' && m.completed_at)
        .map((m) => m.completed_at!.slice(0, 10)),
    ),
  ].sort()
  for (let i = 1; i < days.length; i += 1) {
    const gap =
      (new Date(`${days[i]}T12:00`).getTime() - new Date(`${days[i - 1]}T12:00`).getTime()) /
      (24 * 60 * 60 * 1000)
    if (gap >= 7) return true
  }
  return false
}

export function computeAchievements(args: {
  missions: Mission[]
  worldsCount: number
  level: number
  malha: Map<string, MalhaPresence>
  hoje?: string
}): Achievement[] {
  const { missions, worldsCount, level, malha } = args
  const done = missions.filter((m) => m.status === 'done')
  const streak = completionStreak(missions, args.hoje)
  const onTime = done.filter(
    (m) => m.due_date && m.completed_at && m.completed_at.slice(0, 10) <= m.due_date,
  ).length
  const highDone = done.filter((m) => m.priority === 'high').length
  const recurringDone = done.filter((m) => m.recurrence).length
  const safePlanets = [...malha.values()].filter((p) => p.value === 0).length
  const doneByWorld = new Map<string, number>()
  for (const m of done) {
    if (m.world_id) doneByWorld.set(m.world_id, (doneByWorld.get(m.world_id) ?? 0) + 1)
  }
  const bestWorldDone = Math.max(0, ...doneByWorld.values())

  return [
    tier('primeira-varredura', '🛰️', 'Primeira varredura', 'Concluir a primeira missão.', done.length, 1),
    tier('registro-crescendo', '📖', 'Registro crescendo', 'Concluir 10 missões.', done.length, 10),
    tier('capitao-de-rotina', '🧭', 'Capitão de rotina', 'Concluir 50 missões.', done.length, 50),
    tier('lenda-do-registro', '🌌', 'Lenda do registro de bordo', 'Concluir 150 missões.', done.length, 150),
    tier('primeiro-mundo', '🪐', 'Primeiro mundo mapeado', 'Mapear o primeiro planeta.', worldsCount, 1),
    tier('cartografo', '🗺️', 'Cartógrafo da própria vida', 'Mapear 5 planetas.', worldsCount, 5),
    tier('autonomia-5', '🚀', 'Autonomia 5', 'Alcançar o nível 5 de capitão.', level, 5),
    tier('autonomia-10', '🌠', 'Autonomia 10', 'Alcançar o nível 10 de capitão.', level, 10),
    tier('ritmo-3', '🔥', 'Ritmo de cruzeiro', 'Concluir missões em 3 dias seguidos.', streak, 3),
    tier('ritmo-7', '☀️', 'Semana em órbita', 'Concluir missões em 7 dias seguidos.', streak, 7),
    tier('o-retorno', '🌱', 'O retorno', 'Voltar e concluir uma missão depois de 7+ dias de pausa. A Andarilha esperou.', returnedAfterBreak(missions) ? 1 : 0, 1),
    tier('pontual', '⏱️', 'Dentro do prazo', 'Concluir 10 missões dentro do prazo.', onTime, 10),
    tier('emergencias', '🚨', 'Emergências respondidas', 'Concluir 10 missões de prioridade alta.', highDone, 10),
    tier('rotina-viva', '🔁', 'Rotina viva', 'Concluir 10 missões recorrentes.', recurringDone, 10),
    tier('planeta-cuidado', '🌿', 'Planeta cuidado', 'Concluir 15 missões num mesmo planeta.', bestWorldDone, 15),
    tier('malha-longe', '🛡️', 'A Malha nem percebe', 'Ter um planeta com Presença da Malha em 0%.', safePlanets, 1),
  ]
}
