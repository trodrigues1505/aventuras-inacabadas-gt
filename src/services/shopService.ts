import { supabase } from '../lib/supabase'
import type { PlayerState } from '../types/database'
import {
  findShopItem,
  SHOP_CURRENCY_LABEL,
  TOOLKIT_REPAIR_DISCOUNT,
  type ShopItem,
} from '../data/shop'
import { fetchPlayerState } from './challengeService'

/**
 * Loja da Andarilha (leva 3).
 *
 * Compra é uma escrita só em player_state (débito + efeito juntos),
 * condicionada ao saldo: o update exige `coluna >= custo`, então
 * saldo negativo é impossível mesmo com duas abas abertas. Item
 * único grava em player_inventory (migration 004); sem a migration,
 * consumíveis e reparo funcionam e o item único avisa com honestidade
 * em vez de debitar e sumir.
 */

export type InventoryEntry = {
  item_key: string
  quantity: number
  acquired_at: string
}

/** Inventário do capitão, ou null se a migration 004 não foi aplicada. */
export async function listInventory(userId: string): Promise<InventoryEntry[] | null> {
  const { data, error } = await (supabase.from('player_inventory') as any)
    .select('item_key, quantity, acquired_at')
    .eq('user_id', userId)
  if (error) return null
  return (data ?? []) as InventoryEntry[]
}

/** Preço do reparo conforme o dano atual (mesma tabela da RPC repair_hull). */
export function repairCost(hullDamage: number, hasToolkit: boolean): number {
  const base = hullDamage >= 3 ? 40 : hullDamage === 2 ? 25 : 15
  return hasToolkit ? Math.max(5, base - TOOLKIT_REPAIR_DISCOUNT) : base
}

const CONSUMABLE_EFFECT: Record<string, { column: 'suprimentos' | 'dados' | 'pulsos'; amount: number }> = {
  'kit-suprimentos': { column: 'suprimentos', amount: 20 },
  'celulas-pulso': { column: 'pulsos', amount: 12 },
  'arquivo-bordo': { column: 'dados', amount: 20 },
}

export type PurchaseResult = {
  state: PlayerState
  item: ShopItem
  paid: number
  message: string
}

export async function purchaseItem(
  userId: string,
  itemKey: string,
  inventory: InventoryEntry[] | null,
): Promise<PurchaseResult> {
  const item = findShopItem(itemKey)
  if (!item) throw new Error('Item não encontrado na loja.')

  const owned = new Set((inventory ?? []).map((e) => e.item_key))
  if (item.unique) {
    if (inventory === null) {
      throw new Error(
        'Itens permanentes precisam da migration 004 aplicada no Supabase. Nada foi debitado.',
      )
    }
    if (owned.has(item.key)) throw new Error('Você já tem este item a bordo.')
  }

  // Saldo fresco do servidor: a tela pode estar desatualizada.
  const state = await fetchPlayerState(userId)
  const hasToolkit = owned.has('kit-ferramentas')

  let cost = item.cost
  if (item.kind === 'reparo') {
    if ((state.hull_damage ?? 0) <= 0) {
      throw new Error('O casco está íntegro — nenhum reparo necessário.')
    }
    cost = repairCost(state.hull_damage, hasToolkit)
  }

  const balance = (state as unknown as Record<string, number>)[item.costCurrency] ?? 0
  if (balance < cost) {
    throw new Error(
      `Saldo insuficiente: custa ${cost} ${SHOP_CURRENCY_LABEL[item.costCurrency]} e você tem ${balance}.`,
    )
  }

  const patch: Record<string, number> = {
    [item.costCurrency]: balance - cost,
  }
  const effect = CONSUMABLE_EFFECT[item.key]
  if (effect) {
    patch[effect.column] =
      ((state as unknown as Record<string, number>)[effect.column] ?? 0) + effect.amount
  }
  if (item.kind === 'reparo') {
    patch.hull_damage = Math.max(0, (state.hull_damage ?? 0) - 1)
  }

  // Débito + efeito numa escrita condicionada ao saldo: se outra aba
  // gastou antes, o update não casa nenhuma linha e nada é debitado.
  const { data, error } = await (supabase.from('player_state') as any)
    .update(patch)
    .eq('user_id', userId)
    .gte(item.costCurrency, cost)
    .select()
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('Saldo insuficiente. Nada foi debitado.')
  const nextState = data as PlayerState

  if (item.unique) {
    const { error: invError } = await (supabase.from('player_inventory') as any).insert({
      user_id: userId,
      item_key: item.key,
      quantity: 1,
    })
    if (invError) {
      // Estorna o débito: item que não entrou no inventário não é pago.
      await (supabase.from('player_state') as any)
        .update({ [item.costCurrency]: balance })
        .eq('user_id', userId)
      throw new Error('Não foi possível registrar o item no inventário. O valor foi estornado.')
    }
  }

  const message =
    item.kind === 'reparo'
      ? `Casco reparado por ${cost} créditos. Dano restante: ${nextState.hull_damage}.`
      : effect
        ? `${item.name}: +${effect.amount} ${SHOP_CURRENCY_LABEL[effect.column]} a bordo.`
        : `${item.name} registrado no inventário da Andarilha.`

  return { state: nextState, item, paid: cost, message }
}
