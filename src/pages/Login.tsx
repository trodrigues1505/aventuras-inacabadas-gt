import { useState } from 'react'
import { Button } from '../components/Button'
import { GoogleMark } from '../components/GoogleMark'
import { Notice } from '../components/Notice'
import { BRAND } from '../data/brand'
import { CHARACTERS } from '../data/characters'
import { signInWithGoogle } from '../services/authService'
import { useAuth } from '../hooks/AuthProvider'

export default function Login() {
  const { error } = useAuth()
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [showPreview, setShowPreview] = useState(false)

  async function entrar() {
    setBusy(true)
    setLocalError(null)
    try {
      await signInWithGoogle()
      // O navegador sai da pagina para o Google; nao ha o que fazer depois.
    } catch (e) {
      setBusy(false)
      setLocalError(e instanceof Error ? e.message : 'Falha ao abrir o login do Google.')
    }
  }

  const problema = localError ?? error

  return (
    <main className="relative min-h-dvh">
      <div className="aura" aria-hidden />
      <div className="relative mx-auto w-full max-w-5xl px-6 py-12 md:py-20 grid gap-12 md:grid-cols-[1.1fr_0.9fr] md:items-center">
        <div className="rise">
          <p className="text-[13px] text-azure mb-4">{BRAND.tagline}</p>
          <h1 className="display text-[40px] md:text-[56px] text-text mb-5">
            {BRAND.appNameLines[0]}
            <br />
            {BRAND.appNameLines[1]}
          </h1>
          <p className="text-muted max-w-[48ch] mb-8">
            Cada área da sua vida vira um mundo no registro de bordo. Cada tarefa
            concluída é uma varredura de superfície — e dano em {BRAND.faction.name},
            o enxame que apaga tudo o que ficou inacabado. Entre com a conta Google:
            o progresso da {BRAND.ship} fica salvo.
          </p>

          <Button size="lg" onClick={entrar} loading={busy}>
            {!busy && <GoogleMark />}
            Entrar com Google
          </Button>

          <p className="text-[12px] text-faint mt-4 max-w-[42ch]">
            Não criamos senha nem guardamos a sua. A autenticação é feita pelo
            Google.
          </p>

          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            aria-expanded={showPreview}
            className="mt-5 inline-flex min-h-11 items-center rounded-[10px] border border-line bg-surface px-4 text-[13.5px] font-medium text-text transition-colors duration-150 hover:bg-raised"
          >
            {showPreview ? 'Esconder a prévia' : 'Ver uma prévia sem entrar'}
          </button>

          {problema && (
            <div className="mt-8 max-w-[52ch]">
              <Notice title="Não foi possível entrar">{problema}</Notice>
            </div>
          )}
        </div>

        <aside className="rise" style={{ animationDelay: '90ms' }}>
          <p className="text-[13px] text-muted mb-4">Tripulação da {BRAND.ship}</p>
          <ul className="rounded-[16px] border border-line/70 bg-surface/70 divide-y divide-line/60">
            {CHARACTERS.map((c) => (
              <li key={c.id} className="flex items-center gap-4 px-5 py-3.5">
                <span
                  className="size-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: c.accent }}
                  aria-hidden
                />
                <span className="font-medium text-text w-20 shrink-0">{c.name}</span>
                <span className="text-[13px] text-muted truncate">
                  {c.post} · {c.species}
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {showPreview && <DemoPreview />}
    </main>
  )
}


/**
 * Prévia sem login (leva 3): dados fictícios, somente leitura,
 * nada é salvo nem enviado — não toca o Supabase. A demo
 * interativa completa (jogar sem conta) fica como próxima etapa:
 * ela exige um modo local inteiro espelhando missões/recursos.
 */
function DemoPreview() {
  const missions = [
    { title: 'Responder e-mails do trabalho', planet: 'Zerion', priority: 'Alta', done: false },
    { title: 'Regar as plantas', planet: 'Varda', priority: 'Baixa', done: true },
    { title: 'Estudar 30 minutos', planet: 'Thalassa', priority: 'Média', done: false },
  ]
  return (
    <section
      aria-label="Prévia do jogo com dados fictícios"
      className="rise relative mx-auto w-full max-w-5xl px-6 pb-16"
    >
      <div className="rounded-[18px] border border-line bg-surface p-5 md:p-7">
        <p className="text-[12px] font-medium uppercase tracking-wide text-faint">
          Prévia · dados fictícios, nada é salvo
        </p>
        <h2 className="display mt-1 text-[22px] text-text">A ponte da {BRAND.ship}</h2>
        <p className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-muted">
          Cada área da vida é um planeta. Tarefas viram missões: concluir rende
          XP, créditos e recursos, afasta a Presença da Malha do planeta e
          mantém a galáxia viva. Sem punição por pausa — voltar também rende
          conquista.
        </p>
        <ul className="mt-5 grid gap-3 md:grid-cols-3">
          {missions.map((m) => (
            <li key={m.title} className="rounded-[12px] border border-line bg-raised/60 p-4">
              <p className={`text-[14px] font-medium ${m.done ? 'text-faint line-through' : 'text-text'}`}>
                {m.done ? '✓ ' : '○ '}{m.title}
              </p>
              <p className="mt-1 text-[12px] text-muted">
                {m.planet} · prioridade {m.priority}
              </p>
              <p className="mt-2 text-[12px] text-faint">
                {m.done ? '+15 XP · +15 créditos · +8 Dados' : 'Concluir em 1 clique, na captura rápida ou no card.'}
              </p>
            </li>
          ))}
        </ul>
        <div className="mt-5 grid gap-3 text-[13px] text-muted md:grid-cols-3">
          <p><strong className="text-text">Planetas</strong> — Varda, Thalassa, Zerion, Kestrel e Nyx agrupam suas missões por contexto, cada um com um traço que muda a recompensa.</p>
          <p><strong className="text-text">A Malha</strong> — enxame que padroniza o que ficou inacabado. Planeta parado acinzenta; uma missão pequena já afasta o enxame.</p>
          <p><strong className="text-text">Tripulação e loja</strong> — seis tripulantes com fichas próprias, desafios com dados, conquistas e uma loja para gastar o que você ganha.</p>
        </div>
      </div>
    </section>
  )
}
