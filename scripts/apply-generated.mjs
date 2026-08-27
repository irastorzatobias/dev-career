import { readFileSync, writeFileSync } from 'node:fs'
import { loadBlock, validate } from './merge-generated.mjs'

const files = process.argv.slice(2)
const base = []
const role = []
for (const file of files) {
  const { out, problems } = validate(loadBlock(file), file.split('/').pop())
  problems.forEach((p) => console.log('✗', p))
  for (const event of out) (event.roles ? role : base).push(event)
}

function serialize(event) {
  const parts = []
  if (event.roles) parts.push(`roles: ${JSON.stringify(event.roles).replace(/"/g, "'")}`)
  parts.push(`sizes: ${JSON.stringify(event.sizes).replace(/"/g, "'")}`)
  if (event.minYear != null) parts.push(`minYear: ${event.minYear}`)
  if (event.maxYear != null) parts.push(`maxYear: ${event.maxYear}`)
  parts.push(`title: '${event.title.replace(/'/g, "\\'")}'`)
  parts.push(`copy: '${event.copy.replace(/'/g, "\\'")}'`)
  const opts = event.options.map(([k, l, h, e]) => `['${k}', '${l.replace(/'/g, "\\'")}', '${h.replace(/'/g, "\\'")}', { ${Object.entries(e).map(([m, v]) => `${m}: ${v}`).join(', ')} }]`).join(', ')
  parts.push(`options: [${opts}]`)
  return `  { ${parts.join(', ')} },`
}

const path = new URL('../src/content.js', import.meta.url).pathname
let src = readFileSync(path, 'utf8')
function inject(name, list) {
  if (!list.length) return
  const start = src.indexOf(`export const ${name} = [`)
  const end = src.indexOf('\n]\n', start)
  src = src.slice(0, end + 1) + list.map(serialize).join('\n') + '\n' + src.slice(end + 1)
}
inject('events', base)
inject('roleEvents', role)
writeFileSync(path, src)
console.log(`agregados: ${base.length} base + ${role.length} de rol`)
