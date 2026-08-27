// Final de carrera: arquetipo (stat dominante relativo) + rango de skill + modificadores.
// ~35 piezas de texto → miles de cierres distintos sin escribir una celda por combinación.

const ARCHETYPES = [
  {
    id: 'fixer', label: 'El que arregla',
    score: (s) => s.z.skill * 1.1 + s.z.quality,
    title: 'la persona que destraba lo que nadie quiere tocar',
    body: 'Tu nombre aparecía en los canales de incidente antes que en los de promoción. Arreglaste sistemas que otros abandonaron y eso te dio un tipo de poder que no figura en ningún organigrama.',
  },
  {
    id: 'shipper', label: 'La máquina de entregar',
    score: (s) => s.z.rep + Math.min(s.shipped, 12) / 10 - s.z.quality * 0.6,
    title: 'el que siempre entregaba',
    body: 'Entregaste más que nadie y más rápido que nadie. Algunas de esas features todavía funcionan; otras las arregló gente que nunca supo tu nombre.',
  },
  {
    id: 'politician', label: 'El operador',
    score: (s) => s.z.politics * 1.2 + s.z.salary * 0.6 - s.z.trust,
    title: 'el que entendió que la carrera se juega en las reuniones',
    body: 'Aprendiste temprano que el mérito sin contexto es un ticket sin asignar. Subiste leyendo la sala. Los que te quedaron abajo tienen otra versión del mismo relato.',
  },
  {
    id: 'craftsman', label: 'El obsesivo',
    score: (s) => s.z.quality * 1.3 - Math.min(s.incidents, 8) / 6 - s.z.politics * 0.5,
    title: 'el que no dejaba pasar nada roto',
    body: 'Peleaste por tests que nadie iba a leer y por nombres de variables que nadie iba a agradecer. El sistema que dejaste se entiende, y esa es la única herencia técnica que dura.',
  },
  {
    id: 'nomad', label: 'El nómade',
    score: (s) => (s.companies - 2) * 0.5 + s.z.marketability - s.z.trust * 0.4,
    title: 'el que nunca se quedó demasiado',
    body: `Pasaste por ${'{companies}'} empresas y aprendiste algo distinto en cada una: sobre todo, que el problema suele ser el mismo con otro logo. Nunca esperaste el aumento de tres años.`,
  },
  {
    id: 'autonomous', label: 'El independiente',
    score: (s) => s.z.autonomy * 1.2 + s.z.resilience * 0.5,
    title: 'el que se armó su propio puesto',
    body: 'Terminaste decidiendo qué hacías, con quién y en qué horario. Costó plata, roces y varias conversaciones incómodas. Valió cada una.',
  },
  {
    id: 'survivor', label: 'El sobreviviente',
    score: (s) => s.z.resilience + (s.survivedLayoff ? 1.1 : -0.8) + Math.min(s.layoffs || 0, 60) / 60,
    title: 'el que quedó parado después de cada recorte',
    body: 'Viste listas, reorgs y despedidas por Slack. Seguiste ahí. No por suerte: por saber leer el clima seis meses antes que el resto.',
  },
  {
    id: 'burned', label: 'El que pagó con el cuerpo',
    score: (s) => s.z.burnout * 1.5 - s.z.resilience,
    title: 'el que llegó lejos y llegó vacío',
    body: 'Los números cierran. Las noches, no. Llegaste al final de la carrera con un CV que impresiona y una relación con el trabajo que vas a tardar años en reconstruir.',
  },
  {
    id: 'invisible', label: 'El invisible',
    score: (s) => (9 - s.spread) / 3.5,
    title: 'el que sostuvo todo sin que nadie lo notara',
    body: 'Nunca fuiste el nombre en la slide. Fuiste el que contestaba el mensaje del domingo. La empresa funcionó por gente como vos y nunca lo escribió en ningún lado.',
  },
]

