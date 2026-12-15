import { useEffect, useRef, useState } from 'react'
import { Plus, Zap } from 'lucide-react'
import { useAuth } from '../hooks/AuthProvider'
import { useGame } from '../hooks/GameProvider'
import { useToast } from '../hooks/ToastProvider'
import { createMission } from '../services/missionService'

/**
 * Captura rápida: uma linha + Enter registra a missão com padrões
 * sensatos (prioridade média, operação, planeta atual/primeiro).
 * Detalhar é depois, editando o card — a recompensa usa o mesmo
 * cálculo da prévia/pagamento da leva 1.
 *
 * Atalhos: "n" (fora de campos de texto) ou Ctrl/Cmd+K focam o campo.
 */
export function QuickCapture({ worldId }: { worldId?: string | null }) {
  const { session } = useAuth()
  const { worlds, putMission } = useGame()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        inputRef.current?.focus()
        return
      }
      if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  async function submit() {
    const clean = title.trim()
    if (!clean || !session || busy) return
    setBusy(true)
    try {
      const saved = await createMission(session.user.id, {
        title: clean,
        description: null,
        world_id: worldId ?? worlds[0]?.id ?? null,
        priority: 'mid',
        type: 'operacao',
        due_date: null,
        due_time: null,
        reminder: false,
        estimated_minutes: null,
        recurrence: null,
        recurrence_days: null,
        depends_on: null,
      })
      putMission(saved)
      setTitle('')
      toast('success', 'Missão registrada no registro de bordo.')
      inputRef.current?.focus()
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível registrar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-2 rounded-[14px] border border-line bg-surface px-3 py-2">
      <Zap size={15} className="shrink-0 text-ember" aria-hidden />
      <input
        ref={inputRef}
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder="Captura rápida: o que precisa ser feito? Enter registra."
        aria-label="Captura rápida de missão"
        className="min-h-11 min-w-0 flex-1 bg-transparent text-[13.5px] text-text placeholder:text-faint focus:outline-none md:min-h-0"
      />
      <kbd className="hidden shrink-0 rounded-[6px] border border-line bg-raised px-1.5 py-0.5 text-[10px] text-faint sm:block">
        n
      </kbd>
      <button
        type="button"
        onClick={submit}
        disabled={!title.trim() || busy}
        className="flex min-h-11 shrink-0 items-center gap-1 rounded-[8px] bg-azure px-3 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40 md:min-h-0"
      >
        <Plus size={13} aria-hidden />
        Registrar
      </button>
    </div>
  )
}
