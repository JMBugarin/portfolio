/*
 * What the water does. A small service (sea/ in this repository) reads a NOAA wave buoy and a tide gauge in Monterey Bay,
 * and this turns its answer into the scene's units: letter heights, and seconds.
 */

export interface Waves {
  state: 'fresh' | 'stale'
  at: Date
  /** Height of the waves in metres, seconds between them, and the compass bearing they come from. */
  height: number
  period: number
  from?: number
}

export interface Tide {
  state: 'fresh' | 'predicted'
  at: Date
  /** Metres above the average of each day's lower low water. */
  level: number
  next?: { type: 'high' | 'low'; at: Date; level: number }
}

export interface Reading {
  waves?: Waves
  tide?: Tide
}

const HOUR = 3_600_000
/** Hours by which a visitor's clock may be off. */
const SPARE = 1

type Fields = Record<string, unknown>
const fields = (value: unknown): Fields => (typeof value === 'object' && value !== null ? (value as Fields) : {})
const number = (value: unknown, low: number, high: number) => (typeof value === 'number' && value >= low && value <= high ? value : undefined)
/** A time, if it is at most so many hours before now and so many after it. */
const time = (value: unknown, now: number, before: number, after: number) => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN
  return at >= now - (before + SPARE) * HOUR && at <= now + (after + SPARE) * HOUR ? new Date(at) : undefined
}

/** The service's answer, without whatever is missing, out of date or makes no sense. The limits are the service's own. */
export function parse(answer: unknown, now = Date.now()): Reading {
  const { waves: w, tide: t } = fields(answer)
  const [waves, tide] = [fields(w), fields(t)]
  const reading: Reading = {}

  const [seen, height, period] = [time(waves.at, now, 24, 0), number(waves.height_m, 0, 20), number(waves.period_s, 1, 30)]
  if ((waves.state === 'fresh' || waves.state === 'stale') && seen && height !== undefined && period !== undefined) {
    const state = time(waves.at, now, 2, 0) ? waves.state : 'stale'
    reading.waves = { state, at: seen, height, period, from: number(waves.from_deg, 0, 360) }
  }

  const [at, level] = [time(tide.at, now, 0.75, 0), number(tide.level_m, -3, 5)]
  if ((tide.state === 'fresh' || tide.state === 'predicted') && at && level !== undefined) {
    reading.tide = { state: tide.state, at, level }
    const next = fields(tide.next)
    const [when, then] = [time(next.at, now, 0, 24), number(next.level_m, -3, 5)]
    if ((next.type === 'high' || next.type === 'low') && when && then !== undefined) reading.tide.next = { type: next.type, at: when, level: then }
  }
  return reading
}

/** Asks the service. No answer means that it can't be reached. */
export async function read(): Promise<Reading | undefined> {
  try {
    const response = await fetch(import.meta.env.PUBLIC_SEA_URL ?? 'https://32-188-109-110.sslip.io/v1/sea', { signal: AbortSignal.timeout(8000) })
    return response.ok ? parse(await response.json()) : undefined
  } catch {
    return undefined
  }
}

export interface Sea {
  /** The long swell: where it runs, in degrees from the right of the picture towards the viewer, its length, how high a crest stands, and its period. */
  angle: number
  length: number
  height: number
  period: number
  /** How much there is of every wave that lifts something, from none to all of it. */
  strength: number
  /** How high the water stands on the jetty, against mean sea level. */
  tide: number
}

/** A quiet day, for when no reading comes. */
export const CALM: Sea = { angle: 6, length: 14, height: 0.07, period: 7.13, strength: 1, tide: 0 }

/** Mean sea level at the gauge, in metres above its zero. */
const MEAN = 0.862
/** The scene's own units for a metre of tide and a metre of wave. The waves are drawn at about a quarter of their height, or they would hide the name. */
const TIDE = 0.4
const WAVE = 0.065
/** The scene is much smaller than the sea, so its swell is shorter too. A longer period still means a longer wave. */
const LENGTH = 1.4
/** The steepest the swell may stand. The letters would tip over. */
const STEEP = 0.075

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The scene's sea for a reading. */
export function seaOf({ waves, tide }: Reading): Sea {
  const sea = { ...CALM }
  if (waves) {
    sea.period = clamp(waves.period, 5, 22)
    sea.length = LENGTH * sea.period
    sea.height = Math.min(WAVE * clamp(waves.height, 0.4, 6), (STEEP * sea.length) / (2 * Math.PI))
    if (waves.from !== undefined) {
      // The viewer looks north, at the beach.
      const towards = ((waves.from + 180) * Math.PI) / 180
      sea.angle = (Math.atan2(-Math.cos(towards), Math.sin(towards)) * 180) / Math.PI
    }
  }
  if (tide) sea.tide = TIDE * (clamp(tide.level, -0.6, 2.2) - MEAN)
  return sea
}

