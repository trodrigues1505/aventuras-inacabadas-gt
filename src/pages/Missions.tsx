import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Bell,
  CalendarDays,
  Check,
  ChevronRight,
  Clock,
  Maximize2,
  Minimize2,
  Coins,
  ExternalLink,
  Link2,
  Lock,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { Button } from '../components/Button'
import { Badge, ConfirmDialog, EmptyState } from '../components/Bits'
import { Field, Input, Select, Textarea } from '../components/Field'
import { Modal } from '../components/Modal'
import { QuickCapture } from '../components/QuickCapture'
import { useAuth } from '../hooks/AuthProvider'
import { useGame } from '../hooks/GameProvider'
import { useToast } from '../hooks/ToastProvider'
import {
  listKanbanColumns, createKanbanColumn, deleteKanbanColumn, imgSrc,
} from '../services/kanbanService'
import type { KanbanColumn } from '../types/database'
import {
  createLink,
  createMission,
  createSubtask,
  createTag,
  deleteMission,
  deleteLink,
  deleteSubtask,
  listAllMissionTags,
  listLinks,
  listMissionTags,
  listSubtasks,
  listTags,
  setMissionTags,
  toggleMission,
  toggleSubtask,
  updateMission,
  computeMissionReward,
  type MissionDraft,
} from '../services/missionService'
import { ACCENT, PRIORITY_LABEL } from '../data/gameConfig'
import { ATTRIBUTE_LABEL, formatModifier } from '../data/crew'
import { localDateISO } from '../lib/date'
import { nextDueDate, shortDate } from '../lib/recurrence'
import type { Mission, MissionLink, MissionStatus, MissionType, Priority, Recurrence, Subtask, Tag as TagType, World } from '../types/database'

type KanbanCol = { key: MissionStatus; label: string; color: string; dot: string; sub: string; img: string }

const COLUMNS: KanbanCol[] = [
  { key: 'open',        label: 'Mapeadas',      color: 'text-faint',  dot: 'bg-faint', sub: 'Missões identificadas e prontas para iniciar.', img: 'assets/kanban/kanban-header-mapeadas.webp' },
  { key: 'in_progress', label: 'Em Curso',       color: 'text-azure',  dot: 'bg-azure', sub: 'Missões em andamento.',                         img: 'assets/kanban/kanban-header-em-curso.webp' },
  { key: 'review',      label: 'Para Confirmar', color: 'text-ember',  dot: 'bg-ember', sub: 'Aguardando validação ou próximos passos.',       img: 'assets/kanban/kanban-header-para-confirmar.webp' },
  { key: 'done',        label: 'Arquivadas',     color: 'text-good',   dot: 'bg-good',  sub: 'Missões concluídas ou canceladas.',              img: 'assets/kanban/kanban-header-arquivadas.webp' },
]

const PRIORITY_TONE: Record<Priority, 'bad' | 'ember' | 'good'> = {
  high: 'bad', mid: 'ember', low: 'good',
}

const RECURRENCE_LABEL: Record<Recurrence, string> = {
  daily: 'Diária', weekly: 'Semanal', monthly: 'Mensal', custom: 'Personalizada',
}

const MISSION_TYPE_ICON: Record<MissionType, string> = {
  rotina: '📦',
  operacao: '💾',
  emergencia: '📡',
}

const MISSION_TYPE_TOOLTIP: Record<MissionType, string> = {
  rotina: 'Rotina · gera Suprimentos',
  operacao: 'Operação · gera Dados',
  emergencia: 'Emergência · gera Pulsos',
}


const BLANK: MissionDraft = {
  title: '', description: null, world_id: null,
  priority: 'mid', type: 'operacao', due_date: null, due_time: null, reminder: false,
  estimated_minutes: null,
  recurrence: null, recurrence_days: null, depends_on: null,
}

