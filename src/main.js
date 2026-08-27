import './style.css'
import { mountBackground } from './background.js'
import { companies, events, roleEvents, outcomeDetails, outcomeFallbacks, acidDecision, acidByEvent, experienceProfiles, modeMeta } from './content.js'
import { careerYears, experienceTitle, eligibleEvents, riskWeight, acidLine, eventCategory } from './rules.js'
import { createRng, randomSeed, seedToTag, tagToSeed } from './rng.js'
import { buildEnding } from './ending.js'
import { clamp, clampMin, applyEffect as applyEffectTo, resolveOutcome as resolveOutcomeOn, applyCareerDrift as driftOn, resolveBurnout as burnoutOn, skillCeiling as ceilingOf, successChance as chanceOf } from './engine.js'



const roleOffers = {
  Frontend: { title: 'Frontend Developer' },
  Backend: { title: 'Backend Developer' },
  'Full stack': { title: 'Full Stack Developer' },
  'Data / AI': { title: 'ML / Data Engineer' },
  DevOps: { title: 'Platform / DevOps Engineer' },
}

const $ = (selector) => document.querySelector(selector)






function companyStageLabel(level) {
  return level === 1 ? 'EARLY' : level === 2 ? 'GROWTH' : 'SCALE'
}

function companyMetrics(company) {
  if (company.level === 1) return { salary: 32, growth: 88, access: 'directo' }
  if (company.level === 2) return { salary: 58, growth: 57, access: 'competido' }
  return { salary: 86, growth: 28, access: 'político' }
}

function companyDynamics(company) {
  const byLevel = {
    1: { salary: 2, skill: 3, rep: 1, burnout: 2, autonomy: 4, politics: -1, layoffs: 2 },
    2: { salary: 3, skill: 2, rep: 2, burnout: 2, autonomy: 1, politics: 1, layoffs: 4 },
    3: { salary: 4, skill: 1, rep: 2, burnout: 3, autonomy: -2, politics: 3, layoffs: 7 },
  }
  return byLevel[company.level]
}

function roleProgression(role) {
  if (role === 'Frontend') return { skill: 1, quality: 1 }
  if (role === 'Backend') return { skill: 1, quality: 1, marketability: 1 }
  if (role === 'Full stack') return { skill: 1, burnout: 1, autonomy: 1 }
  if (role === 'Data / AI') return { skill: 2, politics: 1 }
  return { skill: 1, quality: 1, resilience: 1 }
}

function createBaseState() {
  return {
    screen: 'intro',
    mode: 'normal',
    identity: {},
    company: null,
    age: 22,
    retirementAge: 58,
    careerBase: 0,
    companyHistory: [],
    status: 'Activo',
    offers: [],
    year: 0,
    maxYears: 36,
    skill: 48,
    quality: 55,
    rep: 35,
    salary: 35,
    burnout: 18,
    trust: 50,
    autonomy: 55,
    politics: 20,
    resilience: 50,
    marketability: 40,
    layoffs: 0,
    layoffRisk: 0,
    debt: 0,
    shipped: 0,
    incidents: 0,
    history: [],
    eventIndex: 0,
    currentEvent: null,
    pending: null,
    feedback: null,
    seed: '',
    seedWords: null,
    seenTitles: [],
    recentEventTitles: [],
    lastOutcome: null,
    lastChoiceKey: '',
    survivedLayoff: false,
  }
}


// El RNG vive por partida: seed de 128 bits y un nonce por tirada.
let rng = createRng(randomSeed())

function newRun(seedWords) {
  const words = seedWords || randomSeed()
  state.seed = seedToTag(words)
  state.seedWords = Array.from(words)
  rng = createRng(words)
  return words
}

const nextRandom = () => rng.next()
const chance = (percent) => rng.chance(percent)
const shuffle = (items) => rng.shuffle(items)
const pickFrom = (pool) => rng.pick(pool)
const applyEffect = (effect) => applyEffectTo(state, effect, rng, { onCompany: (dir) => { state.pendingCompany = pickNextCompany(dir) } })
const skillCeiling = () => ceilingOf(state)
const successChance = (option) => chanceOf(state, option)
const resolveOutcome = (option) => resolveOutcomeOn(state, option, rng, { onCompany: (dir) => { state.pendingCompany = pickNextCompany(dir) } })
const resolveBurnout = (step) => burnoutOn(state, step)
const applyCareerDrift = (step, ok = true) => driftOn(state, step, ok, { company: companyDynamics(state.company), role: roleProgression(state.identity.specialty) })

// Dos carreras con el mismo perfil no arrancan iguales: cada stat sale con ruido
// determinista por seed, así el punto de partida también es parte de la tirada.
function jitterProfile(profile) {
  const spread = { skill: 5, quality: 7, rep: 7, salary: 5, burnout: 8, trust: 8, autonomy: 9, politics: 9, resilience: 9, marketability: 8 }
  const out = {}
  for (const [key, range] of Object.entries(spread)) {
    const jitter = rng.int(range * 2 + 1) - range
    const value = profile[key] + jitter
    out[key] = key === 'salary' ? Math.max(12, value) : Math.max(1, Math.min(99, value))
  }
  return out
}

