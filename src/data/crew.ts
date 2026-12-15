import type { Mission } from '../types/database'
import { normalizePriority } from './gameConfig'

// ============================================================
// Tripulação alinhada ao GDD v4.1 (decisão do thiago, 14/dez/2026)
//
// Postos e atributos fixos do GDD: Força, Agilidade, Vigor,
// Intelecto, Percepção e Carisma, distribuição +3/+2/+1/0/0/−1.
// Bônus passivo de posto: o GDD v3/v4 tinha removido, mas o thiago
// decidiu em 15/dez/2026 manter o bônus como era antes do
// alinhamento (valores por personagem recuperados do código
// pré-PR #4, sem alteração). Além do bônus, o tripulante ativo
// define qual atributo cresce nas missões e a ficha dos desafios.
//
// Escala interna: valor = modificador + 2 (principal +3 → 5,
// fraqueza −1 → 1). É a mesma escala que a ficha antiga já usava
// (principal 5, teto 10), então pool de dados dos desafios e
// limiares de crescimento não mudam de ordem de grandeza. A tela
// mostra o modificador (+3, 0, −1), como no GDD.
// ============================================================

export type CrewId = 'iakop' | 'dani' | 'aadan' | 'connor' | 'kira' | 'blanche'

export type Bonus = { xp: number; credits: number; note: string | null }

export type AttributeKey = 'for' | 'agi' | 'vig' | 'int' | 'per' | 'car'

export const ATTRIBUTE_ORDER: AttributeKey[] = ['for', 'agi', 'vig', 'int', 'per', 'car']

export const ATTRIBUTE_LABEL: Record<AttributeKey, string> = {
  for: 'Força',
  agi: 'Agilidade',
  vig: 'Vigor',
  int: 'Intelecto',
  per: 'Percepção',
  car: 'Carisma',
}

/** Modificador do GDD → valor interno da ficha (dados, limiares). */
export function attributeValue(modifier: number): number {
  return modifier + 2
}

/** Valor interno → modificador exibido (+3, 0, −1). */
export function attributeModifier(value: number): number {
  return value - 2
}

export function formatModifier(value: number): string {
  const mod = attributeModifier(value)
  return mod > 0 ? `+${mod}` : `${mod}`
}

export type CrewMember = {
  id: CrewId
  name: string
  /** Posto de bordo no GDD v4.1. */
  role: string
  /** Fala curta, em primeira pessoa. É o que dá voz ao personagem. */
  line: string
  /** Especialidade descrita ao jogador (atributo principal do GDD). */
  specialty: string
  /** Como o bônus passivo é descrito ao jogador, antes de escolher. */
  perk: string
  accent: string
  /** Iniciais enquanto não houver retrato. */
  portrait: string
  /** Atributo principal (+3): é o que cresce nas missões comuns. */
  mainAttribute: AttributeKey
  /** Ficha fixa do GDD, em modificadores (+3/+2/+1/0/0/−1). */
  base: Record<AttributeKey, number>
  /**
   * Atributo principal na ficha antiga (FOR/AGI/TÉC/INT/INF/PER).
   * Só serve para converter dados gravados antes do alinhamento:
   * o crescimento acumulado morava nele (principal antigo = 5 +
   * níveis ganhos, com o XP de progresso em `<chave>_xp`).
   */
  legacyMainAttribute: string
}

/**
 * ── TEXTOS PROVISÓRIOS ──
 * Postos e fichas são do GDD v4.1; as falas continuam proposta
 * (o GDD não definiu personalidades/falas definitivas).
 */
