import { supabase } from '../lib/supabase'
import {
  buildBackup,
  missionFingerprint,
  sanitizeMissionRow,
  validateBackup,
  type BackupData,
  type BackupFile,
} from '../lib/backup'
import { normalizeCrewSheet, sheetToAlignedRow, sheetToLegacyRow } from '../data/crew'

/**
 * Exportar/importar o registro do capitão (leva 3).
 *
 * Exportação lê só as linhas do próprio jogador (RLS). Importação
 * é mescla não-destrutiva — ver lib/backup.ts. Desafios narrativos
 * são exportados para o arquivo ser completo, mas não são
 * reimportados: eles nascem de RPCs do servidor e recriá-los pelo
 * cliente quebraria as regras do desafio. Isso é dito na prévia.
 */

async function rows(
  table: string,
  filter?: { column: string; value: string },
  optional = false,
): Promise<Record<string, unknown>[]> {
  let query = (supabase.from(table) as any).select('*')
  if (filter) query = query.eq(filter.column, filter.value)
  const { data, error } = await query
  if (error) {
    if (optional) return []
    throw error
  }
  return (data ?? []) as Record<string, unknown>[]
}

export async function exportBackup(userId: string): Promise<BackupFile> {
  const [profile, state, worlds, missions, subtasks, tags, missionTags, links, crew, columns, inventory, field, bridge] =
    await Promise.all([
      rows('profiles', { column: 'user_id', value: userId }),
      rows('player_state', { column: 'user_id', value: userId }),
      rows('player_worlds', { column: 'player_id', value: userId }),
      rows('missions', { column: 'user_id', value: userId }),
      rows('subtasks', { column: 'user_id', value: userId }),
      rows('tags', { column: 'user_id', value: userId }),
      rows('mission_tags'),
      rows('mission_links', { column: 'user_id', value: userId }),
      rows('crew', { column: 'user_id', value: userId }, true),
      rows('kanban_columns', { column: 'user_id', value: userId }, true),
      rows('player_inventory', { column: 'user_id', value: userId }, true),
      rows('narrative_challenges', { column: 'user_id', value: userId }, true),
      rows('bridge_challenges', { column: 'user_id', value: userId }, true),
    ])

  const missionIds = new Set(missions.map((m) => m.id))
  const data: BackupData = {
    profile: profile[0] ?? null,
    player_state: state[0] ?? null,
    player_worlds: worlds,
    missions,
    subtasks,
    tags,
    // mission_tags não tem user_id: filtra pelas missões do capitão.
    mission_tags: missionTags.filter((t) => missionIds.has(t.mission_id as string)),
    mission_links: links,
    crew,
    kanban_columns: columns,
    player_inventory: inventory,
    narrative_challenges: field,
    bridge_challenges: bridge,
  }
  return buildBackup(data)
}

