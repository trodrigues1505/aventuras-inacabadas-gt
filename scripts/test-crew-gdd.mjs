// Testes da conversão da ficha antiga -> GDD v4.1 (data/crew.ts).
// Rodar: npm run test:crew
import assert from 'node:assert'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

// crew.ts importa normalizePriority de gameConfig; no teste (data URL)
// injeta a função real extraída de gameConfig.ts no lugar do import.
const gameConfigSource = readFileSync(new URL('../src/data/gameConfig.ts', import.meta.url), 'utf8')
const normalizePrioritySrc = gameConfigSource.match(
  /export function normalizePriority[\s\S]*?\n}\n/)[0].replace('export ', '')
const source = readFileSync(new URL('../src/data/crew.ts', import.meta.url), 'utf8')
  .replace(/import \{ normalizePriority \} from '.\/gameConfig'\n/, normalizePrioritySrc + '\n')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
})
const crew = await import(`data:text/javascript,${encodeURIComponent(outputText)}`)
const { CREW, normalizeCrewSheet, sheetToAlignedRow, sheetToLegacyRow, formatModifier, applyBonus } = crew

// Bases do GDD: distribuição +3/+2/+1/0/0/-1 e principal +3 em todos.
for (const m of CREW) {
  assert.deepEqual(Object.values(m.base).sort((a, b) => b - a), [3, 2, 1, 0, 0, -1], m.id)
  assert.equal(m.base[m.mainAttribute], 3, m.id)
}
assert.equal(formatModifier(5), '+3')
assert.equal(formatModifier(2), '0')
assert.equal(formatModifier(1), '-1')

// Ficha antiga sem crescimento: vira a base fixa do GDD.
const daniSeed = normalizeCrewSheet({
  crew_id: 'dani', for: 2, agi: 5, tec: 3, int: 4, inf: 1, per: 3,
  agi_xp: 0, status: 'ok', injured_until: null,
})
assert.deepEqual(daniSeed.values, { for: 2, agi: 4, vig: 2, int: 5, per: 3, car: 1 })
assert.equal(daniSeed.aligned, false)

// Crescimento no principal antigo (Dani agi 5->7, xp 4) vai para o
// principal novo (Intelecto 5->7), sem zerar; ferimento preservado.
const daniGrown = normalizeCrewSheet({
  crew_id: 'dani', for: 2, agi: 7, tec: 3, int: 4, inf: 1, per: 3,
  agi_xp: 4, status: 'injured', injured_until: '2026-12-20T00:00:00Z',
})
assert.equal(daniGrown.values.int, 7)
assert.equal(daniGrown.xp.int, 4)
assert.equal(daniGrown.status, 'injured')
assert.equal(daniGrown.injured_until, '2026-12-20T00:00:00Z')

// Iakop: principal antigo inf 6 -> Carisma 6; excedente em tec 6 -> Vigor base+1.
const iakop = normalizeCrewSheet({
  crew_id: 'iakop', for: 1, agi: 2, tec: 6, int: 4, inf: 6, per: 3, inf_xp: 2,
})
assert.equal(iakop.values.car, 6)
assert.equal(iakop.xp.car, 2)
assert.equal(iakop.values.vig, 3)

// Connor: principal antigo tec 8 -> Agilidade 8 (não Vigor).
const connor = normalizeCrewSheet({
  crew_id: 'connor', for: 2, agi: 4, tec: 8, int: 2, inf: 3, per: 4, tec_xp: 1,
})
assert.equal(connor.values.agi, 8)
assert.equal(connor.values.vig, 1)
assert.equal(connor.xp.agi, 1)

// Linha nova (pós-migration) passa como está.
const kiraNew = normalizeCrewSheet({
  crew_id: 'kira', for: 1, agi: 2, vig: 2, int: 4, per: 6, car: 3,
  per_xp: 3, tec: 2, inf: 3, gdd_aligned: true, status: 'ok',
})
assert.equal(kiraNew.aligned, true)
assert.equal(kiraNew.values.per, 6)
assert.equal(kiraNew.xp.per, 3)

