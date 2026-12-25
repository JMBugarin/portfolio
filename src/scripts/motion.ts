/*
 * The motion of the scene that needs no graphics card: the name coming out of the sea, the one ripple it sends over the water,
 * the sloop's drift, and a loose bulb flickering. The water shader draws the same swell with the same constants.
 * Distances are in letter heights, times in seconds.
 */

/** Each letter is a spring, held under water and then let go. It comes out once, drops back and settles. */
export const POP = { omega: 7, zeta: 0.6, depth: 1.2, kick: 10, rest: 0.05, start: 0.6, stagger: 0.035 }

const decay = POP.zeta * POP.omega
const damped = POP.omega * Math.sqrt(1 - POP.zeta ** 2)
const lean = (POP.kick - decay * POP.depth) / damped

/** How far a letter's foot is above the water this long after it was let go. */
export function pop(age: number) {
  if (age <= 0) return -POP.depth - POP.rest
  return Math.exp(-decay * age) * (-POP.depth * Math.cos(damped * age) + lean * Math.sin(damped * age)) - POP.rest
}

/** How long after it was let go a letter's foot first goes through the surface. */
export const CROSS = (() => {
  let before = pop(0.001)
  for (let age = 0.002; age < 3; age += 0.001) {
    const now = pop(age)
    if (before * now < 0) return Math.round(age * 1000) / 1000
    before = now
  }
  throw new Error('The letters never come out of the water')
})()

/** The moment letter `index` is let go, in seconds after the scene arrives. They follow each other closely, left to right. */
export const release = (index: number) => POP.start + index * POP.stagger

/** When the middle of `count` letters breaks the surface. The ripple starts then. */
export const splash = (count: number) => release((count - 1) / 2) + CROSS

/** The ripple: one long, slow swell that runs out from the name. It keeps its strength as far as the sloop, then dies away. */
export const WAVE = { speed: 4.4, k: 0.4, width: 4.6, life: 10, near: 60, size: 0.5 }

/** Height of the ripple at a distance from the name, and how steeply the surface rises along the way out. */
export function ring(distance: number, age: number): [height: number, slope: number] {
  if (age <= 0) return [0, 0]
  const s = distance - WAVE.speed * age
  const envelope = Math.exp(-((s / WAVE.width) ** 2))
  const fall = Math.exp(-((age / WAVE.life) ** 2)) / Math.sqrt(1 + distance / WAVE.near)
  const height = envelope * Math.cos(WAVE.k * s)
  const slope = envelope * ((-2 * s * Math.cos(WAVE.k * s)) / WAVE.width ** 2 - WAVE.k * Math.sin(WAVE.k * s))
  return [fall * height, fall * (slope - height / (2 * (WAVE.near + distance)))]
}

/** The name as a line on the water, from `left` to `right` at depth `z`. A name in two rows has it between them. */
export interface Row {
  left: number
  right: number
  z: number
  /** How tall the ripple stands next to it. */
  size: number
  /** Seconds since the scene arrived, when the name hit the water. */
  start: number
}

/** Height and slope of the ripple where a boat floats. It leaves the line as a front, rounded at the ends. */
export function surface(x: number, z: number, since: number, { left, right, z: depth, size, start }: Row) {
  const age = since - start
  if (age <= 0 || age > WAVE.life * 3) return { y: 0, dx: 0, dz: 0 }
  const out = [x < left ? x - left : x > right ? x - right : 0, z - depth] as const
  const distance = Math.hypot(...out)
  const [height, slope] = ring(distance, age)
  const push = distance > 0.02 ? (size * slope) / distance : 0
  return { y: size * height, dx: push * out[0], dz: push * out[1] }
}

/** A boat is a damped pendulum with a period of about four seconds. The swell sets it rocking, and it keeps rocking a while after the swell has passed. */
export const ROCK = { omega: 1.7, zeta: 0.25, gain: 2.5, window: 12 }

const sink = ROCK.zeta * ROCK.omega
const swing = ROCK.omega * Math.sqrt(1 - ROCK.zeta ** 2)

/** How far a boat at (x, z) leans because of the ripple, in radians, toward the name (`heel`) and along it (`pitch`). Nothing is stored: it adds up the push the boat got over the last seconds. */
export function rock(x: number, z: number, since: number, row: Row) {
  let [heel, pitch] = [0, 0]
  const step = 0.05
  for (let at = Math.max(0, since - ROCK.window); at <= since; at += step) {
    const { dx, dz } = surface(x, z, at, row)
    const response = Math.exp(-sink * (since - at)) * Math.sin(swing * (since - at)) * step
    heel += dz * response
    pitch += dx * response
  }
  return { heel: heel * ROCK.gain, pitch: pitch * ROCK.gain }
}

/** How fast the sloop drifts to the right, in letter heights a second. */
export const DRIFT = 0.13

/** Where the sloop is `time` seconds in, if it started at `start`. It goes right, out of the picture and back in on the left. `span` is how far from the middle the picture reaches. */
export function drift(start: number, time: number, span: number) {
  const around = span * 2
  return ((((start + time * DRIFT + span) % around) + around) % around) - span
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