function startingOffers() {
  const early = companies.filter((company) => company.level === 1)
  const growth = companies.filter((company) => company.level === 2)
  const large = companies.filter((company) => company.level === 3)
  const pick = (pool) => pool.splice(rng.int(pool.length), 1)[0]
  const availableEarly = [...early]
  const availableGrowth = [...growth]
  const offers = [pick(availableEarly), pick(availableEarly), pick(availableGrowth)]
  if (chance(22)) offers[1] = pick(availableGrowth)
  if (chance(12)) offers[2] = large[rng.int(large.length)]
  return rng.shuffle(offers)
}

let state = createBaseState()






function nextEvent() {
  const pool = eligibleEvents(state)
  const seen = state.seenTitles || []
  const unseen = pool.filter((event) => !seen.includes(event.title))
  const recent = state.recentEventTitles || []
  let source = unseen.length ? unseen : pool.filter((event) => !recent.includes(event.title))
  if (!source.length) source = pool
  const event = pickFrom(source)
  state.seenTitles = unseen.length ? [...seen, event.title] : [event.title]
  state.recentEventTitles = [...recent, event.title].slice(-8)
  return event
}

function stat(label, value, accent = '') {
  return `<div class="stat"><span>${label}</span><strong class="${accent}">${value}</strong></div>`
}

function render() {
  $('#app').innerHTML = state.screen === 'intro'
    ? intro()
    : state.screen === 'identity'
      ? identity()
      : state.screen === 'academy'
        ? academy()
        : state.screen === 'summary'
          ? summary()
          : game()
  bind()
}

function intro() {
  const decisions = Math.round(36 / modeMeta[state.mode].step)
  return `<main class="shell intro">
    <div class="intro-copy">
      <span class="tag"><i></i>SIMULADOR DE CARRERA</span>
      <h1>Tu carrera<br />no se<br />compila sola.</h1>
      <p class="lede">Elegí dónde empezar, tomá decisiones difíciles y descubrí qué tipo de developer terminás siendo.</p>
      <div class="tempo">
        <span>RITMO DE PARTIDA</span>
        <div class="tempo-grid">${Object.entries(modeMeta).map(([key, meta]) => `<button class="${state.mode === key ? 'selected' : ''}" data-mode="${key}"><b>${meta.label}</b><small>1 decisión / ${meta.step} años</small></button>`).join('')}</div>
      </div>
    </div>

    <div class="intro-side">
      ${terminalCard('CAREER.LOG', [
        promptLine('./start'),
        `<div class="dim">loading potential...</div>`,
        logRow('skill', state.skill),
        logRow('reputation', state.rep),
        logRow('burnout', state.burnout),
        `<div class="ready">ready<span>_</span></div>`,
      ])}
      <button class="cta block" data-action="start">Empezar carrera <span>→</span></button>
      <div class="intro-meta">~8 MIN · ${decisions} DECISIONES · 5 FINALES</div>
    </div>
  </main>`
}

function identity() {
  const specialties = ['Frontend', 'Backend', 'Full stack', 'Data / AI', 'DevOps']
  return `<main class="shell identity">
    <div class="eyebrow">PASO 01 / 02</div>
    <h1>Definí tu perfil</h1>
    <p class="lede">Elegí tu punto de partida. Tus decisiones van a definir el resto de la carrera.</p>

    <div class="identity-grid">
      <section class="panel form-card">
        <div class="field">
          <label for="name">NOMBRE</label>
          <input id="name" placeholder="Tu nombre" value="${state.identity.name || ''}" autocomplete="off" />
        </div>
        <div class="field">
          <label for="specialty">ESPECIALIDAD INICIAL</label>
          <div class="select-wrap"><select id="specialty">${specialties.map(o => `<option${state.identity.specialty === o ? ' selected' : ''}>${o}</option>`).join('')}</select></div>
        </div>
        <div class="field">
          <label for="experience">EXPERIENCIA</label>
          <div class="select-wrap"><select id="experience">${Object.entries(experienceProfiles).map(([key, p]) => `<option value="${key}"${state.identity.experience === key ? ' selected' : ''}>${p.label} · ${p.tagline}</option>`).join('')}</select></div>
        </div>
        <button class="cta" data-action="identity">Ver ofertas iniciales <span>→</span></button>
      </section>

      <aside id="preview" class="panel preview-card">${previewCard()}</aside>
    </div>
  </main>`
}

