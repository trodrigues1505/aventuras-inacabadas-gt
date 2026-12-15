import type { Recurrence } from '../types/database'
import { localDateISO } from './date'

/** Próxima data de uma missão recorrente, a partir do prazo atual. */
export function nextDueDate(
  current: string | null,
  recurrence: Recurrence,
  days: number | null,
): string {
  const base = current ? new Date(`${current}T12:00`) : new Date()
  switch (recurrence) {
    case 'daily': base.setDate(base.getDate() + 1); break
    case 'weekly': base.setDate(base.getDate() + 7); break
    case 'monthly': base.setMonth(base.getMonth() + 1); break
    case 'custom': base.setDate(base.getDate() + (days ?? 1)); break
  }
  return localDateISO(base)
}

/** "12 de jan" — formato curto usado nos cards. */
export function shortDate(isoDate: string): string {
  return new Date(`${isoDate}T12:00`).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  })
}