export default function Missions() {
  const { session, playerState, applyPlayerState } = useAuth()
  const { worlds, missions, putMission, dropMission, loading } = useGame()
  const toast = useToast()

  const [searchParams, setSearchParams] = useSearchParams()
  const [worldFilter, setWorldFilter] = useState('')
  const [query, setQuery] = useState('')
  const [priorityFilter, setPriorityFilter] = useState('')
  // prazo: '' | 'hoje' | 'semana' | 'vencidas' | 'sem-prazo'
  const [dueFilter, setDueFilter] = useState(() => searchParams.get('prazo') ?? '')
  const [tagFilter, setTagFilter] = useState('')
  const [sortBy, setSortBy] = useState<'prazo' | 'prioridade' | 'criacao'>('prazo')
  const [allTags, setAllTags] = useState<TagType[]>([])
  const [missionTags, setMissionTags] = useState<Map<string, string[]>>(new Map())
  const [editing, setEditing] = useState<Mission | null>(null)
  const [composing, setComposing] = useState(false)
  const [removing, setRemoving] = useState<Mission | null>(null)
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<string | null>(null)
  const [customCols, setCustomCols] = useState<KanbanColumn[]>([])
  const [addingCol, setAddingCol] = useState(false)
  const [newColName, setNewColName] = useState('')
  const [expandedCol, setExpandedCol] = useState<string | null>(null)
  const [colOrder, setColOrder] = useState<string[]>(() => COLUMNS.map(c => c.key))
  const dragColRef = useRef<string | null>(null)

  useEffect(() => {
    if (!session?.user.id) return
    listTags(session.user.id).then(setAllTags).catch(() => {})
    listAllMissionTags().then(setMissionTags).catch(() => {})
  }, [session?.user.id, missions.length])

  const filtered = useMemo(() => {
    const hoje = localDateISO()
    const semana = localDateISO(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
    const q = query.trim().toLowerCase()
    const list = missions.filter((m) => {
      if (worldFilter && m.world_id !== worldFilter) return false
      if (priorityFilter && m.priority !== priorityFilter) return false
      if (tagFilter && !(missionTags.get(m.id) ?? []).includes(tagFilter)) return false
      if (q && !`${m.title} ${m.description ?? ''}`.toLowerCase().includes(q)) return false
      switch (dueFilter) {
        case 'hoje':
          return m.status !== 'done' && m.due_date !== null && m.due_date <= hoje
        case 'semana':
          return m.status !== 'done' && m.due_date !== null && m.due_date <= semana
        case 'vencidas':
          return m.status !== 'done' && m.due_date !== null && m.due_date < hoje
        case 'sem-prazo':
          return m.due_date === null
        default:
          return true
      }
    })
    const prio = { high: 0, mid: 1, low: 2 } as const
    return [...list].sort((a, b) => {
      if (sortBy === 'prioridade') return prio[a.priority] - prio[b.priority]
      if (sortBy === 'criacao') return a.created_at < b.created_at ? 1 : -1
      // prazo: vencidas/hoje primeiro, sem prazo por último
      if (a.due_date && b.due_date) return a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : prio[a.priority] - prio[b.priority]
      if (a.due_date) return -1
      if (b.due_date) return 1
      return prio[a.priority] - prio[b.priority]
    })
  }, [missions, worldFilter, priorityFilter, tagFilter, missionTags, query, dueFilter, sortBy])

  const byStatus = useMemo(() => {
    // Excluir missões em colunas custom (têm custom_column_id) das colunas fixas
    const noCustom = filtered.filter((m) => !(m as any).custom_column_id)
    return Object.fromEntries(
      COLUMNS.map((col) => [col.key, noCustom.filter((m) => m.status === col.key)]),
    ) as Record<MissionStatus, Mission[]>
  }, [filtered])

  const agendaView = dueFilter === 'hoje' || dueFilter === 'semana'

  // Verifica se missão está bloqueada por dependência
  function isBlocked(mission: Mission): boolean {
    if (!mission.depends_on) return false
    const dep = missions.find((m) => m.id === mission.depends_on)
    return dep ? dep.status !== 'done' : false
  }

  async function save(draft: MissionDraft) {
    if (!session) return
    setBusy(true)
    try {
      const saved = editing
        ? await updateMission(editing.id, draft)
        : await createMission(session.user.id, draft)
      putMission(saved)
      toast('success', editing ? 'Missão atualizada.' : 'Missão registrada.')
      setComposing(false)
      setEditing(null)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setBusy(false)
    }
  }

  /** Concluir em 1 clique, de qualquer coluna — mesmo caminho da leva 1. */
  async function complete(mission: Mission) {
    if (!playerState || pending || isBlocked(mission) || mission.status === 'done') return
    setPending(mission.id)
    try {
      const result = await toggleMission(mission, playerState, missions)
      if ((mission as any).custom_column_id) {
        const { supabase: sb } = await import('../lib/supabase')
        await (sb.from('missions') as any).update({ custom_column_id: null }).eq('id', mission.id)
        result.mission = { ...result.mission, custom_column_id: null } as any
      }
      putMission(result.mission)
      applyPlayerState(result.state)
      if (result.crewNote) toast('info', result.crewNote, result.crewId ?? undefined)
      if (result.planetNote) toast('info', result.planetNote)
      if (result.leveledUpTo) {
        toast('reward', `Autonomia ${result.leveledUpTo}. A Andarilha alcança mais longe.`)
      } else if (result.xpGained > 0) {
        toast('reward', rewardToastText(result))
      }
      if (result.attributeLevelUp) {
        const { attribute, newValue } = result.attributeLevelUp
        toast('reward', `${ATTRIBUTE_LABEL[attribute as keyof typeof ATTRIBUTE_LABEL]} subiu para ${formatModifier(newValue)}!`)
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível concluir.')
    } finally {
      setPending(null)
    }
  }

  async function advance(mission: Mission) {
    if (pending || isBlocked(mission)) return
    const cols = COLUMNS.map((c) => c.key)
    const idx = cols.indexOf(mission.status)
    if (idx === -1 || idx >= cols.length - 1) return
    const nextStatus = cols[idx + 1]

    if (nextStatus === 'done') {
      await complete(mission)
      return
    }

    setPending(mission.id)
    try {
      const saved = await updateMission(mission.id, { status: nextStatus })
      putMission(saved)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível mover.')
    } finally {
      setPending(null)
    }
  }

  async function reopen(mission: Mission) {
    if (!playerState || pending) return
    setPending(mission.id)
    try {
      const result = await toggleMission(mission, playerState, missions)
      putMission(result.mission)
      applyPlayerState(result.state)
      toast('info', 'Missão reaberta.')
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível reabrir.')
    } finally {
      setPending(null)
    }
  }

  async function confirmRemove() {
    if (!removing) return
    setBusy(true)
    try {
      const nextState = await deleteMission(removing, playerState)
      if (nextState) applyPlayerState(nextState)
      dropMission(removing.id)
      toast('info', 'Missão excluída.')
      setRemoving(null)
      setEditing(null)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível excluir.')
    } finally {
      setBusy(false)
    }
  }

  async function addCustomColumn() {
    if (!newColName.trim() || !session?.user.id) return
    try {
      const col = await createKanbanColumn(session.user.id, newColName.trim(), customCols.length)
      setCustomCols(prev => [...prev, col])
      setNewColName('')
      setAddingCol(false)
    } catch (e) { toast('error', e instanceof Error ? e.message : 'Erro ao criar coluna') }
  }

  async function removeCustomColumn(id: string) {
    try {
      await deleteKanbanColumn(id)
      setCustomCols(prev => prev.filter(c => c.id !== id))
    } catch (e) { toast('error', e instanceof Error ? e.message : 'Erro ao remover coluna') }
  }

  // Carregar colunas custom do banco
  useEffect(() => {
    if (!session?.user.id) return
    listKanbanColumns(session.user.id).then(setCustomCols).catch((err) => { console.warn('kanban_columns:', err?.message ?? err) })
  }, [session?.user.id])

  const noWorlds = worlds.length === 0

  return (
    <main className="flex h-full min-h-0 flex-col">
      {/* ── Captura rápida + filtros ─────────────────────── */}
      <div className="mb-3 px-4 pt-4 sm:px-5 md:px-10">
        <QuickCapture worldId={worldFilter || null} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 px-4 sm:px-5 md:px-10">
        <div className="relative w-full sm:w-auto">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar missão…"
            aria-label="Buscar missão"
            className="h-11 w-full rounded-[10px] border border-line bg-surface pl-9 pr-3 text-[13px] text-text placeholder:text-faint focus:border-azure focus:outline-none focus:ring-[3px] focus:ring-azure/15 sm:w-[180px] md:h-10"
          />
        </div>
        {worlds.length > 0 && (
          <Select aria-label="Filtrar por planeta" value={worldFilter} onChange={(e) => setWorldFilter(e.target.value)} className="w-auto min-w-0 flex-1 basis-[46%] sm:flex-none sm:basis-auto sm:min-w-[150px]">
            <option value="">Todos os planetas</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>{w.icon} {w.name}</option>
            ))}
          </Select>
        )}
        <Select aria-label="Filtrar por prazo" value={dueFilter}
          onChange={(e) => { setDueFilter(e.target.value); setSearchParams(e.target.value ? { prazo: e.target.value } : {}) }}
          className="w-auto min-w-0 flex-1 basis-[46%] sm:flex-none sm:basis-auto sm:min-w-[130px]">
          <option value="">Todos os prazos</option>
          <option value="hoje">Hoje (e vencidas)</option>
          <option value="semana">Próximos 7 dias</option>
          <option value="vencidas">Vencidas</option>
          <option value="sem-prazo">Sem prazo</option>
        </Select>
        <Select aria-label="Filtrar por prioridade" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)} className="w-auto min-w-0 flex-1 basis-[46%] sm:flex-none sm:basis-auto sm:min-w-[130px]">
          <option value="">Toda prioridade</option>
          <option value="high">Alta</option>
          <option value="mid">Média</option>
          <option value="low">Baixa</option>
        </Select>
        {allTags.length > 0 && (
          <Select aria-label="Filtrar por etiqueta" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="w-auto min-w-0 flex-1 basis-[46%] sm:flex-none sm:basis-auto sm:min-w-[130px]">
            <option value="">Toda etiqueta</option>
            {allTags.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </Select>
        )}
        <Select aria-label="Ordenar missões" value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="w-auto min-w-0 flex-1 basis-[46%] sm:flex-none sm:basis-auto sm:min-w-[140px]">
          <option value="prazo">Ordenar: prazo</option>
          <option value="prioridade">Ordenar: prioridade</option>
          <option value="criacao">Ordenar: criação</option>
        </Select>
        <div className="ml-auto max-sm:w-full">
          <Button className="max-sm:w-full" onClick={() => setComposing(true)} disabled={noWorlds}>
            <Plus size={15} aria-hidden />
            Nova missão
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 sm:px-5 md:px-10">


      {noWorlds && !loading ? (
        <div className="rounded-[16px] border border-line bg-surface">
          <EmptyState
            icon={Radar}
            title="Mapeie um planeta primeiro"
            note="Toda missão pertence a um planeta. Crie um em Planetas e volte aqui."
          />
        </div>
      ) : agendaView ? (
        <AgendaList
          missions={filtered}
          worlds={worlds}
          pending={pending}
          isBlocked={isBlocked}
          allMissions={missions}
          onComplete={complete}
          onEdit={setEditing}
          semana={dueFilter === 'semana'}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto md:overflow-x-auto md:overflow-y-hidden">
          <div className="flex flex-col gap-4 md:h-full md:min-w-[780px] md:flex-row md:gap-3">

            {/* ── Colunas fixas ── */}
            {colOrder.map((colKey) => {
              const col = COLUMNS.find(c => c.key === colKey)!
              const cards = byStatus[col.key] ?? []
              const isExpanded = expandedCol === col.key
              const isCollapsed = expandedCol !== null && expandedCol !== col.key

              return (
                <div
                  key={col.key}
                  className={`flex w-full shrink-0 flex-col transition-all duration-300 ease-in-out md:w-auto ${
                    isExpanded  ? 'md:flex-[3] md:min-w-[360px]' :
                    isCollapsed ? 'max-md:hidden md:w-12 md:min-w-[48px] md:shrink-0' :
                                  'md:flex-1 md:min-w-[176px]'
                  }`}
                  onDragOver={(e) => {
                    if (dragColRef.current && dragColRef.current !== col.key) { e.preventDefault(); return }
                    e.preventDefault(); e.dataTransfer.dropEffect = 'move'
                  }}
                  onDrop={async (e) => {
                    e.preventDefault()
                    // Reordenação de coluna
                    if (dragColRef.current && dragColRef.current !== col.key) {
                      const from = dragColRef.current; dragColRef.current = null
                      setColOrder(prev => {
                        const next = [...prev]
                        const fi = next.indexOf(from), ti = next.indexOf(col.key)
                        if (fi === -1 || ti === -1) return prev
                        next.splice(fi, 1); next.splice(ti, 0, from)
                        return next
                      }); return
                    }
                    // Drop de card
                    const id = e.dataTransfer.getData('mission-id'); if (!id) return
                    const m = missions.find((x) => x.id === id); if (!m) return
                    // Previne double-completion
                    if (col.key === 'done' && m.status === 'done') return
                    if (col.key === m.status && !(m as any).custom_column_id) return
                    if (col.key === 'done') {
                      if (!playerState) return
                      setPending(id)
                      try {
                        const result = await toggleMission(m, playerState, missions)
                        // Limpar custom_column_id se veio de coluna custom
                        if ((m as any).custom_column_id) {
                          const { supabase: sb } = await import('../lib/supabase')
                          await (sb.from('missions') as any).update({ custom_column_id: null }).eq('id', id)
                          result.mission = { ...result.mission, custom_column_id: null } as any
                        }
                        putMission(result.mission); applyPlayerState(result.state)
                        if (result.crewNote) toast('info', result.crewNote, result.crewId ?? undefined)
                        if (result.planetNote) toast('info', result.planetNote)
                        if (result.leveledUpTo) toast('reward', `Autonomia ${result.leveledUpTo}. A Andarilha alcança mais longe.`)
                        else if (result.xpGained > 0) toast('reward', rewardToastText(result))
                        if (result.attributeLevelUp) {
                          const { attribute, newValue } = result.attributeLevelUp
                          toast('reward', `${ATTRIBUTE_LABEL[attribute as keyof typeof ATTRIBUTE_LABEL]} subiu para ${formatModifier(newValue)}!`)
                        }
                      } catch (err) { toast('error', err instanceof Error ? err.message : 'Erro') }
                      finally { setPending(null) }
                    } else {
                      try {
                        const updated = await updateMission(id, { status: col.key })
                        // Limpar custom_column_id ao mover para coluna fixa
                        if ((m as any).custom_column_id) {
                          const { supabase: sb } = await import('../lib/supabase')
                          await (sb.from('missions') as any).update({ custom_column_id: null }).eq('id', id)
                        }
                        putMission({ ...updated, custom_column_id: null } as any)
                      } catch (err) { toast('error', err instanceof Error ? err.message : 'Erro') }
                    }
                  }}
                >
                  {/* Header — arrastável para reordenar */}
                  <div
                    className="mb-3 cursor-grab overflow-hidden rounded-[12px] border border-line active:cursor-grabbing"
                    draggable
                    onDragStart={(e) => { dragColRef.current = col.key; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('col-key', col.key) }}
                    onDragEnd={() => { dragColRef.current = null }}
                  >
                    {isCollapsed ? (
                      /* Coluna minimizada — aba vertical */
                      <div className="flex h-full min-h-[72px] flex-col items-center justify-between rounded-[12px] border border-line/50 bg-raised/30 py-2.5">
                        <button type="button" onClick={() => setExpandedCol(null)} className="text-faint hover:text-azure" title="Restaurar todas">
                          <ChevronRight size={13} />
                        </button>
                        <span className={`size-2 rounded-full ${col.dot}`} />
                        <span className="text-[9px] text-faint" style={{ writingMode: 'vertical-rl', letterSpacing: 1 }}>
                          {col.label} · {cards.length}
                        </span>
                      </div>
                    ) : (
                      <div className="relative h-[64px] overflow-hidden">
                        <img src={col.img} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" aria-hidden />
                        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.6) 0%, transparent 100%)' }} />
                        <div className="absolute bottom-0 left-0 flex w-full items-end justify-between px-3 pb-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={`size-2 rounded-full ${col.dot}`} aria-hidden />
                              <h2 className="truncate text-[13px] font-semibold text-white">{col.label}</h2>
                            </div>
                            <p className="max-w-[150px] truncate text-[10px] text-white/55">{col.sub}</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] tabular-nums text-white backdrop-blur-sm">{cards.length}</span>
                            <button type="button"
                              onClick={(e) => { e.stopPropagation(); setExpandedCol(isExpanded ? null : col.key) }}
                              className="rounded-full bg-white/10 p-1 text-white/60 hover:bg-white/25 hover:text-white"
                              title={isExpanded ? 'Restaurar' : 'Maximizar'}>
                              {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Cards — só renderiza se não minimizado */}
                  {!isCollapsed && (
                    <div className="flex flex-col gap-2 rounded-[14px] bg-raised/50 p-2 md:min-h-0 md:flex-1 md:overflow-y-auto">
                      {loading ? <SkeletonCards /> : cards.length === 0 ? (
                        <div className="flex flex-1 items-center justify-center py-8">
                          <p className="text-[12px] text-faint">Vazio</p>
                        </div>
                      ) : (
                        cards.map((mission) => (
                          <KanbanCard key={mission.id} mission={mission}
                            world={worlds.find((w) => w.id === mission.world_id) ?? null}
                            pending={pending === mission.id} isDone={col.key === 'done'}
                            blocked={isBlocked(mission)}
                            blockedBy={missions.find((m) => m.id === mission.depends_on) ?? null}
                            onAdvance={() => advance(mission)} onComplete={() => complete(mission)} onReopen={() => reopen(mission)} onEdit={() => setEditing(mission)}
                          />
                        ))
                      )}
                      {col.key !== 'done' && !loading && (
                        <button type="button" onClick={() => setComposing(true)} disabled={noWorlds}
                          className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-dashed border-line px-3 py-2 text-[12px] text-faint transition-colors duration-150 hover:border-azure/40 hover:text-azure disabled:cursor-not-allowed disabled:opacity-40 md:min-h-0">
                          <Plus size={13} aria-hidden />Nova missão
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}

            {/* ── Colunas custom ── */}
            {customCols.map((cc) => {
              const colMissions = filtered.filter(m => (m as any).custom_column_id === cc.id)

              const isExpanded = expandedCol === cc.id
              const isCollapsed = expandedCol !== null && expandedCol !== cc.id

              return (
                <div
                  key={cc.id}
                  className={`flex w-full shrink-0 flex-col transition-all duration-300 ease-in-out md:w-auto ${
                    isExpanded  ? 'md:flex-[3] md:min-w-[360px]' :
                    isCollapsed ? 'max-md:hidden md:w-12 md:min-w-[48px] md:shrink-0' :
                                  'md:flex-1 md:min-w-[176px]'
                  }`}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }}
                  onDrop={async (e) => {
                    e.preventDefault()
                    const id = e.dataTransfer.getData('mission-id'); if (!id) return
                    const m = missions.find((x) => x.id === id); if (!m) return
                    // Já está nessa coluna custom
                    if ((m as any).custom_column_id === cc.id) return
                    try {
                      const updated = await updateMission(id, { status: 'in_progress' })
                      const { supabase: sb } = await import('../lib/supabase')
                      await (sb.from('missions') as any).update({ custom_column_id: cc.id }).eq('id', id)
                      putMission({ ...updated, custom_column_id: cc.id } as any)
                    } catch (err) { toast('error', err instanceof Error ? err.message : 'Erro') }
                  }}
                >
                  {/* Header custom */}
                  <div className="mb-3 overflow-hidden rounded-[12px] border border-line">
                    {isCollapsed ? (
                      <div className="flex h-full min-h-[72px] flex-col items-center justify-between rounded-[12px] border border-line/50 bg-raised/30 py-2.5">
                        <button type="button" onClick={() => setExpandedCol(null)} className="text-faint hover:text-azure" title="Restaurar todas">
                          <ChevronRight size={13} />
                        </button>
                        <span className={`size-2 rounded-full ${cc.dot_color}`} />
                        <span className="text-[9px] text-faint" style={{ writingMode: 'vertical-rl', letterSpacing: 1 }}>
                          {cc.label} · {colMissions.length}
                        </span>
                      </div>
                    ) : (
                      <div className="relative h-[64px] overflow-hidden">
                        <img src={imgSrc(cc.img_key)} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" aria-hidden />
                        <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,0.6) 0%, transparent 100%)' }} />
                        <div className="absolute bottom-0 left-0 flex w-full items-end justify-between px-3 pb-2">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={`size-2 rounded-full ${cc.dot_color}`} aria-hidden />
                              <h2 className="truncate text-[13px] font-semibold text-white">{cc.label}</h2>
                            </div>
                            <p className="text-[10px] text-white/55">Coluna personalizada</p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] tabular-nums text-white backdrop-blur-sm">{colMissions.length}</span>
                            <button type="button"
                              onClick={(e) => { e.stopPropagation(); setExpandedCol(isExpanded ? null : cc.id) }}
                              className="rounded-full bg-white/10 p-1 text-white/60 hover:bg-white/25 hover:text-white"
                              title={isExpanded ? 'Restaurar' : 'Maximizar'}>
                              {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                            </button>
                            <button type="button" onClick={() => removeCustomColumn(cc.id)}
                              className="rounded-full bg-white/10 p-1 text-white/50 hover:bg-red-400/30 hover:text-white" aria-label="Remover coluna">
                              <X size={10} />
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {!isCollapsed && (
                    <div className="flex flex-col gap-2 rounded-[14px] bg-raised/50 p-2 md:min-h-0 md:flex-1 md:overflow-y-auto">
                      {colMissions.length === 0 ? (
                        <div className="flex flex-1 items-center justify-center py-8">
                          <p className="text-[12px] text-faint">Arraste missões aqui</p>
                        </div>
                      ) : (
                        colMissions.map((mission) => (
                          <KanbanCard key={mission.id} mission={mission}
                            world={worlds.find(w => w.id === mission.world_id) ?? null}
                            pending={pending === mission.id} isDone={false}
                            blocked={isBlocked(mission)}
                            blockedBy={missions.find(m => m.id === mission.depends_on) ?? null}
                            onAdvance={() => advance(mission)} onComplete={() => complete(mission)} onReopen={() => reopen(mission)} onEdit={() => setEditing(mission)}
                          />
                        ))
                      )}
                      <button type="button" onClick={() => setComposing(true)} disabled={noWorlds}
                        className="mt-1 flex min-h-11 w-full items-center gap-2 rounded-[10px] border border-dashed border-line px-3 py-2 text-[12px] text-faint transition-colors duration-150 hover:border-azure/40 hover:text-azure disabled:cursor-not-allowed disabled:opacity-40 md:min-h-0">
                        <Plus size={13} aria-hidden />Nova missão
                      </button>
                    </div>
                  )}
                </div>
              )
            })}

            {/* ── Botão nova coluna ── */}
            <div className="flex w-full shrink-0 flex-col md:w-[168px]">
              {addingCol ? (
                <div className="rounded-[12px] border border-line bg-surface p-3">
                  <input type="text" placeholder="Nome da coluna" value={newColName}
                    onChange={(e) => setNewColName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addCustomColumn()} autoFocus
                    className="mb-2 h-8 w-full rounded-[8px] border border-line bg-raised px-3 text-[13px] text-text outline-none focus:border-azure" />
                  <div className="flex gap-2">
                    <button type="button" onClick={addCustomColumn}
                      className="flex-1 rounded-[8px] bg-azure px-3 py-1.5 text-[12px] font-medium text-white hover:bg-azure/90">Criar</button>
                    <button type="button" onClick={() => { setAddingCol(false); setNewColName('') }}
                      className="rounded-[8px] px-3 py-1.5 text-[12px] text-faint hover:text-text">Cancelar</button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setAddingCol(true)}
                  className="flex h-[64px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-[12px] border border-dashed border-line text-[12px] text-faint transition-colors duration-150 hover:border-azure/40 hover:text-azure">
                  <Plus size={14} aria-hidden />Nova coluna
                </button>
              )}
            </div>

          </div>
        </div>
      )}

            </div>{/* fim da área de kanban com px */}

      <MissionForm
        key={editing?.id ?? (composing ? 'new' : 'closed')}
        open={composing || editing !== null}
        mission={editing}
        worlds={worlds}
        allMissions={missions}
        busy={busy}
        userId={session?.user.id ?? ''}
        crewId={playerState?.crew_id ?? null}
        onSave={save}
        onDelete={editing ? () => setRemoving(editing) : undefined}
        onClose={() => { setComposing(false); setEditing(null) }}
      />

      <ConfirmDialog
        open={removing !== null}
        busy={busy}
        title="Excluir missão?"
        message={`"${removing?.title}" será removida do registro. Isso não pode ser desfeito.`}
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </main>
  )
}

const RESOURCE_TOAST_LABEL = { suprimentos: 'Suprimentos', dados: 'Dados', pulsos: 'Pulsos' } as const

/** Toast de conclusão completo: XP, créditos E o recurso ganho. */
function rewardToastText(result: { xpGained: number; creditsGained: number; resourceKey: keyof typeof RESOURCE_TOAST_LABEL; resourceGained: number }): string {
  const parts = [`+${result.xpGained} XP`, `+${result.creditsGained} créditos`]
  if (result.resourceGained > 0) {
    parts.push(`+${result.resourceGained} ${RESOURCE_TOAST_LABEL[result.resourceKey]}`)
  }
  return parts.join(' · ')
}

// ─── Agenda: Hoje / Semana ───────────────────────────────────────
// Lista agrupada por vencidas, hoje e próximos dias — a Ponte aponta
// para cá pelo filtro de prazo. Concluir continua em 1 clique.

function AgendaList({
  missions, worlds, pending, isBlocked, allMissions, onComplete, onEdit, semana,
}: {
  missions: Mission[]
  worlds: World[]
  pending: string | null
  isBlocked: (m: Mission) => boolean
  allMissions: Mission[]
  onComplete: (m: Mission) => void
  onEdit: (m: Mission) => void
  semana: boolean
}) {
  const hoje = localDateISO()
  const groups: { label: string; items: Mission[] }[] = [
    { label: 'Vencidas — a Malha observa, sem pressa', items: missions.filter((m) => m.due_date && m.due_date < hoje) },
    { label: 'Hoje', items: missions.filter((m) => m.due_date === hoje) },
    ...(semana
      ? [{ label: 'Próximos 7 dias', items: missions.filter((m) => m.due_date && m.due_date > hoje) }]
      : []),
  ]
  const total = groups.reduce((n, g) => n + g.items.length, 0)

  if (total === 0) {
    return (
      <div className="rounded-[16px] border border-line bg-surface">
        <EmptyState
          icon={Radar}
          title={semana ? 'Semana livre no registro de bordo' : 'Nada para hoje'}
          note="Nenhuma missão com prazo neste período. A Andarilha segue em voo tranquilo."
        />
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto pb-2">
      {groups.filter((g) => g.items.length > 0).map((g) => (
        <section key={g.label} className="mb-5">
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-faint">
            {g.label} · {g.items.length}
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {g.items.map((mission) => (
              <KanbanCard
                key={mission.id}
                mission={mission}
                world={worlds.find((w) => w.id === mission.world_id) ?? null}
                pending={pending === mission.id}
                isDone={false}
                blocked={isBlocked(mission)}
                blockedBy={allMissions.find((m) => m.id === mission.depends_on) ?? null}
                onAdvance={() => {}}
                onComplete={() => onComplete(mission)}
                onReopen={() => {}}
                onEdit={() => onEdit(mission)}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

// ─── Kanban Card ─────────────────────────────────────────────────

function KanbanCard({
  mission, world, pending, isDone, blocked, blockedBy,
  onAdvance, onComplete, onReopen, onEdit,
}: {
  mission: Mission
  world: World | null
  pending: boolean
  isDone: boolean
  blocked: boolean
  blockedBy: Mission | null
  onAdvance: () => void
  onComplete: () => void
  onReopen: () => void
  onEdit: () => void
}) {
  const accent = world ? (ACCENT[world.accent] ?? ACCENT.azure) : null
  const overdue = !isDone && mission.due_date &&
    mission.due_date < localDateISO()

  return (
    <article
      draggable={!isDone && !blocked && !pending}
      onDragStart={(e) => {
        e.dataTransfer.setData('mission-id', mission.id)
        e.dataTransfer.effectAllowed = 'move'
        setTimeout(() => { (e.target as HTMLElement).style.opacity = '0.4' }, 0)
      }}
      onDragEnd={(e) => { (e.target as HTMLElement).style.opacity = '' }}
      className={`group relative flex flex-col gap-2 rounded-[12px] border bg-surface p-3 transition-all duration-150 hover:shadow-sm ${
        isDone ? 'opacity-60 border-line' :
        blocked ? 'border-faint/40 bg-raised/60' : 'border-line'
      } ${pending ? 'opacity-50' : ''} ${!isDone && !blocked ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      {blocked && (
        <div className="flex items-center gap-1.5 rounded-[6px] bg-ember/10 px-2 py-1">
          <Lock size={10} className="text-ember" aria-hidden />
          <span className="text-[11px] text-ember">
            Aguarda: {blockedBy?.title ?? '…'}
          </span>
        </div>
      )}

      <div className="flex items-start gap-2">
        {!isDone && (
          <button
            type="button"
            onClick={onComplete}
            disabled={pending || blocked}
            aria-label={`Concluir ${mission.title}`}
            title="Concluir missão"
            className="-m-2 grid size-11 shrink-0 place-items-center rounded-full text-transparent transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40 md:m-0 md:mt-0.5 md:size-[18px] md:border md:border-line md:hover:border-good md:hover:bg-good md:hover:text-white [&>svg]:rounded-full max-md:[&>svg]:border max-md:[&>svg]:border-line max-md:[&>svg]:p-[3px]"
          >
            <Check size={11} aria-hidden />
          </button>
        )}
        <p className={`text-[13px] font-medium leading-snug ${
          isDone ? 'text-faint line-through' : blocked ? 'text-muted' : 'text-text'
        }`}>
          {mission.title}
        </p>
      </div>

      {world && accent && (
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${accent.dot}`} aria-hidden />
            <span className="text-[11px] font-medium text-muted">{world.name}</span>
          </div>
          {world.description && (
            <span className="pl-3 text-[10px] text-faint">{world.description}</span>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {!isDone && mission.type && (
          <span
            title={MISSION_TYPE_TOOLTIP[mission.type]}
            className="text-[13px] leading-none"
            aria-label={MISSION_TYPE_TOOLTIP[mission.type]}
          >
            {MISSION_TYPE_ICON[mission.type]}
          </span>
        )}
        {!isDone && (
          <Badge tone={PRIORITY_TONE[mission.priority]}>
            {PRIORITY_LABEL[mission.priority]}
          </Badge>
        )}
        {mission.due_date && (
          <span
            title={overdue ? 'Prazo passou — a Malha observa este planeta, sem alarme.' : undefined}
            className={`flex items-center gap-1 text-[11px] ${
              overdue ? 'font-medium text-muted' : 'text-faint'
            }`}
          >
            <CalendarDays size={11} aria-hidden />
            {shortDate(mission.due_date)}
            {mission.due_time && <> · {mission.due_time.slice(0, 5)}</>}
            {overdue && <span className="text-faint">· vencida</span>}
          </span>
        )}
        {mission.reminder && mission.due_date && mission.due_time && !isDone && (
          <span title="Lembrete ligado neste navegador" className="flex items-center text-faint">
            <Bell size={11} aria-label="Lembrete ligado" />
          </span>
        )}
        {mission.estimated_minutes && (
          <span className="flex items-center gap-1 text-[11px] text-faint">
            <Clock size={11} aria-hidden />
            {mission.estimated_minutes}min
          </span>
        )}
        {mission.recurrence && (
          <span className="flex items-center gap-1 text-[11px] text-faint">
            <RefreshCw size={10} aria-hidden />
            {RECURRENCE_LABEL[mission.recurrence]}
            {mission.due_date && (
              <>· próxima {shortDate(nextDueDate(mission.due_date, mission.recurrence, mission.recurrence_days))}</>
            )}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between pt-1">
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${mission.title}`}
          className="grid size-11 place-items-center rounded-[6px] text-faint transition-all duration-150 hover:bg-raised hover:text-text focus:opacity-100 md:size-6 md:opacity-0 md:group-hover:opacity-100"
        >
          <Pencil size={12} aria-hidden />
        </button>

        {isDone ? (
          <button
            type="button"
            onClick={onReopen}
            disabled={pending}
            className="min-h-11 px-2 text-[12px] text-faint transition-colors duration-150 hover:text-azure disabled:opacity-40 md:min-h-0 md:px-0 md:text-[11px]"
          >
            Reabrir
          </button>
        ) : (
          <button
            type="button"
            onClick={onAdvance}
            disabled={pending || blocked}
            className="flex min-h-11 items-center gap-1 rounded-[6px] bg-raised px-3 py-1 text-[12px] font-medium text-muted transition-colors duration-150 hover:bg-interactive hover:text-text disabled:opacity-40 md:min-h-0 md:px-2 md:text-[11px]"
          >
            Avançar
            <ChevronRight size={11} aria-hidden />
          </button>
        )}
      </div>
    </article>
  )
}

// ─── Formulário expandido ─────────────────────────────────────────

type FormTab = 'basic' | 'subtasks' | 'extras'

function MissionForm({
  open, mission, worlds, allMissions, busy, userId, crewId,
  onSave, onDelete, onClose,
}: {
  open: boolean
  mission: Mission | null
  worlds: World[]
  allMissions: Mission[]
  busy: boolean
  userId: string
  crewId: string | null
  onSave: (draft: MissionDraft) => void
  onDelete?: () => void
  onClose: () => void
}) {
  // Sempre começa zerado — a key no pai garante remontagem
  const [draft, setDraft] = useState<MissionDraft>(() =>
    mission ? {
      title: mission.title,
      description: mission.description,
      world_id: mission.world_id,
      priority: mission.priority,
      type: (mission as Mission & { type?: import('../types/database').MissionType }).type ?? 'operacao' as import('../types/database').MissionType,
      due_date: mission.due_date,
      due_time: mission.due_time ?? null,
      reminder: mission.reminder ?? false,
      estimated_minutes: mission.estimated_minutes,
      recurrence: mission.recurrence,
      recurrence_days: mission.recurrence_days,
      depends_on: mission.depends_on,
    } : { ...BLANK, world_id: worlds[0]?.id ?? null }
  )
  const [touched, setTouched] = useState(false)
  const [tab, setTab] = useState<FormTab>('basic')

  // Subtarefas
  const [subtasks, setSubtasks] = useState<Subtask[]>([])
  const [newSubtask, setNewSubtask] = useState('')
  const [subtaskBusy, setSubtaskBusy] = useState(false)

  // Links
  const [links, setLinks] = useState<MissionLink[]>([])
  const [newLinkLabel, setNewLinkLabel] = useState('')
  const [newLinkUrl, setNewLinkUrl] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)

  // Tags
  const [allTags, setAllTags] = useState<TagType[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [newTagName, setNewTagName] = useState('')
  const [tagBusy, setTagBusy] = useState(false)

  const subtaskInputRef = useRef<HTMLInputElement>(null)

  // Carrega subtarefas, links e tags quando edita missão existente
  useEffect(() => {
    if (!mission || !open) return
    listSubtasks(mission.id).then(setSubtasks).catch(() => {})
    listLinks(mission.id).then(setLinks).catch(() => {})
    listMissionTags(mission.id).then(setSelectedTags).catch(() => {})
  }, [mission, open])

  useEffect(() => {
    if (!open || !userId) return
    listTags(userId).then(setAllTags).catch(() => {})
  }, [open, userId])

  const subtaskProgress = subtasks.length > 0
    ? Math.round((subtasks.filter((s) => s.done).length / subtasks.length) * 100)
    : 0

  const titleError = touched && !draft.title.trim() ? 'Descreva o que precisa ser feito.' : undefined

  function submit() {
    setTouched(true)
    if (!draft.title.trim()) {
      // O erro mora na aba Missão: sem trocar de aba, salvar pela aba
      // Extras parecia não fazer nada.
      setTab('basic')
      return
    }
    onSave({ ...draft, title: draft.title.trim() })
  }

  async function addSubtask() {
    if (!mission || !newSubtask.trim() || subtaskBusy) return
    setSubtaskBusy(true)
    try {
      const s = await createSubtask(userId, mission.id, newSubtask.trim(), subtasks.length)
      setSubtasks((prev) => [...prev, s])
      setNewSubtask('')
      subtaskInputRef.current?.focus()
    } catch { /* silencioso */ }
    finally { setSubtaskBusy(false) }
  }

  async function toggleSub(id: string, done: boolean) {
    const updated = await toggleSubtask(id, done)
    setSubtasks((prev) => prev.map((s) => s.id === id ? updated : s))
  }

  async function removeSub(id: string) {
    await deleteSubtask(id)
    setSubtasks((prev) => prev.filter((s) => s.id !== id))
  }

  async function addLink() {
    if (!mission || !newLinkUrl.trim() || linkBusy) return
    setLinkBusy(true)
    try {
      const l = await createLink(userId, mission.id, newLinkLabel.trim() || newLinkUrl, newLinkUrl.trim())
      setLinks((prev) => [...prev, l])
      setNewLinkLabel('')
      setNewLinkUrl('')
    } catch { /* silencioso */ }
    finally { setLinkBusy(false) }
  }

  async function removeLink(id: string) {
    await deleteLink(id)
    setLinks((prev) => prev.filter((l) => l.id !== id))
  }

  async function addTag() {
    if (!newTagName.trim() || tagBusy) return
    setTagBusy(true)
    try {
      const t = await createTag(userId, newTagName.trim(), 'azure')
      setAllTags((prev) => [...prev, t])
      setSelectedTags((prev) => [...prev, t.id])
      setNewTagName('')
      if (mission) await setMissionTags(mission.id, [...selectedTags, t.id])
    } catch { /* silencioso */ }
    finally { setTagBusy(false) }
  }

  async function toggleTag(tagId: string) {
    const next = selectedTags.includes(tagId)
      ? selectedTags.filter((id) => id !== tagId)
      : [...selectedTags, tagId]
    setSelectedTags(next)
    if (mission) await setMissionTags(mission.id, next)
  }

  // Mesma função que paga na conclusão — prévia e pagamento não divergem.
  const previewWorld = worlds.find((w) => w.id === draft.world_id) ?? null
  const reward = computeMissionReward({
    mission: {
      id: mission?.id ?? 'preview',
      priority: draft.priority,
      type: draft.type,
      due_date: draft.due_date,
      estimated_minutes: draft.estimated_minutes,
      recurrence: draft.recurrence,
      world_id: draft.world_id,
    },
    crewId,
    traitKey: previewWorld?.trait_key ?? null,
    planetAffected: Boolean(
      previewWorld?.affected_until &&
        new Date(previewWorld.affected_until).getTime() > Date.now(),
    ),
    allMissions,
  })

  const TABS: { key: FormTab; label: string }[] = [
    { key: 'basic',    label: 'Missão' },
    { key: 'subtasks', label: `Subtarefas${subtasks.length > 0 ? ` (${subtasks.length})` : ''}` },
    { key: 'extras',   label: 'Extras' },
  ]

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mission ? 'Editar missão' : 'Nova missão'}
      footer={
        <>
          {onDelete && (
            <Button variant="danger" onClick={onDelete} disabled={busy} className="mr-auto">
              <Trash2 size={14} aria-hidden />
              Excluir
            </Button>
          )}
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancelar</Button>
          <Button onClick={submit} loading={busy}>
            {mission ? 'Salvar' : 'Registrar'}
          </Button>
        </>
      }
    >
      {/* Abas */}
      <div className="mb-5 flex gap-0.5 rounded-[10px] bg-raised p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`flex-1 rounded-[8px] px-3 py-1.5 text-[12px] font-medium transition-colors duration-150 ${
              tab === t.key ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Aba: Missão */}
      {tab === 'basic' && (
        <div className="flex flex-col gap-4">
          <Field label="Missão" error={titleError}>
            {(id) => (
              <Input
                id={id}
                value={draft.title}
                placeholder="O que precisa ser feito?"
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                onBlur={() => setTouched(true)}
                onKeyDown={(e) => e.key === 'Enter' && submit()}
              />
            )}
          </Field>

          <Field label="Detalhes" hint="Opcional.">
            {(id) => (
              <Textarea
                id={id}
                rows={2}
                value={draft.description ?? ''}
                onChange={(e) => setDraft({ ...draft, description: e.target.value || null })}
              />
            )}
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Planeta">
              {(id) => (
                <Select
                  id={id}
                  value={draft.world_id ?? ''}
                  onChange={(e) => setDraft({ ...draft, world_id: e.target.value || null })}
                >
                  <option value="">Sem planeta</option>
                  {worlds.map((w) => (
                    <option key={w.id} value={w.id}>{w.icon} {w.name}{w.description ? ` (${w.description})` : ''}</option>
                  ))}
                </Select>
              )}
            </Field>

            <Field label="Prioridade">
              {(id) => (
                <Select
                  id={id}
                  value={draft.priority}
                  onChange={(e) => setDraft({ ...draft, priority: e.target.value as Priority })}
                >
                  <option value="low">Baixa</option>
                  <option value="mid">Média</option>
                  <option value="high">Alta</option>
                </Select>
              )}
            </Field>
          </div>

          <Field label="Tipo de missão" hint="Define qual recurso esta missão gera ao ser concluída.">
            {(id) => (
              <Select
                id={id}
                value={(draft as MissionDraft & { type: MissionType }).type ?? 'operacao'}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as MissionType })}
              >
                <option value="rotina">Rotina → gera Suprimentos</option>
                <option value="operacao">Operação → gera Dados</option>
                <option value="emergencia">Emergência → gera Pulsos</option>
              </Select>
            )}
          </Field>

          <div className="grid grid-cols-2 gap-3" style={{ display: 'none' }}>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Prazo" hint="Opcional.">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={draft.due_date ?? ''}
                  onChange={(e) => setDraft({
                    ...draft,
                    due_date: e.target.value || null,
                    reminder: e.target.value ? draft.reminder : false,
                  })}
                />
              )}
            </Field>

            <Field label="Hora" hint="Opcional — junto do prazo.">
              {(id) => (
                <Input
                  id={id}
                  type="time"
                  value={draft.due_time ?? ''}
                  onChange={(e) => setDraft({
                    ...draft,
                    due_time: e.target.value || null,
                    due_date: e.target.value && !draft.due_date ? localDateISO() : draft.due_date,
                    reminder: e.target.value ? draft.reminder : false,
                  })}
                />
              )}
            </Field>
          </div>

          <label className={`flex items-center gap-2 text-[13px] ${draft.due_date && draft.due_time ? 'text-text' : 'text-faint'}`}>
            <input
              type="checkbox"
              checked={draft.reminder}
              disabled={!draft.due_date || !draft.due_time}
              onChange={(e) => setDraft({ ...draft, reminder: e.target.checked })}
              className="size-4 accent-[#3f63e8] disabled:opacity-40"
            />
            Lembrar neste navegador na data e hora do prazo
            {(!draft.due_date || !draft.due_time) && (
              <span className="text-[11px]">(defina prazo e hora)</span>
            )}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Estimativa">
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  placeholder="minutos"
                  value={draft.estimated_minutes ?? ''}
                  onChange={(e) => setDraft({
                    ...draft,
                    estimated_minutes: e.target.value ? Number(e.target.value) : null,
                  })}
                />
              )}
            </Field>
          </div>

          {/* Recorrência */}
          <Field
            label="Recorrência"
            hint={draft.recurrence
              ? `A missão se recria ao ser concluída. ${draft.due_date ? `Próxima ocorrência após concluir: ${shortDate(nextDueDate(draft.due_date, draft.recurrence, draft.recurrence_days))}.` : ''}`
              : 'Opcional — a missão se recria ao ser concluída.'}
          >
            {(id) => (
              <Select
                id={id}
                value={draft.recurrence ?? ''}
                onChange={(e) => setDraft({
                  ...draft,
                  recurrence: (e.target.value as Recurrence) || null,
                  recurrence_days: e.target.value === 'custom' ? 1 : null,
                  // Recorrência sem data inicial fica órfã: assume hoje,
                  // visível no campo Prazo, em vez de inventar depois.
                  due_date: e.target.value && !draft.due_date ? localDateISO() : draft.due_date,
                })}
              >
                <option value="">Não repete</option>
                <option value="daily">Diária</option>
                <option value="weekly">Semanal</option>
                <option value="monthly">Mensal</option>
                <option value="custom">A cada X dias</option>
              </Select>
            )}
          </Field>

          {draft.recurrence === 'custom' && (
            <Field label="A cada quantos dias?">
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  min={1}
                  value={draft.recurrence_days ?? 1}
                  onChange={(e) => setDraft({ ...draft, recurrence_days: Number(e.target.value) || 1 })}
                />
              )}
            </Field>
          )}

          {/* Dependência */}
          <Field label="Depende de" hint="Opcional — esta missão fica bloqueada até a outra ser concluída.">
            {(id) => (
              <Select
                id={id}
                value={draft.depends_on ?? ''}
                onChange={(e) => setDraft({ ...draft, depends_on: e.target.value || null })}
              >
                <option value="">Nenhuma dependência</option>
                {allMissions
                  .filter((m) => m.id !== mission?.id && m.status !== 'done')
                  .map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
              </Select>
            )}
          </Field>

          {/* Preview de recompensa — mesmo cálculo do pagamento */}
          <div className="rounded-[10px] bg-raised px-4 py-3 text-[12px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-faint">Recompensa ao concluir:</span>
              <span className="font-medium text-azure">+{reward.xp} XP</span>
              <span className="flex items-center gap-1 font-medium text-ember">
                <Coins size={12} aria-hidden />
                +{reward.credits} créditos
              </span>
              <span className="font-medium text-muted">
                +{reward.resourceAmount}{' '}
                {reward.resourceKey === 'dados'
                  ? 'Dados'
                  : reward.resourceKey === 'pulsos'
                    ? 'Pulsos'
                    : 'Suprimentos'}
              </span>
            </div>
            <ul className="mt-2 flex flex-col gap-0.5 text-[11px] text-faint">
              {reward.lines.map((line) => (
                <li key={line.label} className="flex justify-between gap-3">
                  <span>{line.label}</span>
                  <span className="tabular-nums">{line.detail}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Aba: Subtarefas */}
      {tab === 'subtasks' && (
        <div className="flex flex-col gap-4">
          {!mission ? (
            <p className="rounded-[10px] bg-raised px-4 py-3 text-[13px] text-muted">
              Salve a missão primeiro para adicionar subtarefas.
            </p>
          ) : (
            <>
              {subtasks.length > 0 && (
                <div>
                  <div className="mb-2 flex items-center justify-between text-[12px]">
                    <span className="text-muted">{subtasks.filter((s) => s.done).length}/{subtasks.length} concluídas</span>
                    <span className="font-medium text-azure">{subtaskProgress}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-raised">
                    <div
                      className="h-full rounded-full bg-azure transition-[width] duration-300"
                      style={{ width: `${subtaskProgress}%` }}
                    />
                  </div>
                </div>
              )}

              <ul className="flex flex-col gap-1">
                {subtasks.map((s) => (
                  <li key={s.id} className="group flex items-center gap-2 rounded-[8px] px-2 py-1.5 hover:bg-raised">
                    <button
                      type="button"
                      onClick={() => toggleSub(s.id, !s.done)}
                      className={`grid size-4 shrink-0 place-items-center rounded-full border transition-all duration-150 ${
                        s.done
                          ? 'border-good bg-good text-white'
                          : 'border-line hover:border-azure'
                      }`}
                    >
                      {s.done && (
                        <svg viewBox="0 0 10 10" className="size-2" aria-hidden>
                          <path d="M2 5.2 4 7.2 8 3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                        </svg>
                      )}
                    </button>
                    <span className={`flex-1 text-[13px] ${s.done ? 'text-faint line-through' : 'text-text'}`}>
                      {s.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeSub(s.id)}
                      className="opacity-0 group-hover:opacity-100 text-faint hover:text-bad transition-all duration-150"
                    >
                      <X size={12} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex gap-2">
                <input
                  ref={subtaskInputRef}
                  type="text"
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addSubtask()}
                  placeholder="Nova subtarefa…"
                  className="flex-1 rounded-[8px] border border-line bg-surface px-3 py-2 text-[13px] text-text placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-azure/30"
                />
                <button
                  type="button"
                  onClick={addSubtask}
                  disabled={!newSubtask.trim() || subtaskBusy}
                  className="grid size-9 place-items-center rounded-[8px] bg-azure text-white transition-opacity disabled:opacity-40"
                >
                  <Plus size={15} aria-hidden />
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Aba: Extras (tags + links) */}
      {tab === 'extras' && (
        <div className="flex flex-col gap-5">
          {/* Tags */}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-faint">
              <Tag size={12} aria-hidden />
              Tags
            </p>

            <div className="mb-3 flex flex-wrap gap-1.5">
              {allTags.map((t) => {
                const sel = selectedTags.includes(t.id)
                const accent = ACCENT[t.color as keyof typeof ACCENT] ?? ACCENT.azure
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(t.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-all duration-150 ${
                      sel
                        ? `${accent.soft} ${accent.text} ring-1 ring-current`
                        : 'bg-raised text-muted hover:text-text'
                    }`}
                  >
                    {t.name}
                  </button>
                )
              })}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addTag()}
                placeholder="Nova tag…"
                className="flex-1 rounded-[8px] border border-line bg-surface px-3 py-2 text-[13px] text-text placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-azure/30"
              />
              <button
                type="button"
                onClick={addTag}
                disabled={!newTagName.trim() || tagBusy}
                className="grid size-9 place-items-center rounded-[8px] bg-azure text-white transition-opacity disabled:opacity-40"
              >
                <Plus size={15} aria-hidden />
              </button>
            </div>
          </div>

          {/* Links */}
          {!mission ? (
            <p className="rounded-[10px] bg-raised px-4 py-3 text-[13px] text-muted">
              Salve a missão primeiro para adicionar links.
            </p>
          ) : (
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-faint">
                <Link2 size={12} aria-hidden />
                Links e referências
              </p>

              <ul className="mb-3 flex flex-col gap-1.5">
                {links.map((l) => (
                  <li key={l.id} className="group flex items-center gap-2 rounded-[8px] border border-line px-3 py-2">
                    <ExternalLink size={12} className="shrink-0 text-faint" aria-hidden />
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 flex-1 truncate text-[13px] text-azure hover:underline"
                    >
                      {l.label}
                    </a>
                    <button
                      type="button"
                      onClick={() => removeLink(l.id)}
                      className="opacity-0 group-hover:opacity-100 text-faint hover:text-bad transition-all duration-150"
                    >
                      <X size={12} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={newLinkLabel}
                  onChange={(e) => setNewLinkLabel(e.target.value)}
                  placeholder="Título do link (opcional)"
                  className="rounded-[8px] border border-line bg-surface px-3 py-2 text-[13px] text-text placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-azure/30"
                />
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addLink()}
                    placeholder="https://…"
                    className="flex-1 rounded-[8px] border border-line bg-surface px-3 py-2 text-[13px] text-text placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-azure/30"
                  />
                  <button
                    type="button"
                    onClick={addLink}
                    disabled={!newLinkUrl.trim() || linkBusy}
                    className="grid size-9 place-items-center rounded-[8px] bg-azure text-white transition-opacity disabled:opacity-40"
                  >
                    <Plus size={15} aria-hidden />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

function SkeletonCards() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[88px] animate-pulse rounded-[12px] border border-line bg-surface" />
      ))}
    </>
  )
}
