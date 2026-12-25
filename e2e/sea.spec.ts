import { expect, test } from '@playwright/test'
import { POP } from '../src/scripts/motion'
import { between, CALM, parse, report, seaOf, swell, wavesOf, type Reading } from '../src/scripts/sea'
import { SHORE, shoreline } from '../src/scripts/shore'

const now = Date.parse('2026-12-25T00:00:00Z')
const answer = {
  waves: { state: 'fresh', at: '2026-12-24T23:30:00Z', height_m: 2.1, period_s: 17, from_deg: 292 },
  tide: { state: 'fresh', at: '2026-12-24T23:48:00Z', level_m: -0.174, trend: 'falling', next: { type: 'low', at: '2026-12-25T01:06:00Z', level_m: -0.559 } },
}
const waves = (height: number, period: number, from?: number): Reading => ({ waves: { state: 'fresh', at: new Date(now), height, period, from } })
const tide = (level: number): Reading => ({ tide: { state: 'fresh', at: new Date(now), level } })

test.describe('the reading', () => {
  test('comes out of the answer whole', () => {
    const { waves, tide } = parse(answer, now)
    expect(waves).toEqual({ state: 'fresh', at: new Date(answer.waves.at), height: 2.1, period: 17, from: 292 })
    expect(tide?.next).toEqual({ type: 'low', at: new Date(answer.tide.next.at), level: -0.559 })
  })

  test('leaves out what is missing or makes no sense', () => {
    for (const nothing of [undefined, null, 'soup', 7, [], {}, { waves: null, tide: 3 }, { waves: { state: 'unavailable' }, tide: { state: 'unavailable' } }]) expect(parse(nothing)).toEqual({})
    for (const wrong of [{ height_m: '2' }, { height_m: -1 }, { height_m: NaN }, { height_m: 99 }, { period_s: 0 }, { at: 'noon' }, { state: 'lovely' }]) expect(parse({ waves: { ...answer.waves, ...wrong } }, now)).toEqual({})
    expect(parse({ waves: { ...answer.waves, from_deg: 400 } }, now).waves?.from).toBeUndefined()
    expect(parse({ tide: { ...answer.tide, next: { type: 'middling' } } }, now).tide?.next).toBeUndefined()
  })

  test('is not live when it is old, whatever the answer calls it', () => {
    const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString()
    const seen = (hours: number) => parse({ waves: { ...answer.waves, at: at(hours) } }, now).waves?.state
    expect([-0.5, -2, -5, -24].map(seen)).toEqual(['fresh', 'fresh', 'stale', 'stale'])
    expect([-26, 2].map(seen)).toEqual([undefined, undefined])
    expect(parse({ waves: { ...answer.waves, at: '2000-01-01T00:00:00Z' }, tide: { ...answer.tide, at: '2000-01-01T00:00:00Z' } }, now)).toEqual({})
    const level = (hours: number) => parse({ tide: { ...answer.tide, at: at(hours) } }, now).tide?.level
    expect([-0.7, -3, 2].map(level)).toEqual([answer.tide.level_m, undefined, undefined])
    expect(parse({ tide: { ...answer.tide, next: { ...answer.tide.next, at: at(-2) } } }, now).tide?.next).toBeUndefined()
  })

  test('is put in plain words, with its age when it is old', () => {
    const fresh = report(parse(answer, now), now)
    expect(fresh.sentence).toBe('Live from Monterey Bay: 7 ft waves every 17 seconds, tide falling.')
    expect(fresh.waves).toBe('7 ft every 17 seconds, from the west. The buoy reported this at 3:30 PM.')
    expect(fresh.tide).toBe('−0.6 ft, falling until 5:06 PM. The gauge reported this at 3:48 PM.')
    const old = report(parse({ waves: { ...answer.waves, state: 'stale', at: '2026-12-24T13:00:00Z' }, tide: { ...answer.tide, state: 'predicted' } }, now), now)
    expect(old.sentence).toContain('11 hours ago')
    expect(old.waves).toContain('11 hours ago')
    expect(old.tide).toContain('predicted tides')
    expect(report(parse({ tide: answer.tide }, now), now).sentence).toBe('Live from Monterey Bay: tide falling.')
    expect(report(tide(-0.01), now).tide).toMatch(/^0\.0 ft\. /)
    expect(report({}, now).sentence).toBe('')
  })
})

