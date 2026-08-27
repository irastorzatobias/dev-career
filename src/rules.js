import { events, roleEvents, acidDecision, acidByEvent, experienceProfiles } from './content.js'

export const ranks = ['Junior', 'Semi senior', 'Senior', 'Staff / Principal']

export const neutralKeys = new Set(['burnout', 'debt', 'politics', 'layoffs', 'layoffRisk', 'incidents'])

export function stageKey(level) {
  return level === 1 ? 'small' : level === 2 ? 'growth' : 'large'
}

export function careerYears(state) {
  return (state.careerBase || 0) + state.year
}

export function experienceTitle(state) {
  const earned = state.skill >= 88 && state.rep >= 75 ? 3 : state.skill >= 74 && state.rep >= 62 ? 2 : state.skill >= 60 ? 1 : 0
  const floor = experienceProfiles[state.identity?.experience]?.rank ?? 0
  return ranks[Math.max(earned, floor)]
}


// Segmentación por rol de los eventos base: solo se restringe cuando la señal es
// inequívoca. Un evento de CSS en Safari no le llega a alguien de Data.
const ROLE_SIGNALS = [
  { roles: ['Frontend', 'Full stack'], re: /\bCSS\b|Safari|navegador|viewport|responsive|pixel|bot[óo]n|\bUI\b|z-index|render(iza|iz[óo])|componente|bundle|autocomplete|dise[ñn]o visual|design system|\bDOM\b|mobile|pantalla/i },
  { roles: ['Backend', 'Full stack'], re: /VARCHAR|TRUNCATE|FLUSHALL|\bJOIN\b|\bSQL\b|[íi]ndice|\bquery\b|base de datos|migraci[óo]n de (base|tabla)|endpoint|\bAPI\b|transacci[óo]n|deadlock|cola de mensajes|\bDLQ\b|rate limit|\bcron\b|\bBEGIN\b/i },
  { roles: ['Data / AI'], re: /\bmodelo\b|dataset|entrenar|entrenamiento|inferencia|embedding|notebook|\bML\b|machine learning|feature store|etiquetad|sesgo|prejuicios|data ?lake|\bETL\b/i },
  { roles: ['DevOps', 'Backend'], re: /terraform|kubernetes|\bk8s\b|cluster|minReplicas|\bDNS\b|certificad|infraestructura|cuota (de|del) (logs|proveedor|cloud)|factura cloud|bucket|on-?call|staging|registry|\bIAM\b/i },
]

export function eventRoles(event) {
  if (event.roles) return event.roles
  const hay = `${event.title} ${event.copy}`
  const hits = ROLE_SIGNALS.filter((signal) => signal.re.test(hay))
  // Dos señales distintas = el evento cruza especialidades: queda universal.
  return hits.length === 1 ? hits[0].roles : null
}

export function eligibleEvents(state) {
  const size = stageKey(state.company.level)
  const years = careerYears(state)
  return [...events, ...roleEvents].filter((event) => {
    const roles = eventRoles(event)
    const roleOk = !roles || roles.includes(state.identity.specialty)
    const sizeOk = !event.sizes || event.sizes.includes(size)
    const minOk = event.minYear == null || years >= event.minYear
    const maxOk = event.maxYear == null || years <= event.maxYear
    return roleOk && sizeOk && minOk && maxOk
  })
}

// Clasificación de eventos por dominio narrativo: prefijo de familia autoral
// primero (más confiable), keywords sobre título+copy después.
const TECH = /^(ga|gk|gf|gs|gd|go)/
const LATE = /^lc/
const GREY = /^gb/
const INCIDENT = /ca[íi]d[ao]|incidente|se cae|se cay|503|500\b|explot|downtime|se rompi|borr[óo]|perdi[óo]|filtr|leak|expuest|credencial|secreto|contrase[ñn]a|tarjeta|corrupt|duplic|cobr[óo] de m[áa]s|OOM|deadlock|timeout|rollback|on-?call|alerta|en llamas|fuego|[234] AM|urgente|admin|PII|dej[óo] de/i
const LIFE = /espalda|terapia|sab[áa]tico|vacacion|hijo|reci[ée]n nacido|familia|tu viejo|cuerpo|dormir|cansancio|semana de cuatro d[íi]as|cuatro d[íi]as por elecci|jubilaci|salud|burnout|se enferma|guardia del finde/i
const MARKET = /oferta|contraoferta|sueldo|salario|equity|freelance|renunc|layoff|recorte|te echa|mercado|fundar|startup|certificar|bootcamp|conferencia|framework qued[óo]|leetcode|entrevist|CV\b/i
const POWER = /jefe|manager|director|\bCTO\b|reorg|sindicato|comit[ée]|reuni[óo]n|\bpuesto\b|organigrama|bajar a alguien|promoci/i
const HIRING = /entrevist|candidat|\bCV\b|curr[ií]cul|take-?home|contrataci|vacante|reclut|\breferencia\b|leetcode|postul/i
const DELIVERY = /sprint|deadline|plazo|entrega|feature|lanzamiento|launch|release|demo|producto pide|product manager|\bPM\b|estimaci|roadmap|ship|salir a producci|fecha de/i
const TEAM = /compa[ñn]er|equipo|junior|colega|retro|review|daily|mentor|insulto|chusm|gossip|alumno|pibe/i

export function eventCategory(event) {
  if (event.cat) return event.cat
  const key = event.options[0][0]
  const hay = `${event.title} ${event.copy}`
  if (TECH.test(key)) return INCIDENT.test(hay) ? 'incident' : DELIVERY.test(hay) ? 'delivery' : 'craft'
  if (LATE.test(key)) return LIFE.test(hay) ? 'life' : MARKET.test(hay) ? 'market' : TEAM.test(hay) ? 'team' : 'power'
  if (GREY.test(key)) return HIRING.test(hay) ? 'hiring' : TEAM.test(hay) ? 'team' : 'power'
  if (HIRING.test(hay)) return 'hiring'
  if (LIFE.test(hay)) return 'life'
  if (MARKET.test(hay)) return 'market'
  if (POWER.test(hay)) return 'power'
  if (TEAM.test(hay)) return 'team'
  if (INCIDENT.test(hay)) return 'incident'
  return DELIVERY.test(hay) ? 'delivery' : 'craft'
}

export function riskWeight(effect) {
  return Object.entries(effect).reduce((total, [key, value]) => {
    if (key === 'incidentRisk') return total + value / 2
    if (key === 'fired') return total + 25
    if (key === 'incidents' || key === 'company') return total
    // Un costo puede venir con signo positivo: burnout, deuda, exposición.
    if (neutralKeys.has(key)) return value > 0 ? total + value * 0.6 : total
    return value < 0 ? total - value : total
  }, 0)
}

export function acidLine(event, option) {
  return acidByEvent[`${event.title}:${option[0]}`] || acidDecision[option[0]] || 'el dashboard tomó nota'
}

export function decisionLine(event, option) {
  return `${option[2]} · ${acidLine(event, option)}`
}
