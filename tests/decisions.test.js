import test from 'node:test'
import assert from 'node:assert/strict'
import { events, roleEvents, outcomeDetails, acidDecision, acidByEvent, experienceProfiles } from '../src/content.js'
import { eligibleEvents, riskWeight, experienceTitle, ranks, stageKey } from '../src/rules.js'

const allEvents = [...events, ...roleEvents]
const specialties = ['Frontend', 'Backend', 'Full stack', 'Data / AI', 'DevOps']
const levels = [1, 2, 3]
const numericKeys = ['skill', 'quality', 'rep', 'salary', 'burnout', 'trust', 'autonomy', 'politics', 'resilience', 'marketability', 'layoffs', 'layoffRisk', 'debt', 'shipped', 'incidents']
const specialKeys = ['company', 'fired', 'incidentRisk']

function makeState({ specialty = 'Frontend', experience = 'junior', level = 1, year = 0, skill = 48, rep = 35 } = {}) {
  return {
    identity: { specialty, experience },
    company: { level },
    careerBase: experienceProfiles[experience].years,
    year,
    skill,
    rep,
  }
}

test('cada opción tiene [key, label, hint, effects]', () => {
  for (const event of allEvents) {
    assert.ok(event.options.length >= 2, `${event.title} necesita al menos 2 opciones`)
    for (const option of event.options) {
      assert.equal(option.length, 4, `${event.title}:${option[0]} mal formada`)
      const [key, label, hint, effect] = option
      assert.match(key, /^[a-z0-9]+$/, `key inválida en ${event.title}`)
      assert.ok(label.length > 3 && hint.length > 3, `${event.title}:${key} sin copy`)
      assert.equal(typeof effect, 'object', `${event.title}:${key} sin efectos`)
      assert.ok(Object.keys(effect).length > 0, `${event.title}:${key} sin efectos`)
    }
  }
})

test('los efectos solo tocan métricas que existen en el estado', () => {
  for (const event of allEvents) {
    for (const [key, , , effect] of event.options) {
      for (const metric of Object.keys(effect)) {
        assert.ok(
          numericKeys.includes(metric) || specialKeys.includes(metric),
          `${event.title}:${key} usa métrica inexistente "${metric}"`,
        )
      }
    }
  }
})

test('no hay títulos duplicados ni keys repetidas dentro de un evento', () => {
  const titles = allEvents.map((e) => e.title)
  assert.equal(new Set(titles).size, titles.length, 'hay títulos de evento duplicados')
  for (const event of allEvents) {
    const keys = event.options.map((o) => o[0])
    assert.equal(new Set(keys).size, keys.length, `${event.title} repite keys de opción`)
  }
})

test('toda opción tiene línea ácida propia (nunca cae al fallback)', () => {
  for (const event of allEvents) {
    for (const [key] of event.options) {
      const has = Boolean(acidByEvent[`${event.title}:${key}`] || acidDecision[key])
      assert.ok(has, `falta línea ácida para ${event.title}:${key}`)
    }
  }
})

test('outcomeDetails apunta a decisiones que existen', () => {
  for (const compound of Object.keys(outcomeDetails)) {
    const index = compound.lastIndexOf(':')
    const title = compound.slice(0, index)
    const key = compound.slice(index + 1)
    const event = allEvents.find((e) => e.title === title)
    assert.ok(event, `outcomeDetails apunta a un evento inexistente: ${title}`)
    assert.ok(event.options.some((o) => o[0] === key), `outcomeDetails apunta a una opción inexistente: ${compound}`)
  }
})

test('cada perfil tiene decisiones disponibles todos los años', () => {
  for (const specialty of specialties) {
    for (const experience of Object.keys(experienceProfiles)) {
      for (const level of levels) {
        for (let year = 0; year <= 36; year += 1) {
          const pool = eligibleEvents(makeState({ specialty, experience, level, year }))
          assert.ok(pool.length >= 6, `${specialty}/${experience}/${stageKey(level)}/año ${year}: solo ${pool.length} decisiones`)
        }
      }
    }
  }
})