function previewCard() {
  const name = state.identity.name || 'Tu nombre'
  const specialty = state.identity.specialty || 'Frontend'
  const p = experienceProfiles[state.identity.experience] || experienceProfiles.junior
  return `<div class="preview-head">
      <span class="skill-badge"><small>SKILL</small><b>~${p.skill}</b></span>
      <div><h2>${name}</h2><p>${specialty} · ${p.label} · ${p.age} años</p></div>
    </div>
    <dl class="preview-nums">
      <div><dt>SALARIO</dt><dd>$${p.salary}k</dd></div>
      <div><dt>CARRERA</dt><dd>${p.years} años</dd></div>
      <div><dt>RETIRO</dt><dd>54 a 66</dd></div>
    </dl>
    <div class="preview-bars">
      ${terminalCard('PROFILE.LOG', [
        promptLine('./perfil --preview'),
        logRow('reputación', p.rep),
        logRow('calidad', p.quality),
        logRow('burnout', p.burnout, 'warn'),
      ], 'sm')}
      <p class="preview-note">Los valores exactos se sortean al empezar. ${p.years === 0 ? 'Arrancás sin historial: todo lo que pase es tuyo.' : `Entrás con ${p.years} años ya vividos y las cicatrices que vienen con eso.`}</p>
    </div>`
}

// Todas las lecturas de stats usan la misma ventana CAREER.LOG del intro.
function logRow(label, value, tone = '') {
  const v = Math.round(Math.max(0, Math.min(100, value)))
  return `<div class="log-row ${tone}">${label} <b>${v}</b> <s>/ 100</s></div>`
}

function terminalCard(title, lines, cls = '') {
  return `<div class="terminal ${cls}">
    <div class="terminal-top"><div class="terminal-dots"><span></span><span></span><span></span></div><small>${title}</small></div>
    <div class="terminal-body">${lines.join('')}</div>
  </div>`
}

const promptLine = (cmd) => `<div><em>~/career</em> <i>$</i> ${cmd}</div>`

function academy() {
  const offers = state.offers?.length ? state.offers : companies.slice(0, 3)
  const role = roleOffers[state.identity.specialty] || roleOffers['Full stack']
  return `<main class="shell academy">
    <div class="eyebrow">PASO 02 / 02</div>
    <h1>Elegí dónde empieza todo.</h1>
    <p class="lede">Te ofrecen <b>${role.title}</b>. Las startups dan más ownership; las grandes pagan más, politizan más y recortan peor.</p>

    <div class="company-grid">${offers.map((c, i) => {
      const m = companyMetrics(c)
      return `<button class="company-card ${state.company?.name === c.name ? 'selected' : ''}" data-company="${i}">
        <div class="company-head">
          <span class="crest ${c.tone}">${c.name.slice(0, 1)}</span>
          <div><h3>${c.name}</h3><p>${role.title} · ${c.city}</p></div>
          <span class="company-stage">${companyStageLabel(c.level)}</span>
        </div>
        <p class="blurb">${c.blurb}</p>
        <dl class="company-nums">
          <div><dt>PISO SALARIAL</dt><dd>$${m.salary}k</dd></div>
          <div><dt>CRECIMIENTO</dt><dd>${m.growth}%</dd></div>
        </dl>
        <span class="company-note">${m.access === 'directo' ? 'Más impacto, menos red de contención.' : m.access === 'competido' ? 'Aprendés a negociar visibilidad.' : 'El logo paga; la política cobra.'}</span>
      </button>`
    }).join('')}</div>

    <button class="cta ${state.company ? '' : 'is-disabled'}" data-action="join" ${state.company ? '' : 'disabled'}>${state.company ? `Empezar en ${state.company.name}` : 'Elegí una empresa'} <span>→</span></button>
  </main>`
}

