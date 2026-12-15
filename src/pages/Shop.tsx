import { useEffect, useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { Button } from '../components/Button'
import { Modal } from '../components/Modal'
import { useAuth } from '../hooks/AuthProvider'
import { useToast } from '../hooks/ToastProvider'
import {
  SHOP_CURRENCY_LABEL,
  SHOP_ITEMS,
  type ShopItem,
} from '../data/shop'
import {
  listInventory,
  purchaseItem,
  repairCost,
  type InventoryEntry,
} from '../services/shopService'

/**
 * Loja da Andarilha (leva 3): uso real para créditos e recursos.
 * Compra sempre com confirmação mostrando custo e efeito; saldo
 * insuficiente desabilita antes, e o servidor confirma na escrita.
 */
export default function Shop() {
  const { session, playerState, applyPlayerState } = useAuth()
  const toast = useToast()
  const [inventory, setInventory] = useState<InventoryEntry[] | null>(null)
  const [inventoryLoaded, setInventoryLoaded] = useState(false)
  const [confirming, setConfirming] = useState<ShopItem | null>(null)
  const [busy, setBusy] = useState(false)

  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) return
    let alive = true
    listInventory(userId).then((inv) => {
      if (!alive) return
      setInventory(inv)
      setInventoryLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [userId])

  if (!playerState) return null

  const owned = new Set((inventory ?? []).map((e) => e.item_key))
  const hasToolkit = owned.has('kit-ferramentas')

  function priceOf(item: ShopItem): number {
    return item.kind === 'reparo'
      ? repairCost(playerState!.hull_damage ?? 0, hasToolkit)
      : item.cost
  }

  function balanceOf(item: ShopItem): number {
    return (playerState as unknown as Record<string, number>)[item.costCurrency] ?? 0
  }

  function blockedReason(item: ShopItem): string | null {
    if (item.unique && owned.has(item.key)) return 'Já está a bordo'
    if (item.kind === 'reparo' && (playerState!.hull_damage ?? 0) <= 0) {
      return 'Casco íntegro'
    }
    if (item.unique && inventoryLoaded && inventory === null) {
      return 'Requer a migration 004 no Supabase'
    }
    if (balanceOf(item) < priceOf(item)) {
      return `Faltam ${priceOf(item) - balanceOf(item)} ${SHOP_CURRENCY_LABEL[item.costCurrency]}`
    }
    return null
  }

  async function buy(item: ShopItem) {
    if (!userId || busy) return
    setBusy(true)
    try {
      const result = await purchaseItem(userId, item.key, inventory)
      applyPlayerState(result.state)
      if (item.unique) {
        setInventory((inv) => [
          ...(inv ?? []),
          { item_key: item.key, quantity: 1, acquired_at: new Date().toISOString() },
        ])
      }
      toast('success', result.message)
      setConfirming(null)
    } catch (e) {
      toast('error', e instanceof Error ? e.message : 'Não foi possível concluir a compra.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-8 md:px-10 md:py-10">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <ShoppingBag size={20} className="text-azure" aria-hidden />
        <div>
          <h1 className="display text-[22px] text-text">Loja da Andarilha</h1>
          <p className="text-[13px] text-muted">
            Reparos, suprimentos e equipamentos para a travessia. Sem pressa:
            nada aqui expira.
          </p>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2" aria-label="Seus saldos">
        <Balance label="Créditos" value={playerState.currency} />
        <Balance label="Suprimentos" value={playerState.suprimentos} />
        <Balance label="Dados" value={playerState.dados} />
        <Balance label="Pulsos" value={playerState.pulsos} />
        <Balance
          label="Dano ao casco"
          value={playerState.hull_damage ?? 0}
          note={(playerState.hull_damage ?? 0) === 0 ? 'íntegro' : undefined}
        />
      </div>

      <ul className="grid gap-4 sm:grid-cols-2">
        {SHOP_ITEMS.map((item) => {
          const blocked = blockedReason(item)
          return (
            <li
              key={item.key}
              className="flex flex-col rounded-[16px] border border-line bg-surface p-5"
            >
              <div className="mb-2 flex items-start gap-3">
                <span className="text-[26px] leading-none" aria-hidden>{item.emoji}</span>
                <div className="min-w-0">
                  <h2 className="text-[15px] font-semibold text-text">{item.name}</h2>
                  <p className="text-[11px] uppercase tracking-wide text-faint">
                    {item.kind === 'consumivel' ? 'Consumível'
                      : item.kind === 'reparo' ? 'Reparo'
                      : item.kind === 'equipamento' ? 'Equipamento permanente'
                      : 'Cosmético permanente'}
                  </p>
                </div>
                <p className="ml-auto shrink-0 text-right">
                  <span className="block text-[17px] font-semibold tabular-nums text-text">
                    {item.kind === 'reparo' && (playerState.hull_damage ?? 0) <= 0 ? '—' : priceOf(item)}
                  </span>
                  <span className="block text-[11px] text-faint">
                    {SHOP_CURRENCY_LABEL[item.costCurrency]}
                  </span>
                </p>
              </div>
              <p className="text-[13px] leading-relaxed text-muted">{item.description}</p>
              <p className="mt-2 text-[13px] font-medium text-text">{item.effect}</p>
              <div className="mt-auto pt-4">
                <Button
                  className="w-full sm:w-auto"
                  disabled={blocked !== null || busy}
                  onClick={() => setConfirming(item)}
                >
                  {blocked ?? 'Comprar'}
                </Button>
              </div>
            </li>
          )
        })}
      </ul>

      {inventory !== null && inventory.length > 0 && (
        <section className="mt-8 rounded-[16px] border border-line bg-surface p-5">
          <h2 className="mb-3 text-[15px] font-semibold text-text">Inventário da nave</h2>
          <ul className="flex flex-col gap-2">
            {inventory.map((entry) => {
              const item = SHOP_ITEMS.find((i) => i.key === entry.item_key)
              return (
                <li key={entry.item_key} className="flex items-center gap-3 text-[13.5px]">
                  <span aria-hidden>{item?.emoji ?? '📦'}</span>
                  <span className="text-text">{item?.name ?? entry.item_key}</span>
                  <span className="text-faint">
                    desde {new Date(entry.acquired_at).toLocaleDateString('pt-BR')}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        title="Confirmar compra"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(null)} disabled={busy}>
              Agora não
            </Button>
            <Button loading={busy} onClick={() => confirming && buy(confirming)}>
              Comprar por {confirming ? priceOf(confirming) : 0}{' '}
              {confirming ? SHOP_CURRENCY_LABEL[confirming.costCurrency] : ''}
            </Button>
          </>
        }
      >
        {confirming && (
          <div className="text-[14px] leading-relaxed text-muted">
            <p>
              <span aria-hidden>{confirming.emoji} </span>
              <strong className="text-text">{confirming.name}</strong> —{' '}
              {confirming.effect}
            </p>
            <p className="mt-3">
              Custo: <strong className="text-text">
                {priceOf(confirming)} {SHOP_CURRENCY_LABEL[confirming.costCurrency]}
              </strong>{' '}
              (saldo atual: {balanceOf(confirming)} → {balanceOf(confirming) - priceOf(confirming)}).
            </p>
          </div>
        )}
      </Modal>
    </main>
  )
}

function Balance({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <span className="rounded-[10px] border border-line bg-surface px-3.5 py-2 text-[13px]">
      <span className="text-faint">{label}: </span>
      <strong className="tabular-nums text-text">{value.toLocaleString('pt-BR')}</strong>
      {note && <span className="text-faint"> ({note})</span>}
    </span>
  )
}
