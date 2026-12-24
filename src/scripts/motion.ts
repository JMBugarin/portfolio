/*
 * The motion of the scene that needs no graphics card: a letter popping out of the sea, the rings it sends over the water,
 * and a loose bulb flickering. The water shader repeats the ring formulas with the same constants.
 * Distances are in letter heights, times in seconds.
 */

/** Each letter is a spring, held under water and then let go. */
export const POP = { omega: 7.2, zeta: 0.33, depth: 1.35, kick: 6.6, rest: 0.05, start: 0.6, stagger: 0.1 }

const decay = POP.zeta * POP.omega
const damped = POP.omega * Math.sqrt(1 - POP.zeta ** 2)
const lean = (POP.kick - decay * POP.depth) / damped

/** How far a letter's foot is above the water this long after it was let go. */
export function pop(age: number) {
  if (age <= 0) return -POP.depth - POP.rest
  return Math.exp(-decay * age) * (-POP.depth * Math.cos(damped * age) + lean * Math.sin(damped * age)) - POP.rest
}

function climb(age: number) {
  return Math.exp(-decay * age) * ((decay * POP.depth + damped * lean) * Math.cos(damped * age) + (damped * POP.depth - decay * lean) * Math.sin(damped * age))
}

/** When the letter's foot goes through the surface, and how hard, as a share of the first time. */
export const SPLASHES = (() => {
  const found: { age: number; power: number }[] = []
  let before = pop(0.001)
  for (let age = 0.002; age < 3; age += 0.001) {
    const now = pop(age)
    if (before * now < 0) found.push({ age: Math.round(age * 1000) / 1000, power: Math.abs(climb(age)) })
    before = now
  }
  const first = found[0]!.power
  // The last small taps leave no ring worth drawing.
  return found.map(({ age, power }) => ({ age, power: Math.round((power / first) * 1000) / 1000 })).filter(({ power }) => power > 0.15)
})()

/** The moment letter `index` is let go, in seconds after the scene arrives. */
export const release = (index: number) => POP.start + index * POP.stagger

/** A ring on the water: a short train of crests that runs outwards, thins as it spreads and dies away. */
export const WAVE = { speed: 5, k: 2.2, width: 1, life: 2.4, near: 2.5, size: 0.25 }

/** Height of a ring at a distance from its source, and how steeply the surface rises along the way out. */
export function ring(distance: number, age: number): [height: number, slope: number] {
  if (age <= 0) return [0, 0]
  const s = distance - WAVE.speed * age
  const envelope = Math.exp(-((s / WAVE.width) ** 2))
  const fall = Math.exp(-age / WAVE.life) / Math.sqrt(1 + distance / WAVE.near)
  const height = envelope * Math.cos(WAVE.k * s)
  const slope = envelope * ((-2 * s * Math.cos(WAVE.k * s)) / WAVE.width ** 2 - WAVE.k * Math.sin(WAVE.k * s))
  return [fall * height, fall * (slope - height / (2 * (WAVE.near + distance)))]
}

export interface Source {
  x: number
  z: number
  half: number
  scale: number
  /** Seconds since the scene arrived, when the letter was let go. */
  release: number
}

/** Height and slope of all the rings together, where a boat or a letter floats. */
export function surface(x: number, z: number, since: number, sources: readonly Source[]) {
  let [y, dx, dz] = [0, 0, 0]
  for (const source of sources) {
    for (const { age, power } of SPLASHES) {
      const passed = since - source.release - age
      if (passed <= 0 || passed > WAVE.life * 5) continue
      const along = x - source.x
      const out = [Math.sign(along) * Math.max(Math.abs(along) - source.half * 0.8, 0), z - source.z] as const
      const distance = Math.hypot(...out)
      const [height, slope] = ring(distance, passed)
      const size = WAVE.size * source.scale * power
      y += size * height
      if (distance > 0.02) {
        dx += (size * slope * out[0]) / distance
        dz += (size * slope * out[1]) / distance
      }
    }
  }
  return { y, dx, dz }
}

// A loose bulb ----------------------------------------------------------------------

const SLOT = 3.6
const SKIP = 0.3

export interface Dip {
  start: number
  length: number
  depth: number
}

export interface Flicker {
  letter: number
  start: number
  end: number
  dips: Dip[]
}

function hash(n: number, salt: number) {
  let h = Math.imul(n, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 2 ** 32
}

function plan(slot: number, letters: number): Flicker | undefined {
  if (hash(slot, 1) < SKIP) return
  const count = 3 + Math.floor(hash(slot, 4) * 3)
  const dips: Dip[] = []
  const start = slot * SLOT + 0.25 + hash(slot, 5) * 0.9
  let at = start
  for (let k = 0; k < count; k++) {
    if (k) at += 0.05 + 0.13 * hash(slot, 10 + k)
    const length = 0.03 + 0.09 * hash(slot, 20 + k)
    // The last one is shallow, and the bulb settles.
    dips.push({ start: at, length, depth: (0.55 + 0.45 * hash(slot, 30 + k)) * (k === count - 1 ? 0.55 : 1) })
    at += length
  }
  return { letter: Math.floor(hash(slot, 2) * letters), start, end: at, dips }
}

/** The letter whose bulbs are flickering at this moment, if one is. Every few seconds one is, never two at once. */
export function flicker(since: number, letters: number) {
  const event = plan(Math.floor(since / SLOT), letters)
  return event && since >= event.start - 0.06 && since <= event.end + 0.06 ? event : undefined
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How much of its light a flickering letter gives at a moment: it falls fast, stays low a moment and comes back slowly. */
export function brightness(event: Flicker, time: number) {
  let level = 1
  for (const { start, length, depth } of event.dips) {
    const u = (time - start) / length
    if (u > 0 && u < 1) level *= 1 - depth * smooth(0, 0.16, u) * (1 - smooth(0.5, 1, u))
  }
  return level
}