test('cada evento es alcanzable por algún perfil', () => {
  const reachable = new Set()
  for (const specialty of specialties) {
    for (const experience of Object.keys(experienceProfiles)) {
      for (const level of levels) {
        for (let year = 0; year <= 36; year += 1) {
          for (const event of eligibleEvents(makeState({ specialty, experience, level, year }))) reachable.add(event.title)
        }
      }
    }
  }
  for (const event of allEvents) assert.ok(reachable.has(event.title), `${event.title} es inalcanzable`)
})

test('ninguna decisión es gratis: toda opción tiene upside y costo', () => {
  const exempt = new Set(['Frontend o backend'])
  for (const event of allEvents) {
    if (exempt.has(event.title)) continue
    const scored = event.options.map(([key, , , effect]) => ({
      key,
      up: Object.entries(effect).some(([m, v]) => v === true || (typeof v === 'number' && v > 0 && m !== 'burnout' && m !== 'debt' && m !== 'incidentRisk' && m !== 'layoffRisk' && m !== 'incidents')),
      down: Object.entries(effect).some(([m, v]) => v === true || (typeof v === 'number' && (v < 0 || (v > 0 && ['burnout', 'debt', 'incidentRisk', 'layoffRisk', 'incidents', 'layoffs'].includes(m))))),
    }))
    assert.ok(scored.some((o) => o.up), `${event.title} no tiene ninguna opción con upside`)
    assert.ok(scored.some((o) => o.down), `${event.title} no tiene ninguna opción con costo`)
  }
})

test('riskWeight no castiga política ni burnout, y sí el despido', () => {
  assert.equal(riskWeight({ skill: 5, rep: 3 }), 0)
  assert.equal(riskWeight({ rep: 8, politics: -6, burnout: 4, debt: 3 }), 0)
  assert.equal(riskWeight({ quality: -8, incidentRisk: 20 }), 18)
  assert.ok(riskWeight({ fired: true }) >= 25)
})

test('las decisiones arriesgadas pueden tener giro de suerte y las prudentes backfire', () => {
  const risky = []
  const prudent = []
  for (const event of allEvents) {
    for (const option of event.options) {
      const risk = riskWeight(option[3])
      if (risk >= 12) risky.push(`${event.title}:${option[0]}`)
      else prudent.push(`${event.title}:${option[0]}`)
    }
  }
  assert.ok(risky.length >= 20, `pocas decisiones arriesgadas: ${risky.length}`)
  assert.ok(prudent.length >= 20, `pocas decisiones prudentes: ${prudent.length}`)
})

test('el rango nunca baja del nivel elegido al empezar', () => {
  for (const [experience, profile] of Object.entries(experienceProfiles)) {
    const title = experienceTitle(makeState({ experience, skill: 10, rep: 10 }))
    assert.equal(title, ranks[profile.rank], `${experience} debería arrancar como ${ranks[profile.rank]}`)
  }
  const promoted = experienceTitle(makeState({ experience: 'junior', skill: 90, rep: 80 }))
  assert.equal(promoted, 'Staff / Principal')
})

test('una carrera completa no repite decisiones mientras queden sin ver', () => {
  const pool = eligibleEvents(makeState({ specialty: 'Backend', experience: 'junior', level: 2, year: 4 }))
  const seen = []
  for (let i = 0; i < pool.length; i += 1) {
    const unseen = pool.filter((event) => !seen.includes(event.title))
    assert.ok(unseen.length > 0, `se agotaron las decisiones en el turno ${i}`)
    seen.push(unseen[0].title)
  }
  assert.equal(new Set(seen).size, pool.length)
})

test('el pool cubre una carrera larga sin reciclar (6 decisiones por partida)', () => {
  for (const specialty of specialties) {
    for (const experience of Object.keys(experienceProfiles)) {
      const pool = eligibleEvents(makeState({ specialty, experience, level: 1, year: 0 }))
      assert.ok(pool.length >= 10, `${specialty}/${experience} arranca con solo ${pool.length} decisiones`)
    }
  }
})