export const CREW: CrewMember[] = [
  {
    id: 'iakop',
    name: 'Iakop',
    role: 'Comandante',
    line: 'Tripulação a postos. A gente volta para casa — e volta junto.',
    specialty: 'Carisma +3. No posto, é o Carisma dele que cresce nas suas missões.',
    perk: 'Toda missão concluída rende +3 créditos.',
    accent: 'bad',
    portrait: 'IA',
    mainAttribute: 'car',
    base: { for: -1, agi: 0, vig: 0, int: 2, per: 1, car: 3 },
    legacyMainAttribute: 'inf',
  },
  {
    id: 'dani',
    name: 'Dani',
    role: 'Engenheira-Chefe',
    line: 'Me mostra o sistema que eu desmonto, entendo e monto melhor.',
    specialty: 'Intelecto +3. No posto, é o Intelecto dela que cresce nas suas missões.',
    perk: 'Missões de prioridade alta rendem +8 XP.',
    accent: 'ember',
    portrait: 'DA',
    mainAttribute: 'int',
    base: { for: 0, agi: 2, vig: 0, int: 3, per: 1, car: -1 },
    legacyMainAttribute: 'agi',
  },
  {
    id: 'aadan',
    name: 'Aadan',
    role: 'Oficial de Segurança',
    line: 'Pode deixar a porta comigo. Nada passa sem eu ver.',
    specialty: 'Força +3. No posto, é a Força dele que cresce nas suas missões.',
    perk: 'Todo crédito recebido rende 20% a mais.',
    accent: 'azure',
    portrait: 'AA',
    mainAttribute: 'for',
    base: { for: 3, agi: 1, vig: 2, int: 0, per: 0, car: -1 },
    legacyMainAttribute: 'for',
  },
  {
    id: 'connor',
    name: 'Connor',
    role: 'Piloto/Navegador',
    line: 'Me dá uma rota impossível que eu acho a fresta por onde passar.',
    specialty: 'Agilidade +3. No posto, é a Agilidade dele que cresce nas suas missões.',
    perk: 'Concluir dentro do prazo rende +6 XP.',
    accent: 'good',
    portrait: 'CO',
    mainAttribute: 'agi',
    base: { for: 0, agi: 3, vig: -1, int: 0, per: 2, car: 1 },
    legacyMainAttribute: 'tec',
  },
  {
    id: 'kira',
    name: 'Kira',
    role: 'Médica de Bordo',
    line: 'Respira. A missão mais importante é a que te traz de volta.',
    specialty: 'Percepção +3. No posto, é a Percepção dela que cresce nas suas missões.',
    perk: 'Todo XP de missão rende 15% a mais.',
    accent: 'violet',
    portrait: 'KI',
    mainAttribute: 'per',
    base: { for: -1, agi: 0, vig: 0, int: 2, per: 3, car: 1 },
    legacyMainAttribute: 'int',
  },
  {
    id: 'blanche',
    name: 'Blanché',
    role: 'Oficial Científica',
    line: 'Todo planeta guarda uma pergunta. Eu coleciono as respostas.',
    specialty: 'Intelecto +3. No posto, é o Intelecto dela que cresce nas suas missões.',
    perk: 'A primeira missão concluída em cada planeta rende +12 XP.',
    accent: 'cyan',
    portrait: 'BL',
    mainAttribute: 'int',
    base: { for: 0, agi: -1, vig: 1, int: 3, per: 2, car: 0 },
    legacyMainAttribute: 'per',
  },
]

/**
 * Resolve o tripulante a partir do id gravado (player_state.crew_id,
 * backup importado, catálogos antigos). A comparação era exata
 * (`c.id === id`): qualquer variação — caixa ('Dani'), espaço,
 * acento ('Blanché'), nome ou papel dos catálogos antigos
 * ('engenharia', 'Engenheira-Chefe', 'piloto'…) — fazia o
 * tripulante "sumir" do cálculo e o bônus passivo não entrava,
 * mesmo com o card exibindo o perk. Normaliza antes de casar.
 */
const CREW_ALIASES: Record<string, CrewId> = {
  comandante: 'iakop', 'capitao-executivo': 'iakop',
  engenharia: 'dani', 'engenheira-chefe': 'dani', engenheira: 'dani',
  seguranca: 'aadan', 'oficial-de-seguranca': 'aadan', engenheiro: 'aadan',
  pilotagem: 'connor', 'piloto-navegador': 'connor', piloto: 'connor', medico: 'connor',
  medicina: 'kira', 'medica-de-bordo': 'kira', medica: 'kira', estrategista: 'kira',
  ciencias: 'blanche', 'oficial-cientifica': 'blanche', cientifica: 'blanche',
}

function normalizeCrewKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s_/]+/g, '-')
}

export function findCrew(id: string | null): CrewMember | null {
  if (!id) return null
  const key = normalizeCrewKey(id)
  const byId = CREW.find((c) => c.id === key || normalizeCrewKey(c.name) === key)
  if (byId) return byId
  const alias = CREW_ALIASES[key]
  return alias ? (CREW.find((c) => c.id === alias) ?? null) : null
}

