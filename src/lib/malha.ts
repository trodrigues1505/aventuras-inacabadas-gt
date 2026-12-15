import type { Mission } from '../types/database'
import { localDateISO } from './date'

/**
 * Presença da Malha por planeta (GDD v4.1) — 0 a 100%.
 *
 * Regras da lore: missão vencida e não concluída +5%; 3 dias sem
 * atividade no planeta +2%; concluir missão −3% (mín. 0). Faixas:
 * Seguro / Observado / Sob pressão / Crítico / Assimilado. Visual
 * cinza/glitch, nunca vermelho/alarme: a Malha não pune, ela observa —
 * e o jogo recompensa voltar.
 *
 * O cálculo é uma simulação cronológica dos eventos que dá para
 * derivar das missões (criação, vencimento, conclusão), refeita do
 * zero a cada leitura. Isso o torna determinístico e idempotente:
 * abrir o app dez vezes no mesmo dia mostra o mesmo número, sem
 * acumular nada. Nada é gravado no banco.
 */

export type MalhaBand = 'seguro' | 'observado' | 'sob-pressao' | 'critico' | 'assimilado'

export type MalhaPresence = {
  /** 0–100 */
  value: number
  band: MalhaBand
  label: string
  /** Frase acolhedora para a UI — sem alarme, sem culpa. */
  note: string
  overdueCount: number
}

const BANDS: { max: number; band: MalhaBand; label: string; note: string }[] = [
  { max: 24, band: 'seguro', label: 'Seguro', note: 'A Malha nem percebe este planeta. Continue no seu ritmo.' },
  { max: 49, band: 'observado', label: 'Observado', note: 'Sinais fracos da Malha por aqui. Uma missão concluída já afasta o enxame.' },
  { max: 74, band: 'sob-pressao', label: 'Sob pressão', note: 'A Malha está padronizando as bordas. Voltar com uma missão pequena já ajuda.' },
  { max: 99, band: 'critico', label: 'Crítico', note: 'O planeta está acinzentando. Qualquer missão concluída aqui conta em dobro no coração da tripulação.' },
  { max: 100, band: 'assimilado', label: 'Assimilado', note: 'A Malha tomou a superfície — mas nada aqui é definitivo. A Missão de Resgate está a caminho do registro de bordo.' },
]

function dayMs(isoDate: string): number {
  return new Date(`${isoDate}T12:00`).getTime()
}

function datePart(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = iso.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null
}

const DAY = 24 * 60 * 60 * 1000

type Event = { at: number; delta: number }

export function computeMalhaPresence(
  planetMissions: Mission[],
  hoje: string = localDateISO(),
): MalhaPresence {
  const todayMs = dayMs(hoje)
  const events: Event[] = []
  const activityDays = new Set<number>()
  let overdueCount = 0

  for (const m of planetMissions) {
    const created = datePart(m.created_at)
    if (created) activityDays.add(dayMs(created))

    const completed = m.status === 'done' ? datePart(m.completed_at) : null
    if (completed) {
      activityDays.add(dayMs(completed))
      events.push({ at: dayMs(completed), delta: -3 })
    }

    if (m.due_date && m.due_date < hoje) {
      // Venceu e (ainda) não foi concluída até o vencimento: +5 no dia
      // seguinte ao prazo. Se concluiu atrasada, o +5 entra e o −3 da
      // conclusão entra depois — a conta conta a história certa.
      const completedLate = completed !== null && completed > m.due_date
      if (m.status !== 'done' || completedLate) {
        events.push({ at: dayMs(m.due_date) + DAY, delta: +5 })
        if (m.status !== 'done') overdueCount += 1
      }
    }
  }

  // Inatividade: +2% a cada bloco completo de 3 dias sem atividade
  // (criar ou concluir missão) no planeta, incluindo o trecho até hoje.
  const sortedActivity = [...activityDays].sort((a, b) => a - b)
  for (let i = 0; i < sortedActivity.length; i += 1) {
    const start = sortedActivity[i]
    const end = i + 1 < sortedActivity.length ? sortedActivity[i + 1] : todayMs
    const gapDays = Math.floor((end - start) / DAY)
    const blocks = Math.floor(gapDays / 3)
    for (let b = 1; b <= blocks; b += 1) {
      events.push({ at: start + b * 3 * DAY, delta: +2 })
    }
  }

  events.sort((a, b) => a.at - b.at)
  let value = 0
  for (const e of events) {
    if (e.at > todayMs) continue
    value = Math.min(100, Math.max(0, value + e.delta))
  }

  const band = BANDS.find((b) => value <= b.max) ?? BANDS[BANDS.length - 1]
  return { value, band: band.band, label: band.label, note: band.note, overdueCount }
}

/** Presença de todos os planetas de uma vez, indexada por world_id. */
export function malhaByWorld(
  missions: Mission[],
  hoje: string = localDateISO(),
): Map<string, MalhaPresence> {
  const byWorld = new Map<string, Mission[]>()
  for (const m of missions) {
    if (!m.world_id) continue
    const list = byWorld.get(m.world_id) ?? []
    list.push(m)
    byWorld.set(m.world_id, list)
  }
  const result = new Map<string, MalhaPresence>()
  for (const [worldId, list] of byWorld) {
    result.set(worldId, computeMalhaPresence(list, hoje))
  }
  return result
}
