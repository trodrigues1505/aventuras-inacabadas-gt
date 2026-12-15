import { getXpRequiredForLevel } from '../data/gameConfig'

/**
 * XP acumulado de vida do capitão.
 *
 * `player_state.xp` é o XP *dentro* do nível atual (zera ao subir),
 * mas regiões da galáxia e conquistas pensam em progresso total.
 * Antes a Galáxia comparava o XP do nível (máx. algumas centenas)
 * com limiares de 8.000–60.000: inalcançável por construção.
 * Aqui somamos o custo de todos os níveis já vencidos.
 */
export function lifetimeXp(level: number, xpInLevel: number): number {
  let total = Math.max(0, xpInLevel)
  for (let l = 1; l < Math.max(1, level); l += 1) {
    total += getXpRequiredForLevel(l)
  }
  return total
}

/**
 * Reescala um limiar de XP do catálogo antigo de planetas
 * (0 / 8.000 / 25.000 / 60.000) para a escala nova das regiões
 * (0 / 600 / 1.800 / 4.000), por interpolação entre as âncoras.
 * Preserva a ordem relativa dos planetas do banco sem precisar
 * de migration no catálogo — e nunca aumenta um limiar, então
 * ninguém perde acesso ao que já tinha.
 */
const OLD_ANCHORS = [0, 8000, 25000, 60000]
const NEW_ANCHORS = [0, 600, 1800, 4000]

export function scaledXpRequired(oldRequired: number): number {
  if (!Number.isFinite(oldRequired) || oldRequired <= 0) return 0
  for (let i = 1; i < OLD_ANCHORS.length; i += 1) {
    if (oldRequired <= OLD_ANCHORS[i]) {
      const span = OLD_ANCHORS[i] - OLD_ANCHORS[i - 1]
      const frac = (oldRequired - OLD_ANCHORS[i - 1]) / span
      return Math.round(NEW_ANCHORS[i - 1] + frac * (NEW_ANCHORS[i] - NEW_ANCHORS[i - 1]))
    }
  }
  // Acima da última âncora: mantém a proporção do trecho final.
  const ratio = NEW_ANCHORS[3] / OLD_ANCHORS[3]
  return Math.round(oldRequired * ratio)
}