function game() {
  const f = state.feedback
  const e = state.currentEvent || nextEvent()
  state.currentEvent = e
  const step = modeMeta[state.mode].step
  const decided = state.history.length
  const total = Math.max(decided + 1, Math.round(state.maxYears / step))

  const choices = e.options.map((o, i) => `<button class="choice" data-choice="${i}">
      <span class="choice-key">${String.fromCharCode(65 + i)}</span>
      <span><b>${o[1]}</b><small>${o[2]}</small></span>
      <span class="choice-go" aria-hidden="true">→</span>
    </button>`).join('')

  return `<main class="shell wide game">
    <div class="stage">
      <section class="status-card">
        <div class="status-top">
          <div class="skill-block"><small>SKILL</small><b>${Math.round(state.skill)}</b></div>
          <div class="club-block">
            <div>
              <div class="club-tags">
                <span class="chip">${state.identity.name ? state.identity.name.slice(0, 2).toUpperCase() : 'DEV'}</span>
                <span class="chip accent">${experienceTitle(state).toUpperCase()} ${state.identity.specialty.toUpperCase()}</span>
              </div>
              <div class="club-name"><span class="crest ${state.company.tone}">${state.company.name.slice(0, 1)}</span><b>${state.company.name}</b></div>
            </div>
            <dl class="club-nums">
              <div><dt>EDAD</dt><dd>${state.age}</dd></div>
              <div><dt>SALARIO</dt><dd>$${Math.round(state.salary)}k</dd></div>
            </dl>
          </div>
        </div>
        <div class="status-bottom">
          <dl class="counters">
            <div><dt>FEATURES</dt><dd>${state.shipped}</dd></div>
            <div><dt>INCIDENTES</dt><dd>${state.incidents}</dd></div>
            <div><dt>DECISIONES</dt><dd>${decided}</dd></div>
          </dl>
          <button class="ghost" data-action="quit">Jubilarse</button>
        </div>
      </section>

      <section class="decision">
        <div class="decision-meta">
          <span>AÑO ${careerYears(state)} DE CARRERA · ${state.company.name.toUpperCase()}</span>
          <b>DECISIÓN ${String(decided + (f ? 0 : 1)).padStart(2, '0')} / ${String(total).padStart(2, '0')}</b>
        </div>
        <h2>${e.title}</h2>
        <p>${e.copy}</p>

        ${f ? outcomeBlock(f) : `<div class="choice-list">${choices}</div>`}

        <div class="decision-hint">
          <span>TODA DECISIÓN MUEVE REPUTACIÓN, CALIDAD Y BURNOUT</span>
          <span>${f ? '↵ SEGUIR' : `↵ ELEGIR · 1 / ${e.options.length} ATAJOS`}</span>
        </div>
      </section>
    </div>

    <aside class="rail">
      ${terminalCard('STATUS.LOG', [
        promptLine('status'),
        logRow('reputación', state.rep),
        logRow('calidad', state.quality),
        logRow('burnout', state.burnout, 'warn'),
      ], 'sm')}

      <section class="rail-block timeline">
        <h3>Trayectoria</h3>
        <div class="timeline-rows">${timelineRows(step)}</div>
      </section>
    </aside>
  </main>`
}

function outcomeBlock(f) {
  const o = f.outcome
  const letter = String.fromCharCode(65 + (f.optionIndex ?? 0))
  const all = [...f.deltas, ...(f.skillDelta ? [{ label: 'Skill', value: f.skillDelta }] : [])]
  const signed = (d) => (d.label === 'Burnout' ? -d.value : d.value)
  const keyMap = { Skill: 'skill', Calidad: 'quality', Reputación: 'rep', Salario: 'salary', Burnout: 'burnout' }
  const main = [...all].sort((a, b) => Math.abs(signed(b)) - Math.abs(signed(a)))[0]
  const mainNow = main ? Math.round(state[keyMap[main.label]] ?? 0) : null
  const deltas = [...all].sort((a, b) => Math.abs(signed(b)) - Math.abs(signed(a))).map((d) => (
    `<span class="delta ${signed(d) > 0 ? 'up' : 'down'}">${d.value > 0 ? '+' : ''}${d.value} ${d.label.toLowerCase()}</span>`
  )).join('')
  // La consecuencia de la decisión y lo que pasó en la empresa son dos planos
  // distintos: mezclarlos hacía leer un recorte como resultado de tu elección.
  const side = (f.details?.[1] !== f.details?.[0] ? f.details?.[1] : '') || ''
  const env = f.employmentNote
  const ENV_LABEL = { layoff: 'MIENTRAS TANTO', ownfault: 'POR ESO MISMO', fired: 'CONSECUENCIA DIRECTA', promotion: 'ADEMÁS, ESE AÑO', burnout: 'TU CUERPO', move: 'ADEMÁS, ESE AÑO' }
  const envLabel = (n) => `${ENV_LABEL[n.kind] || 'MIENTRAS TANTO'}${n.kind === 'layoff' ? ` EN ${f.employerBefore.toUpperCase()}` : ''}`
  const footStatus = (env?.kind === 'layoff' || env?.kind === 'ownfault') ? `RECORTADO DE ${f.employerBefore.toUpperCase()} → ${state.company.name.toUpperCase()}`
    : env?.kind === 'fired' ? `DESPEDIDO DE ${f.employerBefore.toUpperCase()} → ${state.company.name.toUpperCase()}`
    : state.status === 'Activo' ? `SIGUE EN ${state.company.name.toUpperCase()}` : state.status.toUpperCase()
  return `<div class="outcome ${o.ok ? '' : 'is-bad'}">
    <div class="outcome-verdict">
      <div>
        <span class="verdict-flag">${o.ok ? 'Salió bien' : 'Salió mal'}</span>
        <span class="verdict-sub">Elegiste ${letter} · tenías ${o.chance}% de que saliera bien</span>
      </div>
      ${main ? `<div class="verdict-main ${signed(main) > 0 ? 'up' : 'down'}"><small>${main.label.toLowerCase()}</small><b>${mainNow}</b><i>${main.value > 0 ? '+' : ''}${main.value}</i></div>` : ''}
    </div>
    <p class="outcome-text">${f.details?.[0] || 'La decisión movió tus métricas y nadie firmó el acta.'}</p>
    ${side ? `<p class="outcome-side">${side}</p>` : ''}
    <div class="deltas">${deltas}</div>
    ${[env, f.bodyNote].filter(Boolean).map((n) => `<div class="outcome-env ${n.kind}"><span>${envLabel(n)}</span><p>${n.text}</p></div>`).join('')}
    <div class="outcome-foot">
      <span>AÑO ${f.year} · ${footStatus}</span>
      <button class="cta" data-action="continue">${state.year >= state.maxYears ? 'Ver mi carrera' : 'Siguiente decisión'} <span>→</span></button>
    </div>
  </div>`
}

