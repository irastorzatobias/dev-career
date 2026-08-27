// Motor de resolución. Sin DOM y sin estado global: la misma función que corre
// el juego es la que corren los tests y las simulaciones.
import { riskWeight, neutralKeys } from './rules.js'

export const clamp = (n) => Math.max(0, Math.min(100, n))
export const clampMin = (n, min = 0) => Math.max(min, n)

// La media no se sostiene sola: sin calidad ni reputación que la respalden, se cae.
export function skillCeiling(state) {
  return clamp(52 + state.quality * 0.28 + state.rep * 0.22)
}

// Techo de lo que la rutina te enseña. De acá para arriba se sube arriesgando.
export const ROUTINE_CAP = 70

// Cada decisión se juega en un eje distinto: la opción dice qué stats mueve y
// esos mismos stats son los que deciden si te sale. Ningún stat es decorativo.
const AXES = {
  tech: { keys: ['quality', 'skill', 'debt'], weigh: (s) => (s.skill - 50) * 0.42 + (s.quality - 50) * 0.3 },
  social: { keys: ['rep', 'trust'], weigh: (s) => (s.rep - 50) * 0.3 + (s.trust - 50) * 0.28 + (s.politics - 50) * 0.1 },
  power: { keys: ['politics', 'autonomy'], weigh: (s) => (s.politics - 50) * 0.26 + (s.autonomy - 50) * 0.24 + (s.rep - 50) * 0.14 },
  market: { keys: ['salary', 'marketability', 'company'], weigh: (s) => (s.marketability - 50) * 0.32 + (s.rep - 50) * 0.16 + (s.salary - 45) * 0.12 },
  endurance: { keys: ['burnout', 'resilience'], weigh: (s) => (s.resilience - 50) * 0.34 + (50 - s.burnout) * 0.24 },
}

export function decisionAxis(effect) {
  let best = 'tech'
  let bestWeight = -1
  for (const [name, axis] of Object.entries(AXES)) {
    const weight = axis.keys.reduce((total, key) => total + Math.abs(effect[key] || 0), 0)
    if (weight > bestWeight) { bestWeight = weight; best = name }
  }
  return best
}

export function successChance(state, option) {
  const risk = riskWeight(option[3])
  const axis = AXES[decisionAxis(option[3])]
  const base = 58
    + axis.weigh(state)
    + (state.skill - 50) * 0.1
    - risk * (1.15 - Math.min(state.skill, 100) / 220)
    - Math.max(0, state.burnout - 60) * (0.5 - Math.min(state.resilience, 100) / 400)
    - Math.max(0, 40 - state.trust) * 0.2
    - Math.max(0, state.debt - 4) * 0.6
    + Math.max(0, state.autonomy - 70) * 0.08
  return Math.max(8, Math.min(94, Math.round(base)))
}

// Rendimientos decrecientes: subir de 90 a 95 cuesta mucho más que de 40 a 45.
const softCapped = new Set(['skill', 'quality', 'rep', 'trust', 'marketability', 'autonomy', 'resilience'])

export function gainAfterFriction(state, key, value, rng) {
  if (value <= 0 || !softCapped.has(key)) return value
  const scaled = value * (1 - state[key] / 120)
  return scaled < 1 ? (rng.chance(scaled * 100) ? 1 : 0) : Math.round(scaled)
}

export function applyEffect(state, effect, rng, hooks = {}) {
  for (const [key, value] of Object.entries(effect)) {
    if (key === 'company') {
      hooks.onCompany?.(value)
      continue
    }
    if (key === 'fired' && value) {
      state.pendingStatus = 'Despedido'
      continue
    }
    if (key === 'incidentRisk') {
      // Calidad alta es un colchón real: los incidentes dejan de ser rutina.
      const shielded = value * (state.quality >= 90 ? 0.5 : state.quality >= 75 ? 0.75 : 1)
      if (rng.chance(shielded)) state.incidents += 1
      continue
    }
    if (key in state && typeof state[key] === 'number') {
      const applied = gainAfterFriction(state, key, value, rng)
      state[key] = key === 'salary' ? clampMin(state[key] + applied, 12) : clamp(state[key] + applied)
    }
  }
}

// La misma decisión rinde distinto según quién la toma y cuánto se jugó.
export function scaleEffect(state, effect, ok, risk = 0) {
  const gainMult = ok ? 1 + (state.skill - 50) / 260 + risk / 45 : 0
  const costMult = ok ? 0.45 : 1 + Math.max(0, state.burnout - 50) / 140
  const scaled = {}
  for (const [key, value] of Object.entries(effect)) {
    if (key === 'fired') { if (!ok) scaled.fired = value; continue }
    if (key === 'company') { scaled.company = value; continue }
    // El incidente ocurrió o no ocurrió: no es costo ni ganancia, es un hecho.
    if (key === 'incidents') { scaled.incidents = value; continue }
    if (key === 'incidentRisk') { scaled.incidentRisk = ok ? 0 : value + 12; continue }
    const isCost = neutralKeys.has(key) ? value > 0 : value < 0
    scaled[key] = Math.round(value * (isCost ? costMult : gainMult))
  }
  return scaled
}

