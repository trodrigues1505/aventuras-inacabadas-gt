/**
 * Formato do backup do capitão (leva 3) — validação pura, sem
 * Supabase, para poder testar round-trip com dados fictícios.
 *
 * Importação é MESCLA, nunca substituição: missões entram como
 * cópias novas (deduplicadas por título+criação+prazo+planeta),
 * nada do que já existe é apagado, e nível/recursos só voltam se
 * o capitão marcar explicitamente. Arquivo inválido não escreve
 * nada — a validação roda inteira antes da primeira escrita.
 */

export const BACKUP_APP = 'aventuras-inacabadas'
export const BACKUP_VERSION = 1

export type BackupData = {
  profile: Record<string, unknown> | null
  player_state: Record<string, unknown> | null
  player_worlds: Record<string, unknown>[]
  missions: Record<string, unknown>[]
  subtasks: Record<string, unknown>[]
  tags: Record<string, unknown>[]
  mission_tags: Record<string, unknown>[]
  mission_links: Record<string, unknown>[]
  crew: Record<string, unknown>[]
  kanban_columns: Record<string, unknown>[]
  player_inventory: Record<string, unknown>[]
  narrative_challenges: Record<string, unknown>[]
  bridge_challenges: Record<string, unknown>[]
}

export type BackupFile = {
  app: typeof BACKUP_APP
  kind: 'backup'
  version: number
  exported_at: string
  data: BackupData
}

export type BackupCounts = Record<keyof BackupData, number>

const ARRAY_KEYS = [
  'player_worlds',
  'missions',
  'subtasks',
  'tags',
  'mission_tags',
  'mission_links',
  'crew',
  'kanban_columns',
  'player_inventory',
  'narrative_challenges',
  'bridge_challenges',
] as const

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function buildBackup(data: BackupData, exportedAt = new Date().toISOString()): BackupFile {
  return { app: BACKUP_APP, kind: 'backup', version: BACKUP_VERSION, exported_at: exportedAt, data }
}

/**
 * Valida um objeto qualquer como backup. Lança Error com mensagem
 * clara em português; nunca devolve backup parcial silencioso.
 */
export function validateBackup(raw: unknown): { backup: BackupFile; counts: BackupCounts } {
  if (!isRecord(raw)) throw new Error('O arquivo não é um backup válido (não é um objeto JSON).')
  if (raw.app !== BACKUP_APP || raw.kind !== 'backup') {
    throw new Error('Este arquivo não é um backup do Aventuras Inacabadas.')
  }
  if (typeof raw.version !== 'number' || raw.version < 1) {
    throw new Error('Backup sem versão reconhecível.')
  }
  if (raw.version > BACKUP_VERSION) {
    throw new Error(
      `Backup da versão ${raw.version}, mais novo que esta versão do app (${BACKUP_VERSION}). Atualize o app antes de importar.`,
    )
  }
  if (!isRecord(raw.data)) throw new Error('Backup sem a seção de dados.')

  const data = raw.data as Record<string, unknown>
  const normalized: BackupData = {
    profile: isRecord(data.profile) ? data.profile : null,
    player_state: isRecord(data.player_state) ? data.player_state : null,
    player_worlds: [],
    missions: [],
    subtasks: [],
    tags: [],
    mission_tags: [],
    mission_links: [],
    crew: [],
    kanban_columns: [],
    player_inventory: [],
    narrative_challenges: [],
    bridge_challenges: [],
  }

  for (const key of ARRAY_KEYS) {
    const value = data[key]
    if (value === undefined || value === null) continue // seção ausente = vazia
    if (!Array.isArray(value)) throw new Error(`Seção "${key}" do backup está corrompida.`)
    for (const row of value) {
      if (!isRecord(row)) throw new Error(`Seção "${key}" do backup contém um item inválido.`)
    }
    normalized[key] = value as Record<string, unknown>[]
  }

  // Missão sem título é lixo de arquivo editado à mão: rejeita o
  // arquivo inteiro em vez de importar metade e confundir o registro.
  for (const m of normalized.missions) {
    if (typeof m.title !== 'string' || m.title.trim() === '') {
      throw new Error('O backup contém uma missão sem título. Nada foi importado.')
    }
  }

  const backup: BackupFile = {
    app: BACKUP_APP,
    kind: 'backup',
    version: raw.version,
    exported_at: typeof raw.exported_at === 'string' ? raw.exported_at : '',
    data: normalized,
  }
  const counts = Object.fromEntries(
    Object.entries(normalized).map(([k, v]) => [k, Array.isArray(v) ? v.length : v ? 1 : 0]),
  ) as BackupCounts
  return { backup, counts }
}

/** Impressão digital para deduplicar missão já existente na mescla. */
export function missionFingerprint(m: {
  title?: unknown
  created_at?: unknown
  due_date?: unknown
  world_id?: unknown
}): string {
  return [
    typeof m.title === 'string' ? m.title.trim().toLowerCase() : '',
    typeof m.created_at === 'string' ? m.created_at : '',
    typeof m.due_date === 'string' ? m.due_date : '',
    typeof m.world_id === 'string' ? m.world_id : '',
  ].join('|')
}

const PRIORITIES = new Set(['low', 'mid', 'high'])
const STATUSES = new Set(['open', 'in_progress', 'review', 'done'])
const TYPES = new Set(['rotina', 'operacao', 'emergencia'])
const RECURRENCES = new Set(['daily', 'weekly', 'monthly', 'custom'])
const RESOURCES = new Set(['suprimentos', 'dados', 'pulsos'])

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null
}
function bool(v: unknown): boolean {
  return v === true
}

/**
 * Linha de missão pronta para inserir a partir do backup, só com
 * campos conhecidos e valores saneados. id/user_id/depends_on e
 * custom_column_id são resolvidos pelo serviço de importação.
 */
export function sanitizeMissionRow(m: Record<string, unknown>): Record<string, unknown> {
  return {
    title: (m.title as string).trim().slice(0, 300),
    description: str(m.description),
    world_id: str(m.world_id),
    priority: PRIORITIES.has(m.priority as string) ? m.priority : 'mid',
    status: STATUSES.has(m.status as string) ? m.status : 'open',
    type: TYPES.has(m.type as string) ? m.type : 'operacao',
    due_date: str(m.due_date),
    due_time: str(m.due_time),
    reminder: bool(m.reminder),
    reward: Math.max(0, num(m.reward) ?? 0),
    completed_at: str(m.completed_at),
    estimated_minutes: num(m.estimated_minutes),
    recurrence: RECURRENCES.has(m.recurrence as string) ? m.recurrence : null,
    recurrence_days: num(m.recurrence_days),
    reward_xp: num(m.reward_xp),
    reward_credits: num(m.reward_credits),
    reward_resource: RESOURCES.has(m.reward_resource as string) ? m.reward_resource : null,
    reward_resource_amount: num(m.reward_resource_amount),
    reward_granted_at: str(m.reward_granted_at),
    created_at: str(m.created_at) ?? undefined,
  }
}