const TIERS = [
  { max: 39, label: 'sin llegar nunca a dominarlo', line: 'Nunca terminaste de sentirte técnico. Trabajaste igual veinte años, que es más de lo que puede decir mucha gente que sí se sentía.' },
  { max: 64, label: 'con oficio', line: 'Llegaste al nivel donde ya sabés qué preguntar. No es genialidad: es oficio, y el oficio paga las cuentas.' },
  { max: 84, label: 'con criterio', line: 'Te volviste de los que deciden. La gente te consultaba antes de romper cosas, que es la definición honesta de senior.' },
  { max: 100, label: 'en la cima técnica', line: 'Llegaste a donde muy pocos: el problema difícil te llegaba a vos porque no había nadie más.' },
]

const MODIFIERS = [
  { id: 'burnout', when: (s) => s.burnout > 70, line: 'Terminaste con el tanque en rojo: la última etapa fue aguantar, no construir.' },
  { id: 'clean', when: (s) => s.burnout < 25, line: 'Y llegaste entero, que estadísticamente es la parte más difícil.' },
  { id: 'incidents', when: (s) => s.incidents >= 5, line: `Dejaste ${'{incidents}'} incidentes en el camino; dos de ellos todavía se cuentan en alguna retro.` },
  { id: 'nomadic', when: (s) => s.companies >= 4, line: `${'{companies}'} empresas en el CV: nadie te acusó nunca de quedarte por comodidad.` },
  { id: 'loyal', when: (s) => s.companies <= 1, line: 'Una sola empresa toda la carrera. Eso ya casi no existe, y tiene un costo que solo se ve al final.' },
  { id: 'layoff', when: (s) => s.survivedLayoff, line: 'Te tocó un recorte y aprendiste que la performance no te protege del Excel.' },
  { id: 'rich', when: (s) => s.salary >= 85, line: 'Cerraste arriba del percentil que mirabas con envidia a los 25.' },
  { id: 'poor', when: (s) => s.salary <= 30, line: 'Nunca cobraste lo que valías; siempre hubo una razón coyuntural y siempre fue la misma.' },
  { id: 'debt', when: (s) => s.quality < 35, line: 'Lo que dejaste andando se sostiene con cinta y con gente que no eligió sostenerlo.' },
  { id: 'trusted', when: (s) => s.trust >= 75, line: 'La gente que trabajó con vos te vuelve a llamar. Es el único indicador que no se puede inflar.' },
]

function zscores(s) {
  const keys = ['skill', 'quality', 'rep', 'salary', 'burnout', 'trust', 'autonomy', 'politics', 'resilience', 'marketability']
  const vals = keys.map((k) => s[k] ?? 50)
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || 1
  return { z: Object.fromEntries(keys.map((k, i) => [k, (vals[i] - mean) / sd])), spread: sd }
}

export function buildEnding(state) {
  const stats = zscores(state)
  const s = {
    ...state,
    z: stats.z,
    spread: stats.spread,
    companies: state.companyHistory?.length || 1,
    shipped: state.shipped || 0,
    incidents: state.incidents || 0,
  }
  const ranked = ARCHETYPES.map((a) => ({ a, v: a.score(s) })).sort((x, y) => y.v - x.v)
  const arch = ranked[0].a
  const second = ranked[1].a
  const tier = TIERS.find((t) => state.skill <= t.max) || TIERS[TIERS.length - 1]
  const mods = MODIFIERS.filter((m) => m.when(s)).slice(0, 3)
  const fill = (t) => t.replace('{companies}', s.companies).replace('{incidents}', s.incidents)
  const top = state.history?.length
    ? [...state.history].sort((a, b) => Math.abs(b.score || 0) - Math.abs(a.score || 0))[0]
    : null
  return {
    label: arch.label,
    headline: `Terminaste siendo ${arch.title}, ${tier.label}.`,
    body: [fill(arch.body), tier.line, ...mods.map((m) => fill(m.line))],
    pivot: top ? `La decisión que más te movió la carrera fue “${top.result}” a los ${top.age}: ${top.score > 0 ? '+' : ''}${top.score} puntos netos.` : null,
    shade: `Con otro puñado de decisiones habrías terminado siendo ${second.title}.`,
  }
}