function timelineRows(step) {
  const decided = Boolean(state.feedback)
  const rows = []
  let stint = null

  const openStint = (name, tone, age) => {
    stint = { name, tone, from: age, to: age, items: [] }
    rows.push(stint)
  }

  for (const h of state.history.slice(-8)) {
    if (!stint || stint.name !== h.company) openStint(h.company, h.tone, h.age)
    stint.to = h.age
    stint.items.push(h)
  }
  if (!stint || stint.name !== state.company.name) openStint(state.company.name, state.company.tone, state.age)
  stint.to = state.age

  const decision = (h) => {
    const delta = h.skillDelta > 0 ? `+${h.skillDelta}` : `${h.skillDelta}`
    return `<li class="tl-row ${h.ok ? 'ok' : 'ko'}">
      <span class="tl-age">${h.age}</span>
      <p class="tl-what">${h.result}</p>
      <span class="tl-skill" title="skill ${h.skill}"><b>${h.skill}</b><i class="${h.skillDelta >= 0 ? 'up' : 'down'}">${delta}</i></span>
    </li>`
  }

  const current = decided ? '' : `<li class="tl-row live">
      <span class="tl-age">${state.age}</span>
      <p class="tl-what">${state.currentEvent?.title || 'decidiendo…'}</p>
      <span class="tl-skill"><b>${Math.round(state.skill)}</b><i>ahora</i></span>
    </li>`

  const restantes = Math.max(0, Math.ceil((state.maxYears - state.year) / step) - (decided ? 0 : 1))

  return rows.map((group, i) => `<section class="tl-stint">
      <header><span class="crest ${group.tone}">${group.name.slice(0, 1)}</span><b>${group.name}</b><span>${group.from}${group.to > group.from ? `–${group.to}` : ''}</span></header>
      <ol>${group.items.map(decision).join('')}${i === rows.length - 1 ? current : ''}</ol>
    </section>`).join('')
    + (restantes ? `<p class="tl-left">${restantes} ${restantes === 1 ? 'decisión' : 'decisiones'} por jugarse · te retirás a los ${state.retirementAge}</p>` : '')
}

function endingLine() {
  if (state.survivedLayoff && state.rep >= 70) return 'Te tocó un recorte y volviste a entrar con la reputación intacta.'
  if (state.burnout > 72) return 'La carrera rindió. Tu sistema nervioso no.'
  if (state.skill >= 85 && state.quality >= 78) return 'Te convertiste en la persona que destraba sistemas difíciles.'
  if (state.rep < 35 && state.politics > 60) return 'Ascendiste por contexto más que por confianza. Eso también deja huella.'
  return 'Construiste una carrera con tradeoffs legibles, no con magia.'
}

function summaryProfile() {
  return `${state.identity.name || 'Alex'} cerró como ${experienceTitle(state)} de ${state.identity.specialty}, con ${careerYears(state)} años de carrera, ${state.shipped} features lanzadas, ${state.incidents} incidentes, ${state.rep}/100 de reputación y ${state.salary}k de salario relativo.`
}

function summary() {
  const name = state.identity.name || 'Developer'
  const ending = buildEnding(state)
  return `<main class="shell narrow summary">
    <div class="eyebrow">FIN DE PARTIDA · ${careerYears(state)} AÑOS DE CARRERA</div>
    <h1>${name} <span>se jubiló.</span></h1>
    <p class="lede">No fue lineal: fue una cadena de decisiones con costo.</p>

    <dl class="final-stats">
      <div><dt>EDAD FINAL</dt><dd>${state.age} años</dd></div>
      <div><dt>SKILL FINAL</dt><dd>${Math.round(state.skill)}</dd></div>
      <div><dt>FEATURES</dt><dd>${state.shipped}</dd></div>
      <div><dt>INCIDENTES</dt><dd>${state.incidents}</dd></div>
    </dl>

    <div class="summary-grid">
      <section class="panel resume-card">
        <div class="resume-head">
          <div class="resume-id">
            <span class="crest">${name.slice(0, 1).toUpperCase()}</span>
            <span><b>${name}</b><small>${state.identity.specialty} · ${experienceTitle(state)}</small></span>
          </div>
          <span class="status-pill">${state.status === 'Activo' ? 'OPEN TO WORK' : state.status.toUpperCase()}</span>
        </div>
        <p class="resume-summary">${summaryProfile()}</p>
        <div class="resume-label">EXPERIENCIA PROFESIONAL</div>
        ${state.companyHistory.map((c) => `<div class="job">
          <span class="crest ${c.tone}">${c.name.slice(0, 1)}</span>
          <span><b>${c.name}</b><small>${state.identity.specialty} · ${c.city}</small></span>
          <span>${c.years} ${c.years === 1 ? 'AÑO' : 'AÑOS'} · ${companyStageLabel(c.level).toUpperCase()}</span>
        </div>`).join('')}
      </section>

      <div class="summary-side">
        <section class="verdict">
          <span>${ending.label.toUpperCase()}</span>
          <b>${ending.headline}</b>
          ${ending.body.map((line) => `<p>${line}</p>`).join('')}
          ${ending.pivot ? `<p class="verdict-pivot">${ending.pivot}</p>` : ''}
          <p class="verdict-shade">${ending.shade}</p>
        </section>



        <button class="cta block" data-action="restart">Jugar de nuevo <span>↗</span></button>
      </div>
    </div>
  </main>`
}

