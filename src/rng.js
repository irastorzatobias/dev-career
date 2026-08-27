// RNG estilo "provably fair": 128 bits de entropía real por partida y cada
// tirada derivada de (seed, nonce). Reproducible si conocés el seed,
// impredecible si no. El xorshift32 anterior tenía bits bajos pobres y
// período 2^32; xoshiro128** tiene período 2^128-1 y pasa PractRand.

const HEX = '0123456789abcdef'

export function randomSeed() {
  const words = new Uint32Array(4)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(words)
  } else {
    // Node sin webcrypto: mezcla de reloj de alta resolución.
    for (let i = 0; i < 4; i += 1) {
      words[i] = Math.floor(Math.random() * 4294967296) ^ (Date.now() >>> (i * 3))
    }
  }
  // Nunca todo en cero: xoshiro se queda muerto ahí.
  if (!(words[0] | words[1] | words[2] | words[3])) words[0] = 0x9e3779b9
  return words
}

export function seedToTag(words) {
  let out = ''
  for (const word of words) {
    for (let shift = 28; shift >= 0; shift -= 4) out += HEX[(word >>> shift) & 0xf]
  }
  return out
}

export function tagToSeed(tag) {
  const clean = String(tag || '').replace(/[^0-9a-f]/gi, '').toLowerCase()
  if (clean.length !== 32) return null
  const words = new Uint32Array(4)
  for (let i = 0; i < 4; i += 1) words[i] = parseInt(clean.slice(i * 8, i * 8 + 8), 16) >>> 0
  return words
}

// SplitMix32: expande el seed y separa los flujos por nonce.
function splitmix32(x) {
  x = (x + 0x9e3779b9) >>> 0
  let z = x
  z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0
  z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0
  return (z ^ (z >>> 15)) >>> 0
}

const rotl = (x, k) => ((x << k) | (x >>> (32 - k))) >>> 0

export function createRng(seedWords, nonce = 0) {
  const s = Uint32Array.from(seedWords)
  // El nonce reetiqueta el flujo: misma partida, tiradas independientes.
  for (let i = 0; i < 4; i += 1) s[i] = splitmix32((s[i] ^ splitmix32(nonce + i * 0x85ebca6b)) >>> 0)

  let calls = 0

  function nextUint32() {
    const result = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0
    const t = (s[1] << 9) >>> 0
    s[2] = (s[2] ^ s[0]) >>> 0
    s[3] = (s[3] ^ s[1]) >>> 0
    s[1] = (s[1] ^ s[2]) >>> 0
    s[0] = (s[0] ^ s[3]) >>> 0
    s[2] = (s[2] ^ t) >>> 0
    s[3] = rotl(s[3], 11)
    calls += 1
    return result
  }

  const rng = {
    // Float en [0,1) usando los 32 bits altos, que son los buenos.
    next: () => nextUint32() / 4294967296,
    // Entero uniforme en [0, max) sin sesgo de módulo (rejection sampling).
    int: (max) => {
      if (max <= 0) return 0
      const limit = Math.floor(4294967296 / max) * max
      let value = nextUint32()
      while (value >= limit) value = nextUint32()
      return value % max
    },
    chance: (percent) => rng.next() * 100 < percent,
    pick: (list) => list[rng.int(list.length)],
    shuffle: (list) => {
      const out = [...list]
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = rng.int(i + 1)
        ;[out[i], out[j]] = [out[j], out[i]]
      }
      return out
    },
    get calls() { return calls },
  }
  return rng
}
