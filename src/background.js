// Fondo de agua: un quad a pantalla completa con ruido en dominio deformado.
// El mouse empuja el campo y deja una estela que se disipa.
const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uTime;
uniform float uWake;

vec2 hash(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return -1.0 + 2.0 * fract(sin(p) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(dot(hash(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0)), dot(hash(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0)), u.x),
    mix(dot(hash(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0)), dot(hash(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float total = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    total += noise(p) * amp;
    p *= 2.02;
    amp *= 0.5;
  }
  return total;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;

  // El cursor abre una onda que se aleja y se apaga con la distancia.
  vec2 toMouse = p - uMouse;
  float dist = length(toMouse);
  float ripple = sin(dist * 26.0 - uTime * 2.6) * exp(-dist * 3.4) * (0.06 + 0.10 * uWake);
  vec2 push = normalize(toMouse + 0.0001) * ripple;

  // Dominio deformado dos veces: es lo que da la sensación de corriente.
  vec2 q = vec2(fbm(p * 1.7 + uTime * 0.05), fbm(p * 1.7 + vec2(5.2, 1.3) - uTime * 0.04));
  vec2 r = vec2(fbm(p * 1.7 + 3.0 * q + vec2(1.7, 9.2) + uTime * 0.08), fbm(p * 1.7 + 3.0 * q + vec2(8.3, 2.8) - uTime * 0.06));
  float field = fbm(p * 1.9 + 3.4 * r + push * 8.0);

  float depth = smoothstep(-0.55, 0.75, field);
  vec3 deep = vec3(0.043, 0.075, 0.118);
  vec3 mid = vec3(0.094, 0.243, 0.373);
  vec3 crest = vec3(0.204, 0.482, 0.616);
  vec3 color = mix(deep, mid, depth);
  color = mix(color, crest, smoothstep(0.55, 1.0, depth) * 0.85);

  // Reflejo verde de la marca sobre las crestas, cerca del cursor.
  float glow = exp(-dist * 2.2) * (0.10 + 0.22 * uWake);
  color += vec3(0.35, 0.62, 0.14) * glow * smoothstep(0.4, 1.0, depth);

  // Espuma fina en el borde de las crestas.
  float foam = smoothstep(0.72, 0.86, depth) - smoothstep(0.86, 0.97, depth);
  color += vec3(0.20, 0.30, 0.36) * foam * 0.5;

  // Viñeta: el contenido vive arriba y al centro.
  color *= 1.0 - 0.45 * smoothstep(0.25, 1.15, length(vec2(uv.x - 0.5, uv.y - 0.42)) * 1.7);

  gl_FragColor = vec4(color, 1.0);
}
`

const stillness = window.matchMedia('(prefers-reduced-motion: reduce)')
let frame = null

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
  return shader
}

function run(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false })
  if (!gl) return null

  let uRes = null
  let uMouse = null
  let uTime = null
  let uWake = null

  // Se rearma entero cuando el navegador nos devuelve el contexto.
  function setup() {
    const program = gl.createProgram()
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERT))
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(program)
    gl.useProgram(program)

    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const aPos = gl.getAttribLocation(program, 'aPos')
    gl.enableVertexAttribArray(aPos)
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

    uRes = gl.getUniformLocation(program, 'uRes')
    uMouse = gl.getUniformLocation(program, 'uMouse')
    uTime = gl.getUniformLocation(program, 'uTime')
    uWake = gl.getUniformLocation(program, 'uWake')
    resize()
  }

  // El puntero se persigue con inercia: el agua no se teletransporta.
  const target = { x: 0, y: 0.1 }
  const eased = { x: 0, y: 0.1 }
  let wake = 0

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75)
    canvas.width = Math.floor(canvas.clientWidth * dpr)
    canvas.height = Math.floor(canvas.clientHeight * dpr)
    gl.viewport(0, 0, canvas.width, canvas.height)
  }

  window.addEventListener('resize', resize)
  window.addEventListener('pointermove', (event) => {
    target.x = (event.clientX - window.innerWidth / 2) / window.innerHeight
    target.y = (window.innerHeight / 2 - event.clientY) / window.innerHeight
    wake = 1
  })

  setup()
  const started = performance.now()

  function draw(now) {
    eased.x += (target.x - eased.x) * 0.06
    eased.y += (target.y - eased.y) * 0.06
    wake *= 0.96
    gl.uniform2f(uRes, canvas.width, canvas.height)
    gl.uniform2f(uMouse, eased.x, eased.y)
    gl.uniform1f(uTime, (now - started) / 1000)
    gl.uniform1f(uWake, wake)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    frame = requestAnimationFrame(draw)
  }

  function play() {
    if (frame) return
    frame = requestAnimationFrame(draw)
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    if (frame) cancelAnimationFrame(frame)
    frame = null
  })
  canvas.addEventListener('webglcontextrestored', () => {
    setup()
    play()
  })

  play()
  return play
}

export function mountBackground() {
  if (stillness.matches) return
  const canvas = document.createElement('canvas')
  canvas.className = 'water-bg'
  document.body.prepend(canvas)
  const resume = run(canvas)
  // Al volver de otra pestaña el navegador ya frenó el rAF: hay que reanudarlo a mano.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (frame) cancelAnimationFrame(frame)
      frame = null
      return
    }
    resume?.()
  })
}
