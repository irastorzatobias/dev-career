// Simula carreras completas con el MISMO motor que corre el juego.
// Uso: node scripts/simulate.mjs [estrategia] [corridas]
//   estrategias: safe | risky | smart | random | mixed (default)
import { companies, experienceProfiles } from '../src/content.js'
import { eligibleEvents, riskWeight, careerYears } from '../src/rules.js'
import { createRng, randomSeed, seedToTag } from '../src/rng.js'
import { resolveOutcome, applyCareerDrift, resolveBurnout, successChance, clamp, clampMin } from '../src/engine.js'

const companyDynamics = (company) => ({
  1: { salary: 2, skill: 3, rep: 1, burnout: 2, autonomy: 4, politics: -1, layoffs: 2 },
  2: { salary: 3, skill: 2, rep: 2, burnout: 2, autonomy: 1, politics: 1, layoffs: 4 },
  3: { salary: 4, skill: 1, rep: 2, burnout: 3, autonomy: -2, politics: 3, layoffs: 7 },
}[company.level])

const roleProgression = (role) => {
  if (role === 'Frontend') return { skill: 1, quality: 1 }
  if (role === 'Backend') return { skill: 1, quality: 1, marketability: 1 }
  if (role === 'Full stack') return { skill: 1, burnout: 1, autonomy: 1 }
  if (role === 'Data / AI') return { skill: 2, politics: 1 }
  return { skill: 1, quality: 1, resilience: 1 }
}

const SPECIALTIES = ['Frontend', 'Backend', 'Full stack', 'Data / AI', 'DevOps']
const EXPERIENCES = ['junior', 'semi', 'senior']

export function playRun({ strategy = 'random', step = 3, seedWords } = {}) {
  const words = seedWords || randomSeed()
  const rng = createRng(words)
  const experience = rng.pick(EXPERIENCES)
  const profile = experienceProfiles[experience]
  const retirementAge = 54 + rng.int(13)

  const state = {
    identity: { specialty: rng.pick(SPECIALTIES), experience },
    company: rng.pick(companies),
    age: profile.age,
    careerBase: profile.years,
    retirementAge,
    year: 0,
    maxYears: retirementAge - profile.age,
    skill: profile.skill,
    quality: profile.quality,
    rep: profile.rep,
    salary: profile.salary,
    burnout: profile.burnout,
    trust: profile.trust,
    autonomy: profile.autonomy,
    politics: profile.politics,
    resilience: profile.resilience,
    marketability: profile.marketability,
    layoffs: 0,
    layoffRisk: 0,
    debt: 0,
    shipped: 0,
    incidents: 0,
    pendingStatus: null,
    pendingCompany: null,
  }

  const track = { wins: 0, losses: 0, collapses: 0, fired: 0, skillSeries: [], decisions: 0 }
  const seen = []

  while (state.year < state.maxYears && track.decisions < 60) {
    const pool = eligibleEvents(state).filter((e) => !seen.includes(e.title))
    const event = rng.pick(pool.length ? pool : eligibleEvents(state))
    seen.push(event.title)

    const sorted = [...event.options].sort((a, b) => riskWeight(a[3]) - riskWeight(b[3]))
    const bold = sorted[sorted.length - 1]
    const option = strategy === 'safe' ? sorted[0]
      : strategy === 'risky' ? bold
      : strategy === 'smart' ? (successChance(state, bold) >= 60 ? bold : sorted[0])
      : strategy === 'mixed' ? (rng.chance(50) ? sorted[0] : bold)
      : rng.pick(event.options)

    const outcome = resolveOutcome(state, option, rng)
    outcome.ok ? (track.wins += 1) : (track.losses += 1)
    if (state.pendingStatus === 'Despedido') { track.fired += 1; state.pendingStatus = null }

    applyCareerDrift(state, step, outcome.ok, { company: companyDynamics(state.company), role: roleProgression(state.identity.specialty) })
    if (resolveBurnout(state, step)) track.collapses += 1

    state.year += step
    state.age += step
    track.decisions += 1
    track.skillSeries.push(Math.round(state.skill))
  }

  return { state, track, seed: seedToTag(words), careerYears: careerYears(state) }
}

function report(label, runs) {
  const q = (arr, p) => arr.slice().sort((a, b) => a - b)[Math.min(arr.length - 1, Math.floor(arr.length * p))]
  const num = (key) => runs.map((r) => Math.round(r.state[key]))
  const skills = num('skill')
  const winRate = runs.map((r) => r.track.wins / Math.max(1, r.track.wins + r.track.losses))
  const peaks = runs.map((r) => Math.max(...r.track.skillSeries))
  const stalls = runs.filter((r) => {
    const s = r.track.skillSeries
    return s.length > 6 && Math.max(...s.slice(-5)) - Math.min(...s.slice(-5)) <= 3
  }).length
  const line = (name, arr, extra = '') =>
    `  ${name.padEnd(11)} p10 ${String(q(arr, 0.1)).padStart(3)} · p50 ${String(q(arr, 0.5)).padStart(3)} · p90 ${String(q(arr, 0.9)).padStart(3)}${extra}`

  console.log(`\n== ${label} (${runs.length} carreras)`)
  console.log(line('skill final', skills, `  | =100: ${skills.filter((x) => x >= 100).length} · <50: ${skills.filter((x) => x < 50).length}`))
  console.log(line('pico skill', peaks, `  | tocaron 100: ${peaks.filter((x) => x >= 100).length}`))
  console.log(line('calidad', num('quality')))
  console.log(line('reputación', num('rep')))
  console.log(line('burnout', num('burnout')))
  console.log(line('salario', num('salary')))
  console.log(`  éxito       p10 ${q(winRate, 0.1).toFixed(2)} · p50 ${q(winRate, 0.5).toFixed(2)} · p90 ${q(winRate, 0.9).toFixed(2)}`)
  console.log(`  colapsos ${(runs.reduce((a, r) => a + r.track.collapses, 0) / runs.length).toFixed(2)}/carrera · despidos ${(runs.reduce((a, r) => a + r.track.fired, 0) / runs.length).toFixed(2)} · carreras que se estancan al final: ${stalls}`)
}

if (process.argv[1]?.endsWith('simulate.mjs')) {
  const strategy = process.argv[2] || 'mixed'
  const total = Number(process.argv[3] || 500)
  const strategies = strategy === 'all' ? ['safe', 'smart', 'mixed', 'risky', 'random'] : [strategy]
  for (const s of strategies) {
    const runs = Array.from({ length: total }, () => playRun({ strategy: s }))
    report(s, runs)
  }
}
