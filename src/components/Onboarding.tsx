import { useCallback, useEffect, useState } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'
import { useAuth } from '../hooks/AuthProvider'
import { useGame } from '../hooks/GameProvider'
import { supabase } from '../lib/supabase'

/**
 * Primeira experiência guiada (leva 3) com Vera (comunicações) e
 * Rook (sistemas) — personagens de tutorial da lore, que guiam os
 * primeiros passos e saem de cena. As falas não existiam no GDD;
 * estas são proposta no tom acolhedor, listadas no PR como
 * vetáveis pelo thiago.
 *
 * Pulável a qualquer momento e revisível em Configurações.
 * Concluir/pular marca profiles.onboarding_completed.
 */

export const ONBOARDING_REOPEN_EVENT = 'ai:onboarding:reopen'

type Step = { speaker: 'Vera' | 'Rook'; role: string; emoji: string; text: string }

const STEPS: Step[] = [
  {
    speaker: 'Vera',
    role: 'oficial de comunicações',
    emoji: '📻',
    text: 'Capitão, que bom ver você na ponte. Eu sou a Vera, das comunicações. A Andarilha mapeia a sua vida como quem explora uma galáxia: cada área vira um planeta, cada tarefa vira uma missão.',
  },
  {
    speaker: 'Rook',
    role: 'engenheiro de sistemas',
    emoji: '🔧',
    text: 'Rook, sistemas. O jeito mais rápido de registrar uma missão é a captura rápida: uma linha, Enter, pronto. Detalhar é depois — ou nunca, se a linha já disser tudo.',
  },
  {
    speaker: 'Vera',
    role: 'oficial de comunicações',
    emoji: '📻',
    text: 'Concluir também é um clique só, no círculo do card. Cada missão concluída é uma varredura de superfície: rende XP, créditos e recursos para a nave.',
  },
  {
    speaker: 'Rook',
    role: 'engenheiro de sistemas',
    emoji: '🔧',
    text: 'Sobre a Malha: ela observa planetas parados e acinzenta as bordas, sem alarme e sem punição. Missão vencida não tira nada seu — só mostra onde voltar primeiro.',
  },
  {
    speaker: 'Vera',
    role: 'oficial de comunicações',
    emoji: '📻',
    text: 'E se precisar pausar, pause. A Andarilha espera, a tripulação espera, e voltar também rende conquista. Boa travessia, capitão — a gente sai de cena por aqui.',
  },
]

export function Onboarding() {
  const { profile, session, applyProfile } = useAuth()
  const { missions, loading } = useGame()
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(0)

  useEffect(() => {
    // Automático só na primeira experiência (sem missões ainda).
    // Quem já navega não é interrompido; o guia fica em Configurações.
    if (profile && !profile.onboarding_completed && !loading && missions.length === 0) {
      setStep(0)
      setOpen(true)
    }
  }, [profile?.id, profile?.onboarding_completed, loading, missions.length]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const reopen = () => {
      setStep(0)
      setOpen(true)
    }
    window.addEventListener(ONBOARDING_REOPEN_EVENT, reopen)
    return () => window.removeEventListener(ONBOARDING_REOPEN_EVENT, reopen)
  }, [])

  const finish = useCallback(async () => {
    setOpen(false)
    if (!profile || !session) return
    if (!profile.onboarding_completed) {
      const next = { ...profile, onboarding_completed: true }
      applyProfile(next)
      // Se a escrita falhar, o guia reaparece no próximo login —
      // chato, mas nunca trava o capitão fora da ponte.
      await (supabase.from('profiles') as any)
        .update({ onboarding_completed: true })
        .eq('user_id', session.user.id)
    }
  }, [profile, session, applyProfile])

  if (!open) return null
  const current = STEPS[step]
  const last = step === STEPS.length - 1

  return (
    <Modal
      open={open}
      onClose={finish}
      title="Bem-vindo à Andarilha"
      subtitle={`Passo ${step + 1} de ${STEPS.length}`}
      footer={
        <>
          <Button variant="ghost" onClick={finish}>
            Pular o guia
          </Button>
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep(step - 1)}>
              Voltar
            </Button>
          )}
          <Button onClick={() => (last ? finish() : setStep(step + 1))}>
            {last ? 'Assumir a ponte' : 'Continuar'}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-4">
        <span
          className="grid size-12 shrink-0 place-items-center rounded-full bg-raised text-[22px]"
          aria-hidden
        >
          {current.emoji}
        </span>
        <div className="min-w-0">
          <p className="text-[14px] font-semibold text-text">
            {current.speaker}{' '}
            <span className="font-normal text-faint">· {current.role}</span>
          </p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-muted">{current.text}</p>
        </div>
      </div>
      <div className="flex justify-center gap-1.5" aria-hidden>
        {STEPS.map((_, i) => (
          <span
            key={i}
            className={`size-1.5 rounded-full ${i <= step ? 'bg-azure' : 'bg-line'}`}
          />
        ))}
      </div>
    </Modal>
  )
}
