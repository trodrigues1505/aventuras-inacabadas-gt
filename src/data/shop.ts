/**
 * Catálogo da loja da Andarilha (leva 3).
 *
 * A lore (GDD v4.1) prevê loja de cosméticos, equipamentos, reparos
 * e consumíveis, mas não escreve catálogo nem preços — estes valores
 * são proposta calibrada pelos ganhos reais por missão
 * (~15–38 XP e créditos semelhantes; recurso 4–16 por missão) e
 * ficam listados no PR como decisão vetável pelo thiago.
 *
 * Regras: saldo nunca fica negativo; item único só compra uma vez;
 * todo item tem efeito real aplicado na compra (nada de enfeite
 * pago sem consequência, exceto o cosmético — que é registrado
 * no inventário e exibido na loja).
 */

export type ShopCurrency = 'currency' | 'suprimentos' | 'dados' | 'pulsos'

export const SHOP_CURRENCY_LABEL: Record<ShopCurrency, string> = {
  currency: 'créditos',
  suprimentos: 'Suprimentos',
  dados: 'Dados',
  pulsos: 'Pulsos',
}

export type ShopItem = {
  key: string
  name: string
  emoji: string
  description: string
  /** Texto do efeito, mostrado antes de confirmar. */
  effect: string
  cost: number
  costCurrency: ShopCurrency
  kind: 'consumivel' | 'reparo' | 'equipamento' | 'cosmetico'
  /** true = compra uma vez, fica no inventário (migration 004). */
  unique: boolean
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    key: 'reparo-casco',
    name: 'Reparo de casco',
    emoji: '🛠️',
    description: 'A equipe de bordo fecha uma brecha do casco da Andarilha.',
    effect: 'Remove 1 ponto de dano ao casco. O preço cai conforme o dano diminui (40 → 25 → 15 créditos).',
    cost: 40,
    costCurrency: 'currency',
    kind: 'reparo',
    unique: false,
  },
  {
    key: 'kit-suprimentos',
    name: 'Kit de suprimentos',
    emoji: '📦',
    description: 'Rações, filtros e peças de reposição comprados num porto do Setor Âncora.',
    effect: '+20 Suprimentos na hora.',
    cost: 40,
    costCurrency: 'currency',
    kind: 'consumivel',
    unique: false,
  },
  {
    key: 'celulas-pulso',
    name: 'Células de pulso',
    emoji: '📡',
    description: 'Energia concentrada para varreduras e ações especiais.',
    effect: '+12 Pulsos na hora.',
    cost: 35,
    costCurrency: 'currency',
    kind: 'consumivel',
    unique: false,
  },
  {
    key: 'arquivo-bordo',
    name: 'Arquivo de bordo',
    emoji: '💾',
    description: 'Cartas estelares e registros de rotas antigas, comprados de um cartógrafo aposentado.',
    effect: '+20 Dados na hora.',
    cost: 45,
    costCurrency: 'currency',
    kind: 'consumivel',
    unique: false,
  },
  {
    key: 'kit-ferramentas',
    name: 'Kit de ferramentas de bordo',
    emoji: '🧰',
    description: 'Ferramentas de verdade, não as improvisadas do compartimento 3.',
    effect: 'Equipamento permanente: reparos de casco custam 10 créditos a menos (mínimo 5).',
    cost: 150,
    costCurrency: 'currency',
    kind: 'equipamento',
    unique: true,
  },
  {
    key: 'bandeira-andarilha',
    name: 'Bandeira da Andarilha',
    emoji: '🚩',
    description: 'Um estandarte costurado à mão para fincar em cada planeta mapeado. A Malha odeia coisas feitas à mão.',
    effect: 'Cosmético permanente, registrado no inventário da nave.',
    cost: 60,
    costCurrency: 'dados',
    kind: 'cosmetico',
    unique: true,
  },
]

export function findShopItem(key: string): ShopItem | null {
  return SHOP_ITEMS.find((i) => i.key === key) ?? null
}

/** Desconto do kit de ferramentas sobre o reparo (créditos). */
export const TOOLKIT_REPAIR_DISCOUNT = 10
