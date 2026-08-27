import test from 'node:test'
import assert from 'node:assert/strict'
import { createRng, randomSeed, seedToTag, tagToSeed } from '../src/rng.js'
import { resolveOutcome, successChance, scaleEffect, skillCeiling, applyCareerDrift, resolveBurnout, ROUTINE_CAP } from '../src/engine.js'
import { playRun } from '../scripts/simulate.mjs'

const baseState = (over = {}) => ({
  skill: 50, quality: 55, rep: 40, salary: 40, burnout: 20, trust: 50,
  autonomy: 55, politics: 20, resilience: 50, marketability: 40,
  layoffs: 0, layoffRisk: 0, debt: 0, shipped: 0, incidents: 0,
  age: 25, year: 0, maxYears: 30, retirementAge: 55,
  pendingStatus: null, pendingCompany: null, ...over,
})

const prudent = ['fix', 'Arreglarlo bien', '+calidad · lleva tiempo', { quality: 8, skill: 4, rep: 3 }]
const reckless = ['hack', 'Parchear y seguir', '+velocidad · deuda', { quality: -9, rep: -4, debt: 3, incidentRisk: 24 }]

test('el RNG es uniforme por decil', () => {
  const rng = createRng(randomSeed())
  const buckets = new Array(10).fill(0)
  for (let i = 0; i < 200000; i += 1) buckets[Math.floor(rng.next() * 10)] += 1
  for (const [i, count] of buckets.entries()) {
    assert.ok(Math.abs(count - 20000) < 900, `decil ${i} desbalanceado: ${count}`)
  }
})

test('rng.int no tiene sesgo de módulo', () => {
  const rng = createRng(randomSeed())
  const counts = new Array(7).fill(0)
  for (let i = 0; i < 140000; i += 1) counts[rng.int(7)] += 1
  for (const count of counts) assert.ok(Math.abs(count - 20000) < 900, `sesgo en int(7): ${counts}`)
})

test('tiradas consecutivas son independientes', () => {
  const rng = createRng(randomSeed())
  let prev = rng.next()
  let sum = 0
  const n = 100000
  for (let i = 0; i < n; i += 1) {
    const value = rng.next()
    sum += (prev - 0.5) * (value - 0.5)
    prev = value
  }
  // correlación serial ~0 (varianza de U(0,1) = 1/12)
  const corr = (sum / n) * 12
  assert.ok(Math.abs(corr) < 0.02, `correlación serial alta: ${corr.toFixed(4)}`)
})

test('dos partidas distintas no comparten secuencia', () => {
  const a = createRng(randomSeed())
  const b = createRng(randomSeed())
  const seqA = Array.from({ length: 24 }, () => a.int(1000))
  const seqB = Array.from({ length: 24 }, () => b.int(1000))
  assert.notDeepEqual(seqA, seqB)
})

test('el mismo seed reproduce la misma partida', () => {
  const words = randomSeed()
  const tag = seedToTag(words)
  assert.equal(tag.length, 32)
  assert.deepEqual(Array.from(tagToSeed(tag)), Array.from(words))
  const one = playRun({ strategy: 'safe', seedWords: words })
  const two = playRun({ strategy: 'safe', seedWords: tagToSeed(tag) })
  assert.equal(Math.round(one.state.skill), Math.round(two.state.skill))
  assert.equal(one.track.wins, two.track.wins)
})

test('la rama de éxito respeta la probabilidad anunciada', () => {
  const rng = createRng(randomSeed())
  let wins = 0
  let chanceSum = 0
  const runs = 4000
  for (let i = 0; i < runs; i += 1) {
    const state = baseState()
    const chance = successChance(state, prudent)
    chanceSum += chance
    if (resolveOutcome(state, prudent, rng).ok) wins += 1
  }
  const expected = chanceSum / runs / 100
  assert.ok(Math.abs(wins / runs - expected) < 0.03, `esperado ${expected.toFixed(2)}, salió ${(wins / runs).toFixed(2)}`)
})

test('fracasar nunca deja ganancia', () => {
  const rng = createRng(randomSeed())
  for (let i = 0; i < 300; i += 1) {
    const state = baseState()
    const before = { quality: state.quality, rep: state.rep, skill: state.skill }
    const outcome = resolveOutcome(state, prudent, rng)
    if (outcome.ok) continue
    assert.ok(state.quality <= before.quality, 'la calidad subió en un fracaso')
    assert.ok(state.rep <= before.rep, 'la reputación subió en un fracaso')
    assert.ok(state.skill < before.skill, 'la skill subió en un fracaso')
  }
})

test('acertar algo arriesgado rinde más que acertar algo prudente', () => {
  const gainSafe = scaleEffect(baseState(), { rep: 10 }, true, 2).rep
  const gainBold = scaleEffect(baseState(), { rep: 10 }, true, 30).rep
  assert.ok(gainBold > gainSafe, `arriesgado ${gainBold} debería superar a prudente ${gainSafe}`)
})

test('más skill mejora la probabilidad y más burnout la empeora', () => {
  assert.ok(successChance(baseState({ skill: 90 }), reckless) > successChance(baseState({ skill: 40 }), reckless))
  assert.ok(successChance(baseState({ burnout: 95 }), prudent) < successChance(baseState({ burnout: 20 }), prudent))
})

test('el techo de skill depende de calidad y reputación', () => {
  assert.ok(skillCeiling(baseState({ quality: 20, rep: 20 })) < 70)
  assert.ok(skillCeiling(baseState({ quality: 95, rep: 95 })) >= 95)
})

test('la práctica sola no pasa de 70', () => {
  const state = baseState({ skill: 68, quality: 95, rep: 95 })
  for (let i = 0; i < 20; i += 1) {
    applyCareerDrift(state, 3, true, { company: { salary: 2, skill: 3, rep: 1, burnout: 0, autonomy: 0, politics: 0, layoffs: 0 }, role: { skill: 2 } })
  }
  assert.ok(state.skill <= ROUTINE_CAP + 0.5, `la rutina llegó a ${state.skill}`)
})

test('el burnout al tope fuerza una licencia', () => {
  const state = baseState({ burnout: 100, age: 40, year: 10 })
  const note = resolveBurnout(state, 3)
  assert.match(note, /licencia/)
  assert.equal(state.burnout, 55)
  assert.equal(state.age, 43)
})

test('nadie llega a 100 de skill por inercia', () => {
  const runs = Array.from({ length: 300 }, () => playRun({ strategy: 'safe' }))
  const maxed = runs.filter((r) => r.state.skill >= 100).length
  assert.ok(maxed / runs.length < 0.05, `${maxed} de 300 terminaron en 100`)
  const medianSkill = runs.map((r) => r.state.skill).sort((a, b) => a - b)[150]
  assert.ok(medianSkill > 45 && medianSkill < 95, `mediana de skill fuera de rango: ${medianSkill}`)
})

test('elegir bien rinde más que elegir cualquier cosa', () => {
  const median = (list) => list.map((r) => r.state.skill).sort((a, b) => a - b)[Math.floor(list.length / 2)]
  const safe = median(Array.from({ length: 200 }, () => playRun({ strategy: 'safe' })))
  const risky = median(Array.from({ length: 200 }, () => playRun({ strategy: 'risky' })))
  assert.ok(safe > risky + 10, `prudente ${safe} vs arriesgado ${risky}`)
})

test('dos carreras seguidas no dan la misma historia', () => {
  const a = playRun({ strategy: 'mixed' })
  const b = playRun({ strategy: 'mixed' })
  assert.notEqual(a.seed, b.seed)
  assert.notDeepEqual(a.track.skillSeries, b.track.skillSeries)
})