export function resolveOutcome(state, option, rng, hooks = {}) {
  const chanceOk = successChance(state, option)
  const roll = rng.int(100)
  const ok = roll < chanceOk
  const surprising = ok ? chanceOk < 35 : chanceOk > 72
  const risk = riskWeight(option[3])
  const skillBefore = state.skill

  applyEffect(state, scaleEffect(state, option[3], ok, risk), rng, hooks)

  if (ok) {
    // Salir bien de algo prudente también descansa.
    if (risk < 12) state.burnout = clamp(state.burnout - 2)
  } else {
    // Fracasar cuesta aunque la opción no lo dijera.
    state.rep = clamp(state.rep - (1 + Math.round(risk / 10)))
    state.quality = clamp(state.quality - (1 + Math.round(risk / 12)))
    state.burnout = clamp(state.burnout + 3)
  }

  // La práctica sube la media; el fracaso y el desgaste la bajan.
  state.skill = clamp(state.skill + (ok ? 1 + Math.round(risk / 6) : -2))
  const ceiling = skillCeiling(state)
  if (state.skill > ceiling) state.skill = clamp(state.skill - Math.ceil((state.skill - ceiling) / 2))

  let rescued = false
  if (!ok && state.pendingStatus !== 'Despedido' && risk >= 20 && rng.chance(18)) {
    state.pendingStatus = 'Despedido'
  }
  if (ok && state.pendingStatus === 'Despedido' && rng.chance(40)) {
    state.pendingStatus = null
    rescued = true
  }

  return {
    ok,
    rescued,
    risk,
    chance: chanceOk,
    roll,
    surprising,
    skillDelta: Math.round(state.skill - skillBefore),
    tone: ok ? (surprising ? 'jackpot' : 'win') : (surprising ? 'backfire' : 'loss'),
  }
}

export function applyCareerDrift(state, step, ok, { company, role }) {
  const ceiling = skillCeiling(state)
  const routineCap = Math.min(ceiling, ROUTINE_CAP)
  const rust = state.burnout > 70 ? (state.burnout - 70) / 14 : 0
  const practice = ok
    ? Math.min(company.skill * step * 0.35 + (role.skill || 0) * step * 0.2, Math.max(0, routineCap - state.skill))
    : 0
  state.skill = clamp(state.skill + practice - rust * step)
  state.salary = clampMin(state.salary + company.salary * step, 12)
  state.rep = clamp(state.rep + company.rep * step / 2)
  state.burnout = clamp(state.burnout + company.burnout * step * 0.6)
  state.autonomy = clamp(state.autonomy + company.autonomy * step)
  state.politics = clamp(state.politics + company.politics * step)
  state.layoffs = Math.min(60, clamp(state.layoffs + company.layoffs * step))
  if (role.quality) state.quality = clamp(state.quality + role.quality * step / 2)
  if (role.marketability) state.marketability = clamp(state.marketability + role.marketability * step)
  if (role.autonomy) state.autonomy = clamp(state.autonomy + role.autonomy * step)
  if (role.burnout) state.burnout = clamp(state.burnout + role.burnout * step)
  if (role.resilience) state.resilience = clamp(state.resilience + role.resilience * step / 2)
  if (state.debt > 0) {
    state.quality = clamp(state.quality - Math.ceil(state.debt / 4))
    state.burnout = clamp(state.burnout + Math.ceil(state.debt / 5))
  }
  if (state.trust > 70) state.rep = clamp(state.rep + 2)
  if (state.burnout > 80) state.quality = clamp(state.quality - 2)
  if (state.skill >= 95) {
    // Con la media al tope el mercado te busca a vos.
    state.marketability = clamp(state.marketability + 2)
    state.salary = clampMin(state.salary + step, 12)
  }
  if (state.autonomy < 35) state.burnout = clamp(state.burnout + 2)
  if (state.incidents > state.shipped + 1) state.rep = clamp(state.rep - 2)
}

// El burnout al tope no es un número decorativo: te saca de la cancha.
export function resolveBurnout(state, step) {
  if (state.burnout < 100) return ''
  state.burnout = clamp(state.burnout - 45)
  state.rep = clamp(state.rep - 6)
  state.quality = clamp(state.quality - 5)
  state.skill = clamp(state.skill - 4)
  state.salary = clampMin(state.salary - 3, 12)
  state.layoffRisk = clamp(state.layoffRisk + 10)
  state.age += step
  state.year += step
  return 'Tu cuerpo pidió la licencia que vos no pediste: te tomaste un año entero afuera.'
}