function explainOutcome(event, option, ok) {
  // Los textos escritos describen la consecuencia natural de la opción:
  // para una decisión prudente eso es su éxito; para una arriesgada, su fracaso.
  const written = outcomeDetails[`${event.title}:${option[0]}`]
  // La polaridad anotada gana: ningún umbral de riesgo separa bien estos casos.
  const risky = written?.[2] ? written[2] === 'bad' : riskWeight(option[3]) >= 18
  if (written && (risky ? !ok : ok)) return [written[0], written[1]]

  // Sin texto escrito, el fallback habla el idioma del evento: una entrevista no
  // se narra como un postmortem de producción.
  const pool = outcomeFallbacks[eventCategory(event)][ok ? 'win' : 'loss']
  const line = pickFrom(pool).replaceAll('{opt}', option[1]).replaceAll('{low}', option[1].toLowerCase())
  return [line, null]
}

// Rendimientos decrecientes: subir de 90 a 95 cuesta mucho más que de 40 a 45.




function pickNextCompany(direction = 1) {
  const candidates = companies.filter((company) => company.name !== state.company.name && company.level >= Math.min(3, state.company.level + direction - 1))
  return candidates.length ? pickFrom(candidates) : pickFrom(companies.filter((company) => company.name !== state.company.name))
}


function maybePromote() {
  if (state.skill > 82 && state.rep > 72 && chance(38)) {
    state.salary = clampMin(state.salary + 8, 12)
    state.rep = clamp(state.rep + 5)
    state.trust = clamp(state.trust + 4)
    return 'Te promovieron porque ya estabas resolviendo problemas del siguiente nivel.'
  }
  if (state.skill > 66 && state.rep > 55 && chance(28)) {
    state.salary = clampMin(state.salary + 5, 12)
    state.rep = clamp(state.rep + 3)
    return 'La progresión llegó: no por antigüedad, sino por impacto visible.'
  }
  return ''
}

function riskFactors() {
  return [
    { key: 'empresa', value: state.company.level === 1 ? 4 : state.company.level === 2 ? 8 : 12, reason: state.company.level === 3 ? 'una empresa grande recorta por trimestre, no por desempeño' : state.company.level === 2 ? 'la empresa está en la etapa donde se corrige el crecimiento' : 'la startup tiene menos colchón que ganas' },
    { key: 'calidad', value: Math.max(0, 48 - state.quality) / 3, reason: 'tu calidad quedó por debajo de lo que la empresa tolera' },
    { key: 'reputación', value: Math.max(0, 42 - state.rep) / 3, reason: 'tu reputación no alcanzaba para que alguien te defienda en la reunión' },
    { key: 'burnout', value: Math.max(0, state.burnout - 78) / 2, reason: 'venías entregando en modo supervivencia y se notó' },
    { key: 'confianza', value: Math.max(0, 38 - state.trust) / 2, reason: 'la confianza que rompiste antes no se recuperó a tiempo' },
    { key: 'recortes previos', value: state.layoffs / 4.5, reason: 'la empresa ya venía recortando y esta vez tocó tu equipo' },
    { key: 'exposición', value: state.layoffRisk / 4, reason: 'tus últimas decisiones te dejaron políticamente expuesto' },
    // Una reputación de élite te compra tiempo cuando la empresa recorta.
    { key: 'blindaje', value: state.rep >= 90 ? -6 : state.rep >= 75 ? -3 : 0, reason: 'tu reputación te compró una silla que nadie quiso tocar' },
  ]
}

function employmentRisk() {
  return riskFactors().reduce((total, factor) => total + factor.value, 0)
}

function topRiskFactor() {
  return riskFactors().sort((a, b) => b.value - a.value)[0]
}

function transitionCompany(nextCompany, reason, impact = {}) {
  state.company = nextCompany
  state.companyHistory.push({ ...nextCompany, years: 0 })
  state.status = 'Activo'
  state.pendingStatus = null
  state.pendingCompany = null
  state.salary = clampMin(state.salary + (impact.salary || 0), 12)
  state.rep = clamp(state.rep + (impact.rep || 0))
  state.burnout = clamp(state.burnout + (impact.burnout || 0))
  state.layoffs = Math.min(state.layoffs, 25)
  state.layoffRisk = Math.min(state.layoffRisk, 10)
  state.debt = clamp(state.debt - 1)
  return reason
}