/**
 * Calcula o acréscimo do tripulante ativo sobre uma conclusão
 * (bônus passivo restaurado em 15/dez/2026 por decisão do thiago,
 * com os mesmos valores e condições de antes do PR #4).
 *
 * Roda sobre a lista de missões que o cliente já tem em memória — o
 * mesmo lugar onde o XP base é calculado. É falsificável por quem
 * saiba abrir o DevTools; como só afeta o próprio progresso, e a
 * RLS impede tocar no de outra pessoa, o risco fica contido.
 */
export function applyBonus(
  crewId: string | null,
  mission: Mission,
  baseXp: number,
  baseCredits: number,
  allMissions: Mission[],
  hoje: string,
): Bonus {
  const none: Bonus = { xp: 0, credits: 0, note: null }
  const crew = findCrew(crewId)
  if (!crew) return none

  switch (crew.id) {
    case 'dani':
      return normalizePriority(mission.priority) === 'high'
        ? { xp: 8, credits: 0, note: 'Dani abriu caminho.' }
        : none

    case 'aadan': {
      const extra = Math.round(baseCredits * 0.2)
      return extra > 0
        ? { xp: 0, credits: extra, note: 'Aadan reaproveitou o excedente.' }
        : none
    }

    case 'connor': {
      if (!mission.due_date) return none
      return mission.due_date >= hoje
        ? { xp: 6, credits: 0, note: 'Connor registrou: dentro do prazo.' }
        : none
    }

    case 'kira': {
      const extra = Math.round(baseXp * 0.15)
      return extra > 0
        ? { xp: extra, credits: 0, note: 'Kira já tinha previsto.' }
        : none
    }

    case 'blanche': {
      if (!mission.world_id) return none
      // "Primeira do planeta" olha as outras: a missão atual ainda
      // consta como aberta na lista em memória neste instante.
      const jaConcluida = allMissions.some(
        (m) =>
          m.world_id === mission.world_id &&
          m.id !== mission.id &&
          m.status === 'done',
      )
      return jaConcluida
        ? none
        : { xp: 12, credits: 0, note: 'Blanché pisou onde ninguém tinha pisado.' }
    }

    case 'iakop':
      return { xp: 0, credits: 3, note: 'Iakop repassou o comunicado.' }

    default:
      return none
  }
}

// ─── Ficha normalizada e conversão de dados antigos ────────────

/** Ficha já alinhada ao GDD, pronta para tela e desafios. */
export type CrewSheet = {
  crew_id: CrewId
  /** Valores internos (modificador + 2), um por atributo do GDD. */
  values: Record<AttributeKey, number>
  /** XP de progresso rumo ao próximo ponto, por atributo. */
  xp: Record<AttributeKey, number>
  status: 'ok' | 'injured'
  injured_until: string | null
  /** true quando a linha do banco já tem as colunas novas (vig/car). */
  aligned: boolean
}

const LEGACY_SLOT: Record<string, AttributeKey> = {
  for: 'for',
  agi: 'agi',
  tec: 'vig',
  int: 'int',
  inf: 'car',
  per: 'per',
}

