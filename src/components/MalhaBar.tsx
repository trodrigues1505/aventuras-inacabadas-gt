import type { MalhaPresence } from '../lib/malha'

/**
 * Presença da Malha: barra cinza dessaturada, sem vermelho/alarme
 * (GDD). Quanto maior a presença, mais cinza e "glitch" — circuitos
 * geométricos nas bordas via gradiente repetido.
 */
export function MalhaBar({ presence, compact = false }: { presence: MalhaPresence; compact?: boolean }) {
  const { value, label } = presence
  return (
    <div title={`Presença da Malha: ${value}% · ${label}. ${presence.note}`}>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-medium uppercase tracking-wide text-faint">Presença da Malha</span>
        <span className="tabular-nums text-muted">
          {value}% · {label}
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-raised"
        role="meter"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Presença da Malha ${value} por cento, ${label}`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{
            width: `${value}%`,
            background:
              value >= 50
                ? 'repeating-linear-gradient(90deg, #8a8f9c 0 6px, #6e7484 6px 8px, #a7acb9 8px 10px)'
                : 'linear-gradient(90deg, #b9becb, #8a8f9c)',
          }}
        />
      </div>
      {!compact && <p className="mt-1.5 text-[11px] leading-relaxed text-faint">{presence.note}</p>}
    </div>
  )
}
