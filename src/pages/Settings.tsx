import { useState } from 'react'
import { Bell, LogOut } from 'lucide-react'
import { Button } from '../components/Button'
import { Card, CardNote, CardTitle } from '../components/Card'
import { Avatar } from '../layouts/AppShell'
import { useAuth } from '../hooks/AuthProvider'
import {
  notificationPermission,
  remindersEnabled,
  remindersSupported,
  requestNotificationPermission,
  setRemindersEnabled,
} from '../lib/reminders'

export default function Settings() {
  const { profile, session, signOut } = useAuth()
  const [busy, setBusy] = useState(false)
  const [remindersOn, setRemindersOn] = useState(remindersEnabled())
  const [permission, setPermission] = useState(notificationPermission())

  async function toggleReminders() {
    if (remindersOn) {
      setRemindersEnabled(false)
      setRemindersOn(false)
      return
    }
    // A permissão do navegador só é pedida aqui, no clique — nunca
    // de surpresa ao abrir o app.
    const granted = await requestNotificationPermission()
    setPermission(notificationPermission())
    if (granted) {
      setRemindersEnabled(true)
      setRemindersOn(true)
    }
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-8 md:px-10 md:py-12">
      <h1 className="display text-[26px] md:text-[30px] mb-8">Configurações</h1>

      <Card className="mb-5">
        <CardTitle>Conta Google</CardTitle>
        <CardNote>A autenticação é feita pelo Google. Nenhuma senha é guardada aqui.</CardNote>
        <div className="mt-5 flex items-center gap-4">
          <Avatar url={profile?.avatar_url} name={profile?.display_name} size={44} />
          <div className="min-w-0">
            <p className="font-medium truncate">{profile?.display_name}</p>
            <p className="text-[13px] text-muted truncate">{session?.user.email}</p>
          </div>
        </div>
      </Card>

      <Card className="mb-5">
        <CardTitle>Lembretes de missão</CardTitle>
        <CardNote>
          Missões com prazo, hora e lembrete ligado avisam neste navegador
          na hora marcada. Sem servidor de notificações: o aviso só chega
          com o app aberto numa aba.
        </CardNote>
        <div className="mt-5 flex items-center gap-3">
          <Button
            variant="secondary"
            onClick={toggleReminders}
            disabled={!remindersSupported() || permission === 'denied'}
          >
            <Bell size={16} aria-hidden />
            {remindersOn ? 'Desativar lembretes' : 'Ativar lembretes'}
          </Button>
          <p className="text-[13px] text-muted">
            {!remindersSupported()
              ? 'Este navegador não suporta notificações.'
              : permission === 'denied'
                ? 'Notificações bloqueadas nas permissões do navegador.'
                : remindersOn
                  ? 'Lembretes ativos neste navegador.'
                  : 'Lembretes desligados.'}
          </p>
        </div>
      </Card>

      <Card>
        <CardTitle>Sessão</CardTitle>
        <CardNote>
          Sair encerra a sessão neste dispositivo. O registro de bordo continua
          salvo.
        </CardNote>
        <div className="mt-5">
          <Button
            variant="secondary"
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await signOut()
              } finally {
                setBusy(false)
              }
            }}
          >
            <LogOut size={16} aria-hidden />
            Sair
          </Button>
        </div>
      </Card>
    </main>
  )
}