// Round-trip backup: ficha -> linha alinhada -> mesma ficha;
// ficha -> linha legada (banco sem migration) -> mesma ficha.
for (const sheet of [daniGrown, iakop, connor, kiraNew]) {
  const viaAligned = normalizeCrewSheet(sheetToAlignedRow(sheet))
  assert.deepEqual(viaAligned.values, sheet.values, `aligned ${sheet.crew_id}`)
  assert.deepEqual(viaAligned.xp, sheet.xp, `aligned xp ${sheet.crew_id}`)
  const viaLegacy = normalizeCrewSheet(sheetToLegacyRow(sheet))
  assert.deepEqual(viaLegacy.values, sheet.values, `legacy ${sheet.crew_id}`)
  assert.equal(viaLegacy.xp[CREW.find((c) => c.id === sheet.crew_id).mainAttribute],
    sheet.xp[CREW.find((c) => c.id === sheet.crew_id).mainAttribute], `legacy xp ${sheet.crew_id}`)
}

// Backup antigo completo (6 fichas velhas) converte sem perder ninguém.
const oldBackup = CREW.map((m) => ({
  crew_id: m.id, for: 3, agi: 3, tec: 3, int: 3, inf: 3, per: 3,
  [m.legacyMainAttribute]: 6, [`${m.legacyMainAttribute}_xp`]: 5,
}))
for (const row of oldBackup) {
  const sheet = normalizeCrewSheet(row)
  const member = CREW.find((c) => c.id === row.crew_id)
  assert.equal(sheet.values[member.mainAttribute], 6, row.crew_id)
  assert.equal(sheet.xp[member.mainAttribute], 5, row.crew_id)
}

// Bônus passivo restaurado (decisão do thiago, 15/dez/2026): mesmos
// valores e condições de antes do PR #4, por personagem.
const hoje = '2026-12-15'
const missao = (extra = {}) => ({ id: 'm1', priority: 'medium', due_date: null, world_id: null, status: 'todo', ...extra })
assert.equal(applyBonus('dani', missao({ priority: 'high' }), 20, 20, [], hoje).xp, 8)
assert.equal(applyBonus('dani', missao(), 20, 20, [], hoje).xp, 0)
assert.equal(applyBonus('aadan', missao(), 20, 20, [], hoje).credits, 4) // 20% de 20
assert.equal(applyBonus('connor', missao({ due_date: '2026-12-15' }), 20, 20, [], hoje).xp, 6)
assert.equal(applyBonus('connor', missao({ due_date: '2026-12-14' }), 20, 20, [], hoje).xp, 0)
assert.equal(applyBonus('kira', missao(), 20, 20, [], hoje).xp, 3) // 15% de 20
assert.equal(applyBonus('blanche', missao({ world_id: 'w1' }), 20, 20, [], hoje).xp, 12)
assert.equal(applyBonus('blanche', missao({ world_id: 'w1' }), 20, 20,
  [{ id: 'm0', world_id: 'w1', status: 'done' }], hoje).xp, 0)
assert.equal(applyBonus('iakop', missao(), 20, 20, [], hoje).credits, 3)
assert.deepEqual(applyBonus(null, missao(), 20, 20, [], hoje), { xp: 0, credits: 0, note: null })
for (const m of CREW) assert.ok(m.perk?.length > 0, `perk ${m.id}`)

console.log('test-crew-gdd: todos os testes passaram')

// ─── Regressão 15/dez/2026: bônus não entrava no cálculo publicado ──
// Dani no posto + missão de prioridade alta previu/pagou só a base
// (+25 XP), sem linha de tripulante. O cálculo real (prévia e
// pagamento) é computeMissionReward — o teste roda ELE, não só o
// applyBonus isolado, e cobre os ids/prioridades não-canônicos que
// podem vir do banco/backup (nome, caixa, papel, 'alta').
const transpile = (src) => ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const loadModule = async (src) => import(`data:text/javascript,${encodeURIComponent(src)}`)

const gameConfig = await loadModule(transpile(
  readFileSync(new URL('../src/data/gameConfig.ts', import.meta.url), 'utf8')))

const missionServiceSource = readFileSync(
  new URL('../src/services/missionService.ts', import.meta.url), 'utf8')