export function downloadBackup(backup: BackupFile): void {
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `aventuras-inacabadas-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

export type ImportReport = {
  missionsInserted: number
  missionsSkipped: number
  worldsInserted: number
  subtasksInserted: number
  tagsInserted: number
  stateRestored: boolean
  warnings: string[]
}

export async function importBackup(
  userId: string,
  raw: unknown,
  options: { restoreState: boolean },
): Promise<ImportReport> {
  // Validação completa antes de qualquer escrita.
  const { backup } = validateBackup(raw)
  const d = backup.data
  const warnings: string[] = []
  const report: ImportReport = {
    missionsInserted: 0,
    missionsSkipped: 0,
    worldsInserted: 0,
    subtasksInserted: 0,
    tagsInserted: 0,
    stateRestored: false,
    warnings,
  }

  // ── Planetas colonizados (catálogo é do servidor; só o vínculo volta)
  const existingWorlds = await rows('player_worlds', { column: 'player_id', value: userId })
  const colonized = new Set(existingWorlds.map((w) => w.world_id as string))
  for (const w of d.player_worlds) {
    const worldId = typeof w.world_id === 'string' ? w.world_id : null
    if (!worldId || colonized.has(worldId)) continue
    const { error } = await (supabase.from('player_worlds') as any).insert({
      player_id: userId,
      world_id: worldId,
      title: typeof w.title === 'string' ? w.title.slice(0, 80) : 'Planeta restaurado',
    })
    if (error) warnings.push(`Planeta ${worldId} não voltou: ${error.message}`)
    else {
      colonized.add(worldId)
      report.worldsInserted += 1
    }
  }

  // ── Etiquetas (mescla por nome)
  const existingTags = await rows('tags', { column: 'user_id', value: userId })
  const tagByName = new Map(existingTags.map((t) => [String(t.name).toLowerCase(), t.id as string]))
  const tagMap = new Map<string, string>()
  for (const t of d.tags) {
    const name = typeof t.name === 'string' ? t.name.trim() : ''
    if (!name) continue
    const found = tagByName.get(name.toLowerCase())
    if (found) {
      tagMap.set(t.id as string, found)
      continue
    }
    const { data, error } = await (supabase.from('tags') as any)
      .insert({ user_id: userId, name: name.slice(0, 60), color: typeof t.color === 'string' ? t.color : 'azure' })
      .select()
      .single()
    if (error) warnings.push(`Etiqueta "${name}" não voltou: ${error.message}`)
    else {
      tagMap.set(t.id as string, data.id as string)
      tagByName.set(name.toLowerCase(), data.id as string)
      report.tagsInserted += 1
    }
  }

  // ── Colunas do kanban (mescla por nome)
  const existingCols = await rows('kanban_columns', { column: 'user_id', value: userId }, true)
  const colByLabel = new Map(existingCols.map((c) => [String(c.label).toLowerCase(), c.id as string]))
  const colMap = new Map<string, string>()
  let nextPosition = existingCols.length
  for (const c of d.kanban_columns) {
    const label = typeof c.label === 'string' ? c.label.trim() : ''
    if (!label) continue
    const found = colByLabel.get(label.toLowerCase())
    if (found) {
      colMap.set(c.id as string, found)
      continue
    }
    const { data, error } = await (supabase.from('kanban_columns') as any)
      .insert({
        user_id: userId,
        label: label.slice(0, 60),
        position: nextPosition,
        img_key: typeof c.img_key === 'string' ? c.img_key : 'varda',
        dot_color: typeof c.dot_color === 'string' ? c.dot_color : 'bg-azure',
      })
      .select()
      .single()
    if (error) warnings.push(`Coluna "${label}" não voltou: ${error.message}`)
    else {
      colMap.set(c.id as string, data.id as string)
      nextPosition += 1
    }
  }

  // ── Missões (cópias novas, deduplicadas)
  const existingMissions = await rows('missions', { column: 'user_id', value: userId })
  const fingerprints = new Set(existingMissions.map((m) => missionFingerprint(m)))
  const missionMap = new Map<string, string>()
  const dependsLater: { newId: string; oldDependsOn: string }[] = []

  for (const m of d.missions) {
    const fp = missionFingerprint(m)
    if (fingerprints.has(fp)) {
      report.missionsSkipped += 1
      continue
    }
    const row = sanitizeMissionRow(m)
    // Planeta que não está colonizado nesta conta: missão volta sem
    // planeta em vez de falhar na chave estrangeira.
    if (row.world_id && !colonized.has(row.world_id as string)) row.world_id = null
    const payload: Record<string, unknown> = { ...row, user_id: userId, depends_on: null }
    const oldColumn = typeof m.custom_column_id === 'string' ? colMap.get(m.custom_column_id) : undefined
    if (oldColumn) payload.custom_column_id = oldColumn

    let { data, error } = await (supabase.from('missions') as any).insert(payload).select().single()
    if (error) {
      // Colunas opcionais (hora/lembrete/recompensa/coluna) podem não
      // existir numa base sem as migrations: tenta o núcleo.
      const { due_time, reminder, reward_xp, reward_credits, reward_resource,
        reward_resource_amount, reward_granted_at, custom_column_id, created_at, ...core } = payload
      void due_time; void reminder; void reward_xp; void reward_credits; void reward_resource
      void reward_resource_amount; void reward_granted_at; void custom_column_id; void created_at
      ;({ data, error } = await (supabase.from('missions') as any).insert(core).select().single())
    }
    if (error) {
      warnings.push(`Missão "${String(m.title)}" não voltou: ${error.message}`)
      continue
    }
    fingerprints.add(fp)
    missionMap.set(m.id as string, data.id as string)
    report.missionsInserted += 1
    if (typeof m.depends_on === 'string') {
      dependsLater.push({ newId: data.id as string, oldDependsOn: m.depends_on })
    }
  }

  for (const dep of dependsLater) {
    const target = missionMap.get(dep.oldDependsOn)
    if (!target) continue
    await (supabase.from('missions') as any)
      .update({ depends_on: target })
      .eq('id', dep.newId)
  }

  // ── Subtarefas, links e etiquetas das missões que voltaram
  for (const s of d.subtasks) {
    const missionId = missionMap.get(s.mission_id as string)
    if (!missionId || typeof s.title !== 'string') continue
    const { error } = await (supabase.from('subtasks') as any).insert({
      mission_id: missionId,
      user_id: userId,
      title: s.title.slice(0, 300),
      done: s.done === true,
      position: typeof s.position === 'number' ? s.position : 0,
    })
    if (!error) report.subtasksInserted += 1
  }
  for (const l of d.mission_links) {
    const missionId = missionMap.get(l.mission_id as string)
    if (!missionId || typeof l.url !== 'string') continue
    await (supabase.from('mission_links') as any).insert({
      mission_id: missionId,
      user_id: userId,
      label: typeof l.label === 'string' ? l.label.slice(0, 120) : 'Link',
      url: l.url.slice(0, 2000),
    })
  }
  for (const mt of d.mission_tags) {
    const missionId = missionMap.get(mt.mission_id as string)
    const tagId = tagMap.get(mt.tag_id as string)
    if (!missionId || !tagId) continue
    await (supabase.from('mission_tags') as any).insert({ mission_id: missionId, tag_id: tagId })
  }

  // ── Tripulação (fichas voltam por cima das atuais)
  // Backup antigo (FOR/AGI/TÉC/INT/INF/PER) é convertido para a
  // ficha do GDD na importação; banco ainda sem a migration 005
  // recebe a codificação legada equivalente.
  for (const c of d.crew) {
    if (typeof c.crew_id !== 'string') continue
    const sheet = normalizeCrewSheet(c)
    if (!sheet) continue
    let { error } = await (supabase.from('crew') as any).upsert(
      { ...sheetToAlignedRow(sheet), user_id: userId },
      { onConflict: 'user_id,crew_id' },
    )
    if (error) {
      ;({ error } = await (supabase.from('crew') as any).upsert(
        { ...sheetToLegacyRow(sheet), user_id: userId },
        { onConflict: 'user_id,crew_id' },
      ))
    }
    if (error) warnings.push(`Ficha de ${c.crew_id} não voltou: ${error.message}`)
  }

  // ── Inventário da loja (se a tabela existir)
  for (const item of d.player_inventory) {
    if (typeof item.item_key !== 'string') continue
    await (supabase.from('player_inventory') as any).upsert(
      { user_id: userId, item_key: item.item_key, quantity: 1 },
      { onConflict: 'user_id,item_key', ignoreDuplicates: true },
    )
  }

  // ── Nível/recursos: só com marcação explícita do capitão
  if (options.restoreState && d.player_state) {
    const s = d.player_state
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : undefined)
    const patch: Record<string, unknown> = {}
    if (num(s.level)) patch.level = Math.max(1, num(s.level)!)
    for (const key of ['xp', 'currency', 'suprimentos', 'dados', 'pulsos', 'hull_damage'] as const) {
      const v = num(s[key])
      if (v !== undefined) patch[key] = key === 'hull_damage' ? Math.min(3, v) : v
    }
    if (typeof s.crew_id === 'string' || s.crew_id === null) patch.crew_id = s.crew_id
    const { error } = await (supabase.from('player_state') as any)
      .update(patch)
      .eq('user_id', userId)
    if (error) warnings.push(`Nível/recursos não voltaram: ${error.message}`)
    else report.stateRestored = true

    if (d.profile && typeof d.profile.display_name === 'string') {
      await (supabase.from('profiles') as any)
        .update({ display_name: d.profile.display_name.slice(0, 80) })
        .eq('user_id', userId)
    }
  }

  if (d.narrative_challenges.length + d.bridge_challenges.length > 0) {
    warnings.push(
      'Desafios narrativos do arquivo não foram reimportados (eles nascem das regras do servidor); o restante voltou.',
    )
  }

  return report
}
