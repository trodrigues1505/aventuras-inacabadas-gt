import { useRef, useState } from 'react'
import { Bell, Download, LogOut, RotateCcw, Trash2, Upload } from 'lucide-react'
import { Button } from '../components/Button'
import { Card, CardNote, CardTitle } from '../components/Card'
import { Modal } from '../components/Modal'
import { ONBOARDING_REOPEN_EVENT } from '../components/Onboarding'
import { Avatar } from '../layouts/AppShell'
import { useAuth } from '../hooks/AuthProvider'
import { useGame } from '../hooks/GameProvider'
import { useToast } from '../hooks/ToastProvider'
import {
  notificationPermission,
  remindersEnabled,
  remindersSupported,
  requestNotificationPermission,
  setRemindersEnabled,
} from '../lib/reminders'
import { validateBackup, type BackupCounts } from '../lib/backup'
import { downloadBackup, exportBackup, importBackup } from '../services/backupService'
import { deleteMyAccount } from '../services/accountService'

const DELETE_PHRASE = 'APAGAR MINHA CONTA'

export default function Settings() {
  const { profile, session, signOut } = useAuth()
  const { reload } = useGame()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [remindersOn, setRemindersOn] = useState(remindersEnabled())
  const [permission, setPermission] = useState(notificationPermission())

  // Backup/importação
  const fileRef = useRef<HTMLInputElement>(null)
  const [pendingImport, setPendingImport] = useState<{
    raw: unknown
    counts: BackupCounts
    exportedAt: string
  } | null>(null)
  const [restoreState, setRestoreState] = useState(false)
  const [importing, setImporting] = useState(false)

  // Excluir conta
  const [deleting, setDeleting] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [deleteBusy, setDeleteBusy] = useState(false)

  const userId = session?.user.id ?? null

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

  async function handleExport() {
    if (!userId || busy) return
    setBusy(true)
    try {
      const backup = await exportBackup(userId)
      downloadBackup(backup)
      toast(
        'success',
        `Backup exportado: ${backup.data.missions.length} missões, ${backup.data.player_worlds.length} planetas. Guarde o arquivo num lugar seguro.`,
      )
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível exportar o backup.')
    } finally {
      setBusy(false)
    }
  }

  async function handleFile(file: File) {
    try {
      const raw: unknown = JSON.parse(await file.text())
      // Valida inteiro antes de mostrar a prévia: arquivo inválido
      // não chega nem perto de escrever no registro.
      const { backup, counts } = validateBackup(raw)
      setRestoreState(false)
      setPendingImport({ raw, counts, exportedAt: backup.exported_at })
    } catch (e) {
      toast(
        'error',
        e instanceof SyntaxError
          ? 'O arquivo não é um JSON válido. Nada foi importado.'
          : e instanceof Error
            ? e.message
            : 'Não foi possível ler o arquivo. Nada foi importado.',
      )
    }
  }

  async function confirmImport() {
    if (!userId || !pendingImport || importing) return
    setImporting(true)
    try {
      const report = await importBackup(userId, pendingImport.raw, { restoreState })
      setPendingImport(null)
      reload()
      toast(
        'success',
        `Importação concluída: ${report.missionsInserted} missões novas` +
          (report.missionsSkipped ? `, ${report.missionsSkipped} já existiam` : '') +
          (report.stateRestored ? '; nível e recursos restaurados' : '') +
          '.',
      )
      for (const warning of report.warnings.slice(0, 3)) toast('info', warning)
      if (report.stateRestored) {
        toast('info', 'Recarregue a página para ver nível e recursos restaurados.')
      }
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível importar.')
    } finally {
      setImporting(false)
    }
  }

  async function confirmDelete() {
    if (!userId || deleteText !== DELETE_PHRASE || deleteBusy) return
    setDeleteBusy(true)
    try {
      const result = await deleteMyAccount(userId)
      setDeleting(false)
      toast(
        'info',
        result.authUserDeleted
          ? 'Conta e dados apagados. Boa travessia, capitão.'
          : 'Dados do jogo apagados e sessão encerrada. O login do Google continua existindo, sem nenhum dado da Andarilha.',
      )
      // A sessão já foi encerrada no serviço; o app volta para /entrar.
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível apagar a conta.')
    } finally {
      setDeleteBusy(false)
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
        <CardTitle>Guia da ponte</CardTitle>
        <CardNote>
          Vera e Rook apresentam a Andarilha em cinco passos curtos.
          Dá para rever quando quiser — eles não se importam.
        </CardNote>
        <div className="mt-5">
          <Button
            variant="secondary"
            onClick={() => window.dispatchEvent(new Event(ONBOARDING_REOPEN_EVENT))}
          >
            <RotateCcw size={16} aria-hidden />
            Rever o guia
          </Button>
        </div>
      </Card>

      <Card className="mb-5">
        <CardTitle>Lembretes de missão</CardTitle>
        <CardNote>
          Missões com prazo, hora e lembrete ligado avisam neste navegador
          na hora marcada. Sem servidor de notificações: o aviso só chega
          com o app aberto numa aba.
        </CardNote>
        <div className="mt-5 flex flex-wrap items-center gap-3">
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

      <Card className="mb-5">
        <CardTitle>Backup do registro de bordo</CardTitle>
        <CardNote>
          Exporta um arquivo JSON com missões, planetas, tripulação,
          recursos e configurações. Importar é uma mescla segura: nada
          do que já existe é apagado, missões repetidas são ignoradas e
          nível/recursos só voltam se você marcar na confirmação.
        </CardNote>
        <div className="mt-5 flex flex-wrap gap-3">
          <Button variant="secondary" loading={busy} onClick={handleExport}>
            <Download size={16} aria-hidden />
            Exportar backup
          </Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} aria-hidden />
            Importar backup…
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Arquivo de backup para importar"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void handleFile(file)
            }}
          />
        </div>
      </Card>

      <Card className="mb-5">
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

      <Card>
        <CardTitle>Apagar conta e dados</CardTitle>
        <CardNote>
          Apaga missões, planetas, tripulação, recursos e o perfil — sem
          volta. Antes, exporte um backup se quiser guardar o registro.
          A confirmação pede para digitar uma frase, para nenhum clique
          distraído apagar a aventura.
        </CardNote>
        <div className="mt-5">
          <Button variant="danger" onClick={() => { setDeleteText(''); setDeleting(true) }}>
            <Trash2 size={16} aria-hidden />
            Apagar minha conta…
          </Button>
        </div>
      </Card>

      {/* Prévia da importação */}
      <Modal
        open={pendingImport !== null}
        onClose={() => setPendingImport(null)}
        title="Importar backup"
        subtitle={
          pendingImport?.exportedAt
            ? `Exportado em ${new Date(pendingImport.exportedAt).toLocaleString('pt-BR')}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingImport(null)} disabled={importing}>
              Agora não
            </Button>
            <Button loading={importing} onClick={confirmImport}>
              Mesclar ao meu registro
            </Button>
          </>
        }
      >
        {pendingImport && (
          <div className="text-[14px] leading-relaxed text-muted">
            <p>O arquivo contém:</p>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13.5px]">
              <li>Missões: <strong className="text-text">{pendingImport.counts.missions}</strong></li>
              <li>Planetas: <strong className="text-text">{pendingImport.counts.player_worlds}</strong></li>
              <li>Subtarefas: <strong className="text-text">{pendingImport.counts.subtasks}</strong></li>
              <li>Etiquetas: <strong className="text-text">{pendingImport.counts.tags}</strong></li>
              <li>Tripulação: <strong className="text-text">{pendingImport.counts.crew} fichas</strong></li>
              <li>Itens da loja: <strong className="text-text">{pendingImport.counts.player_inventory}</strong></li>
            </ul>
            <p className="mt-3">
              A importação <strong className="text-text">mescla</strong>: missões
              que já existem são ignoradas e nada é apagado. Desafios
              narrativos do arquivo não são reimportados.
            </p>
            <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-3 rounded-[10px] border border-line bg-raised/60 px-3.5 py-3">
              <input
                type="checkbox"
                checked={restoreState}
                onChange={(e) => setRestoreState(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-azure"
              />
              <span className="text-[13.5px]">
                Também restaurar nível, XP e recursos do backup{' '}
                <span className="text-faint">(substitui os valores atuais)</span>
              </span>
            </label>
          </div>
        )}
      </Modal>

      {/* Confirmação forte de exclusão */}
      <Modal
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Apagar conta e dados?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(false)} disabled={deleteBusy}>
              Manter minha conta
            </Button>
            <Button
              variant="danger"
              loading={deleteBusy}
              disabled={deleteText !== DELETE_PHRASE}
              onClick={confirmDelete}
            >
              Apagar tudo
            </Button>
          </>
        }
      >
        <div className="text-[14px] leading-relaxed text-muted">
          <p>
            Isto apaga <strong className="text-text">todas as missões, planetas,
            tripulação, recursos e o perfil</strong>, sem volta. Se ainda não
            exportou um backup, feche esta janela e exporte primeiro.
          </p>
          <label className="mt-4 block text-[13px] font-medium text-muted" htmlFor="delete-phrase">
            Para confirmar, digite <strong className="text-text">{DELETE_PHRASE}</strong>
          </label>
          <input
            id="delete-phrase"
            type="text"
            value={deleteText}
            onChange={(e) => setDeleteText(e.target.value)}
            autoComplete="off"
            className="mt-1.5 h-11 w-full rounded-[10px] border border-line bg-surface px-3.5 text-[14px] text-text placeholder:text-faint focus:border-bad focus:outline-none focus:ring-[3px] focus:ring-bad/15"
            placeholder={DELETE_PHRASE}
          />
        </div>
      </Modal>
    </main>
  )
}
