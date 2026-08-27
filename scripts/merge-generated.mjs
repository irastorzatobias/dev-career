import { readFileSync, existsSync } from 'node:fs'
import { events, roleEvents, acidDecision, acidByEvent } from '../src/content.js'

const numeric = ['skill', 'quality', 'rep', 'salary', 'burnout', 'trust', 'autonomy', 'politics', 'resilience', 'marketability', 'layoffs', 'layoffRisk', 'debt', 'shipped', 'incidents', 'incidentRisk']
const special = ['company', 'fired']
const existingTitles = new Set([...events, ...roleEvents].map((e) => e.title))
const existingKeys = new Set([...events, ...roleEvents].flatMap((e) => e.options.map((o) => o[0])))

export function loadBlock(path) {
  let raw = readFileSync(path, 'utf8').trim()
  if (/\bconst\b/.test(raw)) raw = raw.slice(raw.indexOf('[') + 1, raw.lastIndexOf(']'))
  raw = raw.trim().replace(/,$/, '')
  return eval(`[${raw}]`)
}

export function validate(list, label) {
  const problems = []
  const seenKeys = new Set()
  const out = []
  for (const event of list) {
    const errs = []
    if (!event.title || existingTitles.has(event.title)) errs.push('título repetido o vacío')
    if (!Array.isArray(event.sizes) || !event.sizes.length) errs.push('sin sizes')
    if (!Array.isArray(event.options) || event.options.length !== 2) errs.push('no tiene 2 opciones')
    for (const option of event.options || []) {
      if (!Array.isArray(option) || option.length !== 4) { errs.push('opción mal formada'); continue }
      const [key, lab, hint, effect] = option
      if (!/^[a-z0-9]+$/.test(key)) errs.push(`key inválida ${key}`)
      if (existingKeys.has(key) || seenKeys.has(key)) errs.push(`key duplicada ${key}`)
      seenKeys.add(key)
      if (!lab || !hint) errs.push(`copy vacío en ${key}`)
      for (const [metric, value] of Object.entries(effect || {})) {
        if (!numeric.includes(metric) && !special.includes(metric)) errs.push(`métrica inválida ${metric}`)
        if (numeric.includes(metric) && (typeof value !== 'number' || Math.abs(value) > 35)) errs.push(`valor fuera de rango ${metric}:${value}`)
      }
    }
    if (errs.length) problems.push(`${label} · ${event.title}: ${errs.join(', ')}`)
    else { out.push(event); existingTitles.add(event.title) }
  }
  return { out, problems }
}

if (process.argv[1]?.endsWith('merge-generated.mjs') && process.argv[2]) {
  const files = process.argv.slice(2).filter(existsSync)
  let ok = 0
  for (const file of files) {
    const { out, problems } = validate(loadBlock(file), file.split('/').pop())
    ok += out.length
    problems.forEach((p) => console.log('✗', p))
    console.log(`${file.split('/').pop()}: ${out.length} válidos, ${problems.length} rechazados`)
  }
  console.log('total válidos:', ok)
}
