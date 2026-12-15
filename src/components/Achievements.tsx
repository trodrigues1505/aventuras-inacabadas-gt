import { useMemo, useState } from 'react'
import { Trophy } from 'lucide-react'
import { useAuth } from '../hooks/AuthProvider'
import { useGame } from '../hooks/GameProvider'
import { computeAchievements } from '../lib/achievements'
import { malhaByWorld } from '../lib/malha'

/**
 * Conquistas na Ponte (leva 3): marcos derivados dos dados, sem
 * gravar nada. Mostra as desbloqueadas e as próximas no caminho —
 * progresso visível, nenhuma punição por pausa.
 */
export function AchievementsSection() {
  const { playerState } = useAuth()
  const { worlds, missions } = useGame()
  const [showAll, setShowAll] = useState(false)

  const achievements = useMemo(
    () =>
      computeAchievements({
        missions,
        worldsCount: worlds.length,
        level: playerState?.level ?? 1,
        malha: malhaByWorld(missions),
      }),
    [missions, worlds.length, playerState?.level],
  )

  const unlocked = achievements.filter((a) => a.unlocked)
  const next = achievements
    .filter((a) => !a.unlocked)
    .sort((a, b) => b.current / b.target - a.current / a.target)
  const visible = showAll ? achievements : [...unlocked, ...next.slice(0, 3)]

  return (
    <section className="rise mb-6 overflow-hidden rounded-[16px] border border-line bg-surface">
      <header className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="flex items-center gap-2 text-[14px] font-semibold text-text">
          <Trophy size={15} className="text-ember" aria-hidden />
          Conquistas
          <span className="rounded-full bg-ember/10 px-2 py-0.5 text-[11px] font-medium text-ember">
            {unlocked.length} de {achievements.length}
          </span>
        </h2>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="min-h-11 px-2 text-[13px] text-azure transition-colors duration-150 hover:text-azure-deep md:min-h-0"
        >
          {showAll ? 'Mostrar menos' : 'Ver todas'}
        </button>
      </header>
      <ul className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((a) => (
          <li
            key={a.key}
            className={`rounded-[12px] border p-4 ${
              a.unlocked ? 'border-ember/40 bg-ember/[0.06]' : 'border-line bg-raised/50'
            }`}
          >
            <p className="flex items-center gap-2 text-[13.5px] font-semibold text-text">
              <span className={a.unlocked ? '' : 'opacity-40 grayscale'} aria-hidden>
                {a.emoji}
              </span>
              {a.title}
              {a.unlocked && <span className="ml-auto text-[11px] font-medium text-ember">✓</span>}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">{a.description}</p>
            {!a.unlocked && (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-line/60">
                  <div
                    className="h-full rounded-full bg-azure transition-[width] duration-500"
                    style={{ width: `${Math.round((a.current / a.target) * 100)}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] tabular-nums text-faint">
                  {a.current} de {a.target}
                </p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