function num(raw: Record<string, unknown>, key: string): number | null {
  const v = raw[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function baseValues(member: CrewMember): Record<AttributeKey, number> {
  const out = {} as Record<AttributeKey, number>
  for (const key of ATTRIBUTE_ORDER) out[key] = attributeValue(member.base[key])
  return out
}

function zeroXp(): Record<AttributeKey, number> {
  return { for: 0, agi: 0, vig: 0, int: 0, per: 0, car: 0 }
}

/**
 * Converte uma linha da tabela `crew` (antiga ou nova) para a
 * ficha do GDD, sem zerar ninguém:
 *
 * - Linha nova (colunas vig/car presentes, pós-migration 005):
 *   valores como estão; atributo ausente cai na base do GDD.
 * - Linha antiga (FOR/AGI/TÉC/INT/INF/PER): parte da base fixa do
 *   GDD e soma o crescimento acumulado — níveis ganhos no atributo
 *   principal antigo (valor − 5) vão para o principal novo, com o
 *   XP de progresso; qualquer outro atributo antigo acima de 5
 *   (crescimento fora do principal) soma o excedente no atributo
 *   correspondente (TÉC→Vigor, INF→Carisma). Ferimento e nível do
 *   jogador não são tocados.
 */
export function normalizeCrewSheet(raw: Record<string, unknown>): CrewSheet | null {
  const member = findCrew(typeof raw.crew_id === 'string' ? raw.crew_id : null)
  if (!member) return null

  const status = raw.status === 'injured' ? 'injured' : 'ok'
  const injured_until = typeof raw.injured_until === 'string' ? raw.injured_until : null
  const aligned = num(raw, 'vig') != null || num(raw, 'car') != null || raw.gdd_aligned === true

  if (aligned) {
    const values = baseValues(member)
    const xp = zeroXp()
    for (const key of ATTRIBUTE_ORDER) {
      const v = num(raw, key)
      if (v != null) values[key] = Math.max(1, Math.round(v))
      const x = num(raw, `${key}_xp`)
      if (x != null) xp[key] = Math.max(0, Math.round(x))
    }
    return { crew_id: member.id, values, xp, status, injured_until, aligned }
  }

  const values = baseValues(member)
  const xp = zeroXp()
  const legacyMain = member.legacyMainAttribute
  const legacyMainValue = num(raw, legacyMain)
  const growth = legacyMainValue != null ? Math.max(0, Math.round(legacyMainValue) - 5) : 0
  values[member.mainAttribute] += growth
  const legacyMainXp = num(raw, `${legacyMain}_xp`)
  if (legacyMainXp != null) xp[member.mainAttribute] = Math.max(0, Math.round(legacyMainXp))

  for (const [legacyKey, key] of Object.entries(LEGACY_SLOT)) {
    if (legacyKey === legacyMain) continue
    const v = num(raw, legacyKey)
    if (v != null && v > 5) values[key] += Math.round(v) - 5
    const x = num(raw, `${legacyKey}_xp`)
    if (x != null && x > 0 && key !== member.mainAttribute) {
      xp[key] = Math.max(xp[key], Math.round(x))
    }
  }

  return { crew_id: member.id, values, xp, status, injured_until, aligned }
}

/** Ficha nova (sem linha no banco): base fixa do GDD. */
export function baseCrewSheet(crewId: CrewId): CrewSheet {
  const member = findCrew(crewId)!
  return {
    crew_id: crewId,
    values: baseValues(member),
    xp: zeroXp(),
    status: 'ok',
    injured_until: null,
    aligned: false,
  }
}

/**
 * Linha para gravar num banco já migrado (colunas vig/car).
 * tec/inf vão espelhados (vig/car) para funções antigas do
 * servidor que ainda leiam as colunas velhas.
 */
export function sheetToAlignedRow(sheet: CrewSheet): Record<string, unknown> {
  const row: Record<string, unknown> = {
    crew_id: sheet.crew_id,
    status: sheet.status,
    injured_until: sheet.injured_until,
    gdd_aligned: true,
    tec: sheet.values.vig,
    tec_xp: sheet.xp.vig,
    inf: sheet.values.car,
    inf_xp: sheet.xp.car,
  }
  for (const key of ATTRIBUTE_ORDER) {
    row[key] = sheet.values[key]
    row[`${key}_xp`] = sheet.xp[key]
  }
  return row
}

/**
 * Linha para gravar num banco ainda não migrado (só colunas
 * antigas), codificada para a conversão na leitura reproduzir a
 * mesma ficha: cada coluna antiga guarda 5 + crescimento acima da
 * base do GDD naquele atributo.
 */
export function sheetToLegacyRow(sheet: CrewSheet): Record<string, unknown> {
  const member = findCrew(sheet.crew_id)!
  const row: Record<string, unknown> = {
    crew_id: sheet.crew_id,
    status: sheet.status,
    injured_until: sheet.injured_until,
  }
  for (const [legacyKey, key] of Object.entries(LEGACY_SLOT)) {
    const excess = Math.max(0, sheet.values[key] - attributeValue(member.base[key]))
    row[legacyKey] = 5 + excess
    row[`${legacyKey}_xp`] = sheet.xp[key]
  }
  // Na leitura antiga, o XP do principal novo mora na coluna do
  // principal antigo — é ela que a conversão consulta.
  row[`${member.legacyMainAttribute}_xp`] = sheet.xp[member.mainAttribute]
  return row
}