function resolveEmployment(step, option, outcome) {
  const explicitFired = state.pendingStatus === 'Despedido'
  // Dos causas distintas y honestas: si el motivo dominante es la empresa, el
  // recorte es ambiental y no mira tu tirada; si el motivo sos vos, sí la mira.
  const reason = topRiskFactor()
  const ambient = reason.key === 'empresa' || reason.key === 'recortes previos'
  const perYear = Math.min(0.06, employmentRisk() / 100 / step) * (ambient || outcome?.ok !== false ? 1 : 1.6)
  const layoffChance = explicitFired ? 0 : (1 - Math.pow(1 - perYear, step)) * 100
  if (explicitFired) {
    state.survivedLayoff = true
    const nextCompany = pickNextCompany(1)
    const note = transitionCompany(nextCompany, `Te echaron de ${state.companyHistory[state.companyHistory.length - 1].name}. Rebotaste en ${nextCompany.name} con un año feo, pero carrera viva.`, { salary: -4, rep: -6, burnout: 6 })
    return { text: note, kind: 'fired' }
  }
  if (chance(layoffChance)) {
    state.survivedLayoff = true
    const nextCompany = pickNextCompany(state.company.level === 3 ? 0 : 1)
    state.rep = clamp(state.rep - 4)
    state.burnout = clamp(state.burnout + 4)
    const note = transitionCompany(nextCompany, `Hubo recorte en ${state.companyHistory[state.companyHistory.length - 1].name} y quedaste afuera: ${reason.reason}. Tu siguiente paso fue ${nextCompany.name}.`, { salary: state.company.level === 3 ? -2 : 1, burnout: 2 })
    return { text: note, kind: ambient ? 'layoff' : 'ownfault' }
  }
  const promotion = maybePromote()
  if (promotion) return { text: `${promotion} ${state.company.name} te retuvo con más salario y más expectativa.`, kind: 'promotion' }
  if (option[0] === 'move' && state.companyHistory.length > 1) {
    return outcome?.ok
      ? { text: 'Cambiaste de empresa para comprar escala. Ganaste salario; perdiste contexto y parte de tu autonomía.', kind: 'move' }
      : { text: 'Cambiaste de empresa y el salto no rindió: perdiste contexto, autonomía y el sueldo nuevo ya no parece tanto.', kind: 'move' }
  }
  // Un año sin sobresaltos baja la exposición acumulada.
  state.layoffs = Math.round(state.layoffs * (step >= 3 ? 0.7 : 0.82))
  state.layoffRisk = clamp(state.layoffRisk - step)
  return null
}

function reset() {
  state = { ...createBaseState(), mode: state.mode }
  render()
}

function bind() {
  document.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { state.mode = b.dataset.mode; document.querySelectorAll('[data-mode]').forEach((mode) => mode.classList.toggle('selected', mode.dataset.mode === state.mode)) } })
  $('[data-action="start"]')?.addEventListener('click', () => { state.screen = 'identity'; render() })
  const preview = $('#preview')
  if (preview) {
    const sync = () => {
      state.identity = { name: $('#name').value, specialty: $('#specialty').value, experience: $('#experience').value }
      preview.innerHTML = previewCard()
    }
    $('#name').addEventListener('input', sync)
    $('#specialty').addEventListener('change', sync)
    $('#experience').addEventListener('change', sync)
  }
  $('[data-action="identity"]')?.addEventListener('click', () => {
    const identity = { name: $('#name').value || 'Alex', specialty: $('#specialty').value, experience: $('#experience').value }
    const profile = experienceProfiles[identity.experience]
    const requested = tagToSeed(new URLSearchParams(location.search).get('seed'))
    newRun(requested)
    const retirementAge = 54 + rng.int(13)
    state = {
      ...state,
      identity,
      age: profile.age,
      careerBase: profile.years,
      retirementAge,
      maxYears: retirementAge - profile.age,
      ...jitterProfile(profile),
      layoffs: 0,
      layoffRisk: 0,
      debt: 0,
      year: 0,
      history: [],
      companyHistory: [],
      currentEvent: null,
      seenTitles: [],
      recentEventTitles: [],
      status: 'Activo',
      pendingCompany: null,
      pendingStatus: null,
      survivedLayoff: false,
    }
    state.offers = startingOffers()
    state.screen = 'academy'
    render()
  })
  document.querySelectorAll('[data-company]').forEach((b) => { b.onclick = () => { state.company = (state.offers?.length ? state.offers : companies)[Number(b.dataset.company)]; document.querySelectorAll('[data-company]').forEach((card) => card.classList.toggle('selected', card === b)); const join = $('[data-action="join"]'); if (join) { join.disabled = false; join.classList.remove('is-disabled'); join.innerHTML = `Empezar en ${state.company.name} <span>→</span>` } } })
  $('[data-action="join"]')?.addEventListener('click', () => {
    state.seenTitles = []
    state.currentEvent = nextEvent()
    state.companyHistory = [{ ...state.company, years: 0 }]
    state.screen = 'event'
    render()
  })
  document.querySelectorAll('[data-choice]').forEach((b) => { b.onclick = () => choose(Number(b.dataset.choice)) })
  $('[data-action="quit"]')?.addEventListener('click', () => { state.screen = 'summary'; render() })
  $('[data-action="restart"]')?.addEventListener('click', reset)
  $('[data-action="continue"]')?.addEventListener('click', () => {
    state.feedback = null
    if (state.year >= state.maxYears) {
      state.screen = 'summary'
    } else {
      state.currentEvent = nextEvent()
      state.screen = 'event'
    }
    render()
  })
}