type Shape = readonly [angle: number, length: number, height: number]
/** The waves that ride on the swell and lift things with it. Their angles are against the swell's. */
const chop: Shape[] = [
  [-22, 9, 0.032],
  [24, 6.2, 0.02],
  [-44, 4.4, 0.012],
  [52, 3.4, 0.008],
  [-70, 2.6, 0.006],
]
/** Waves too small to lift anything. They only bend the light. */
const glitter = Array.from({ length: 12 }, (_, i): Shape => {
  const length = 2.2 * 0.77 ** i
  return [((i * 137.5) % 150) - 75, length, 0.003 * length ** 1.12]
})
export const LONG = 1 + chop.length
export const WAVES = LONG + glitter.length
/** How fast a wave gets lower with its distance from the viewer. */
export const FADE = 0.02

export interface Wave {
  x: number
  z: number
  speed: number
  phase: number
  height: number
}

/** Every wave on the water, the ones that lift things first. */
export function wavesOf({ angle, length, height, period, strength }: Sea): Wave[] {
  const lifting = [[angle, length, height] as const, ...chop.map(([turn, length, height]) => [angle + turn, length, height] as const)]
  return [...lifting.map(([angle, length, height]): Shape => [angle, length, height * strength]), ...glitter].map(([angle, length, height], i) => {
    const k = (2 * Math.PI) / length
    const turn = (angle * Math.PI) / 180
    return { x: k * Math.cos(turn), z: k * Math.sin(turn), speed: i ? 0.42 * Math.sqrt(9.8 * k) : (2 * Math.PI) / period, phase: i * 2.4, height }
  })
}

/** Height and slope of the waves that lift things, as far from the viewer as `far`, in step with the water shaders. */
export function swell(waves: readonly Wave[], x: number, z: number, far: number, time: number) {
  let [y, dx, dz] = [0, 0, 0]
  for (const wave of waves.slice(0, LONG)) {
    const at = wave.x * x + wave.z * z + wave.phase - wave.speed * time
    y += wave.height * Math.sin(at) * Math.exp(-far * FADE)
    dx += wave.height * wave.x * Math.cos(at)
    dz += wave.height * wave.z * Math.cos(at)
  }
  return { y, dx, dz }
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** The water on its way from one sea to another, `t` from 0 to 1. The old swell lies down before a new one gets up, and the tide creeps over. */
export function between(from: Sea, to: Sea, t: number): Sea {
  const same = from.angle === to.angle && from.length === to.length && from.height === to.height
  return { ...(t < 0.5 ? from : to), strength: same ? 1 : smooth(Math.abs(1 - 2 * t)), tide: from.tide + (to.tide - from.tide) * smooth(t) }
}

const clock = (at: Date) => at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Los_Angeles' })
const winds = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

/** The reading in words. When a source has gone quiet, they say so. */
export function report({ waves, tide }: Reading, now = Date.now()) {
  const swell = (word: string) => waves && `${Math.max(1, Math.round(waves.height * 3.281))} ft${word} every ${Math.round(waves.period)} seconds`
  const turning = tide?.next && (tide.next.type === 'high' ? 'rising' : 'falling')
  const hours = waves && Math.max(2, Math.round((now - waves.at.getTime()) / HOUR))
  const live = [swell(' waves'), turning && `tide ${turning}`].filter(Boolean).join(', ')

  return {
    /** For the front page. */
    sentence: waves?.state === 'stale' ? `Monterey Bay, ${hours} hours ago: ${swell(' waves')}.` : live && `Live from Monterey Bay: ${live}.`,
    waves: waves
      ? `${swell('')}${waves.from === undefined ? '' : `, from the ${winds[Math.round(waves.from / 45) % 8]}`}. The buoy reported this at ${clock(waves.at)}${waves.state === 'stale' ? `, ${hours} hours ago, and has been quiet since` : ''}.`
      : 'There is no recent reading from the buoy, so the scene shows a calm day.',
    tide: tide
      ? `${((Math.round(tide.level * 32.81) || 0) / 10).toFixed(1).replace('-', '−')} ft${tide.next ? `, ${turning} until ${clock(tide.next.at)}` : ''}. ${tide.state === 'fresh' ? `The gauge reported this at ${clock(tide.at)}.` : 'The gauge is quiet, so this comes from the predicted tides.'}`
      : 'There is no recent reading from the gauge, so the scene shows the average tide.',
  }
}
