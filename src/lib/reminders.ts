import type { Mission } from '../types/database'

/**
 * Lembretes locais (Notification API do navegador).
 *
 * Limite honesto: sem backend de push, o lembrete só dispara com o
 * app aberto numa aba do navegador. A permissão só é pedida quando o
 * capitão ativa os lembretes em Configurações — nunca de surpresa.
 */

const PREF_KEY = 'ai:reminders-enabled'
const FIRED_KEY = 'ai:reminders-fired'

export function remindersSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function remindersEnabled(): boolean {
  try {
    return localStorage.getItem(PREF_KEY) === '1'
  } catch {
    return false
  }
}

export function setRemindersEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PREF_KEY, enabled ? '1' : '0')
  } catch {
    /* armazenamento indisponível: a preferência só não persiste */
  }
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  return remindersSupported() ? Notification.permission : 'unsupported'
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (!remindersSupported()) return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  return (await Notification.requestPermission()) === 'granted'
}

function firedKeys(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(FIRED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function markFired(key: string): void {
  try {
    const keys = firedKeys()
    keys.add(key)
    // Mantém só as últimas 200 chaves para não crescer sem fim.
    localStorage.setItem(FIRED_KEY, JSON.stringify([...keys].slice(-200)))
  } catch {
    /* sem persistência, o pior caso é repetir um lembrete ao recarregar */
  }
}

/**
 * Agenda os lembretes das missões abertas com data+hora e lembrete
 * ligado. Retorna a função de limpeza (cancela os timers).
 */
export function scheduleReminders(missions: Mission[]): () => void {
  if (!remindersSupported() || !remindersEnabled()) return () => {}
  if (Notification.permission !== 'granted') return () => {}

  const timers: number[] = []
  const fired = firedKeys()
  const now = Date.now()

  for (const m of missions) {
    if (m.status === 'done' || !m.reminder || !m.due_date || !m.due_time) continue
    const when = new Date(`${m.due_date}T${m.due_time.slice(0, 5)}:00`).getTime()
    if (Number.isNaN(when)) continue
    const key = `${m.id}@${m.due_date}T${m.due_time.slice(0, 5)}`
    if (fired.has(key)) continue

    const delay = when - now
    // Já passou há mais de 1h: não incomoda com lembrete velho.
    if (delay < -60 * 60 * 1000) continue
    // setTimeout estoura acima de ~24,8 dias; o próximo carregamento
    // do app reagenda o que estiver longe demais.
    if (delay > 24 * 60 * 60 * 1000) continue

    timers.push(
      window.setTimeout(() => {
        markFired(key)
        try {
          new Notification('Missão no registro de bordo', {
            body: m.title,
            tag: key,
          })
        } catch {
          /* alguns navegadores exigem service worker; sem ele, silêncio */
        }
      }, Math.max(0, delay)),
    )
  }

  return () => timers.forEach((t) => window.clearTimeout(t))
}
