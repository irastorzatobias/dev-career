import { experienceProfiles } from '../src/content.js'
import { eligibleEvents, riskWeight, decisionLine, stageKey } from '../src/rules.js'

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')))
const specialty = args.role || 'Frontend'
const experience = args.exp || 'junior'
const level = Number(args.level || 1)
const year = Number(args.year ?? 0)

const state = {
  identity: { specialty, experience },
  company: { level },
  careerBase: experienceProfiles[experience].years,
  year,
  skill: Number(args.skill || 50),
  rep: Number(args.rep || 40),
}

const pool = eligibleEvents(state)
console.log(`\n${specialty} · ${experience} · empresa ${stageKey(level)} · año ${year} (carrera ${state.careerBase + year}) → ${pool.length} decisiones\n`)
for (const event of pool) {
  console.log(`▸ ${event.title}`)
  for (const option of event.options) {
    const risk = riskWeight(option[3])
    console.log(`   [${risk >= 12 ? 'RIESGO' : 'PRUDEN'}:${String(Math.round(risk)).padStart(2)}] ${option[1]} — ${decisionLine(event, option)}`)
  }
  console.log('')
}