// Cada acción se juega: sale bien o sale mal. La probabilidad depende de
// quién sos (skill, calidad) y de cuánto te estás arriesgando.



// La misma decisión rinde distinto según quién la toma.


// El burnout al tope no es un número decorativo: te saca de la cancha.

function choose(index) {
  const event = state.pending || state.currentEvent || nextEvent()
  const option = event.options[index]
  const before = { skill: state.skill, quality: state.quality, rep: state.rep, salary: state.salary, burnout: state.burnout }
  const ageAtDecision = state.age
  const step = modeMeta[state.mode].step
  const companyBefore = state.company
  state.pendingCompany = null
  state.pendingStatus = null
  const outcome = resolveOutcome(option)
  const featureActions = new Set(['deploy', 'ship', 'slice', 'hero', 'layout', 'system', 'index', 'migrate', 'audit', 'guardrail', 'rollback', 'cut', 'review', 'own', 'frontend', 'backend', 'fixtest', 'killflag', 'backup', 'rotate'])
  const riskyActions = new Set(['deploy', 'ship', 'hero', 'approve', 'paste', 'pray', 'retry', 'shortcut', 'pretend', 'stringify', 'column', 'hide', 'yolo', 'skiptest', 'leaveflag', 'ignore', 'bury'])
  if (outcome.ok && !Object.hasOwn(option[3], 'shipped') && featureActions.has(option[0])) state.shipped += 1
  if (!outcome.ok && riskyActions.has(option[0]) && chance(46)) state.incidents += 1
  state.companyHistory[state.companyHistory.length - 1].years += step
  applyCareerDrift(step, outcome.ok)
  state.year += step
  state.age += step
  state.eventIndex += 1
  if (state.pendingCompany) state.company = state.pendingCompany
  if (state.company.name !== companyBefore.name) {
    state.companyHistory.push({ ...state.company, years: 0 })
    // Moverte por decisión propia te hace más vendible; que te echen, no.
    state.marketability = clamp(state.marketability + 6)
  }
  const burnoutNote = resolveBurnout(step)
  const employmentNote = resolveEmployment(step, option, outcome)
  const bodyNote = burnoutNote ? { text: burnoutNote, kind: 'burnout' } : null
  const employerBefore = companyBefore.name
  const entry = { year: careerYears(state), age: ageAtDecision, title: event.title, result: option[1], company: companyBefore.name, tone: companyBefore.tone, skill: Math.round(state.skill), skillDelta: outcome.skillDelta, ok: outcome.ok }
  state.history.push(entry)
  state.pending = null
  const tracked = [['rep', 'Reputación'], ['quality', 'Calidad'], ['burnout', 'Burnout']]
  const deltas = tracked.map(([key, label]) => ({ label, value: Math.round(state[key] - before[key]) })).filter((d) => d.value !== 0)
  const score = deltas.reduce((total, d) => total + (d.label === 'Burnout' ? -d.value : d.value), 0)
  entry.deltas = deltas
  entry.score = score
  const details = explainOutcome(event, option, outcome.ok)
  state.feedback = {
    year: careerYears(state),
    optionIndex: index,
    skillDelta: outcome.skillDelta,
    choiceLabel: option[1],
    score,
    deltas,
    details,
    outcome,
    acid: acidLine(event, option),
    employmentNote,
    bodyNote,
    employerBefore,
    quote: state.burnout > 70
      ? 'Tu carrera está creciendo. Tu sistema nervioso ya abrió ticket.'
      : state.quality < 35
        ? 'Shippear rápido entretiene hasta que producción aprende tu apellido.'
        : employmentNote ? '' : pickFrom([
        'Cada decisión deja una consecuencia útil o una cicatriz cara.',
        'Nadie te va a preguntar por qué lo hiciste, solo qué pasó después.',
        'La carrera no premia lo correcto: premia lo que se nota.',
        'Todo lo que no arreglaste hoy tiene fecha de vencimiento.',
        'El mercado olvida rápido; tus ex compañeros no.',
      ]),
  }
  state.screen = 'event'
  render()
}

mountBackground()
render()