// Remove os imports (supabase/serviços) e injeta só o que o cálculo usa.
const missionServiceBody = missionServiceSource.replace(/^import[\s\S]*?from\s+'[^']+'\n/gm, '')
const missionService = await loadModule(transpile(`
  const supabase = { from: () => { throw new Error('sem banco no teste') } }
  const localDateISO = () => '2026-12-15'
  const nextDueDate = () => null
  const growCrewAttribute = async () => { throw new Error('sem banco no teste') }
  const EXPEDITION_CONFIG = { planetAffectedXpPenalty: 0.15 }
  const { CREDITS_BY_PRIORITY, CREDITS_ON_TIME_BONUS, XP_BY_PRIORITY,
    XP_ON_TIME_BONUS, RESOURCE_BY_TYPE_PRIORITY, MISSION_TYPE_RESOURCE } = ${JSON.stringify({
      CREDITS_BY_PRIORITY: gameConfig.CREDITS_BY_PRIORITY,
      CREDITS_ON_TIME_BONUS: gameConfig.CREDITS_ON_TIME_BONUS,
      XP_BY_PRIORITY: gameConfig.XP_BY_PRIORITY,
      XP_ON_TIME_BONUS: gameConfig.XP_ON_TIME_BONUS,
      RESOURCE_BY_TYPE_PRIORITY: gameConfig.RESOURCE_BY_TYPE_PRIORITY,
      MISSION_TYPE_RESOURCE: gameConfig.MISSION_TYPE_RESOURCE,
    })}
  const getXpRequiredForLevelFn = ${gameConfig.getXpRequiredForLevel.toString()}
  const normalizePriority = ${gameConfig.normalizePriority.toString()}
  const applyBonus = ${applyBonus.toString()}
  ${source.match(/const CREW_ALIASES[\s\S]*?\n}\n/)[0]}
  ${source.match(/function normalizeCrewKey[\s\S]*?\n}\n/)[0]}
  const findCrew = ${crew.findCrew.toString()}
  const CREW = ${JSON.stringify(CREW)}
  ${missionServiceBody}
`.replace('const getXpRequiredForLevelFn', 'const getXpRequiredForLevel')))

const { computeMissionReward } = missionService
const alta = { id: 'm-alta', priority: 'high', type: 'operacao', due_date: null,
  estimated_minutes: null, recurrence: null, world_id: null }
for (const crewId of ['dani', 'Dani', ' dani ', 'engenharia', 'Engenheira-Chefe']) {
  const r = computeMissionReward({ mission: alta, crewId, traitKey: null,
    planetAffected: false, allMissions: [], hoje })
  assert.equal(r.xp, 33, `Dani (${crewId}) alta: 25 base + 8 bônus`)
  assert.ok(r.lines.some((l) => l.label === 'Tripulante ativo' && l.detail.includes('+8 XP')),
    `linha do bônus no breakdown (${crewId})`)
}
for (const priority of ['alta', 'Alta', 'HIGH']) {
  const r = computeMissionReward({ mission: { ...alta, priority }, crewId: 'dani',
    traitKey: null, planetAffected: false, allMissions: [], hoje })
  assert.equal(r.xp, 33, `prioridade ${priority}: 25 base + 8 bônus`)
}
// Todos os tripulantes no cálculo real, cada um na sua condição.
const casos = [
  ['iakop', {}, 15, 18], ['aadan', {}, 15, 18], ['kira', {}, 17, 15],
  ['connor', { due_date: hoje }, 26, 20], ['blanche', { world_id: 'w1' }, 27, 15],
]
for (const [crewId, extra, xp, credits] of casos) {
  const r = computeMissionReward({
    mission: { id: 'm1', priority: 'mid', type: 'operacao', due_date: null,
      estimated_minutes: null, recurrence: null, world_id: null, ...extra },
    crewId, traitKey: null, planetAffected: false, allMissions: [], hoje })
  assert.equal(r.xp, xp, `${crewId} xp`)
  assert.equal(r.credits, credits, `${crewId} créditos`)
  assert.ok(r.lines.some((l) => l.label === 'Tripulante ativo'), `${crewId} linha`)
}
console.log('test-crew-gdd: regressão do bônus no cálculo real passou')