test.describe('the sea', () => {
  test('is calm without a reading', () => {
    expect(seaOf({})).toEqual(CALM)
    expect(seaOf(tide(0.862)).tide).toBeCloseTo(0, 9)
  })

  test('keeps the real period from 5 to 22 seconds, and grows with the real waves', () => {
    expect([3, 5, 17, 22, 24].map((period) => seaOf(waves(2, period)).period)).toEqual([5, 5, 17, 22, 22])
    expect(seaOf(waves(2, 17)).length).toBeGreaterThan(seaOf(waves(2, 9)).length)
    expect(seaOf(waves(3, 13)).height).toBeGreaterThan(seaOf(waves(1, 13)).height)
    expect(seaOf(tide(2)).tide).toBeGreaterThan(seaOf(tide(0)).tide)
  })

  test('runs the way the real waves run, for a viewer who looks north', () => {
    const angle = (from: number) => seaOf(waves(2, 12, from)).angle
    expect(angle(270)).toBeCloseTo(0, 9) // from the west, to the right
    expect(angle(180)).toBeCloseTo(-90, 9) // from the south, away from the viewer
    expect(angle(292)).toBeCloseTo(22, 9)
  })

  // Forty-five days of the buoy: 0.8 to 5.1 m, 5 to 22 s, from 208 to 304 degrees.
  const real = [0.8, 1.8, 2.4, 3.7, 5.1].flatMap((height) => [5, 7, 10, 13, 17, 22].flatMap((period) => [208, 250, 286, 304].map((from) => ({ ...seaOf(waves(height, period, from)), name: `${height} m, ${period} s, ${from}°` }))))

  test('never bares the foot of a letter, or drowns one', () => {
    for (const sea of real) {
      const all = wavesOf(sea)
      let [least, most] = [Infinity, -Infinity]
      for (let time = 0; time < 40; time += 0.7) {
        for (let x = -7.2; x <= 7.2; x += 1.2) {
          const middle = swell(all, x, 0, 20, time)
          for (const side of [-0.55, 0.55]) {
            // coast.ts turns each letter by 0.8 of the slope under it.
            const foot = middle.y - POP.rest + side * middle.dx * 0.8
            const under = swell(all, x + side, 0, 20, time).y - foot
            least = Math.min(least, under)
            most = Math.max(most, under)
          }
        }
      }
      expect(least, sea.name).toBeGreaterThan(0)
      expect(most, sea.name).toBeLessThan(0.12)
    }
  })

  test('turns to a new reading without a jump', () => {
    const [from, to] = [CALM, seaOf({ ...waves(4, 16, 300), ...tide(-0.5) })]
    expect(between(from, to, 0)).toEqual(from)
    expect(between(from, to, 1)).toEqual(to)
    expect(between(from, to, 0.5).strength).toBe(0)
    let before = between(from, to, 0)
    for (let t = 0.01; t <= 1; t += 0.01) {
      const at = between(from, to, t)
      expect(Math.abs(at.height * at.strength - before.height * before.strength)).toBeLessThan(0.02)
      expect(at.tide).toBeLessThanOrEqual(before.tide)
      before = at
    }
  })

  test('does not lie down when only the tide moves', () => {
    const [from, to] = [seaOf({ ...waves(2, 13, 280), ...tide(0.4) }), seaOf({ ...waves(2, 13, 280), ...tide(0.5) })]
    for (const t of [0, 0.3, 0.5, 0.8, 1]) expect(between(from, to, t).strength).toBe(1)
  })
})

test.describe('the foam', () => {
  /** A pyramid three units wide at the water when it stands at zero, with its tip one unit up. */
  const [tip, rim] = [[0, 1, 1], [[-3, -1, -2], [3, -1, -2], [3, -1, 4], [-3, -1, 4]]]
  const pyramid = new Float32Array(rim.flatMap((corner, i) => [...tip, ...corner, ...rim[(i + 1) % 4]!]))
  const [across, down] = SHORE.cells

  test('follows the edge of the water, whatever its height', () => {
    const row = Math.floor(((1 - SHORE.low[1]) / SHORE.size[1]) * down)
    for (const [height, edge] of [[0, 1.5], [-0.5, 2.25], [0.5, 0.75]] as const) {
      const map = shoreline(pyramid, height)
      expect(map.length).toBe(across * down)
      for (let column = 0; column < across; column++) {
        const x = SHORE.low[0] + ((column + 0.5) / across) * SHORE.size[0]
        if (x > edge) expect((map[row * across + column]! / 255) * SHORE.far).toBeCloseTo(Math.min(SHORE.far, x - edge), 1)
      }
    }
  })

  test('is nowhere when nothing breaks the surface', () => {
    expect(shoreline(pyramid, 2).every((value) => value === 255)).toBe(true)
  })
})
