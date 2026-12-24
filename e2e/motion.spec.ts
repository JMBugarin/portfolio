import { expect, test } from '@playwright/test'
import { brightness, flicker, POP, pop, release, ring, SPLASHES, surface, type Source, WAVE } from '../src/scripts/motion'

const LETTERS = 13
const HOUR = 3600

test.describe('a letter popping out of the sea', () => {
  test('starts under water, comes out, falls back and settles', () => {
    expect(pop(0)).toBeLessThan(-1)
    let peak = -Infinity
    let dip = Infinity
    for (let age = 0; age < 3; age += 0.005) {
      const foot = pop(age)
      if (age < 0.6) peak = Math.max(peak, foot)
      else if (age < 1.2) dip = Math.min(dip, foot)
    }
    expect(peak).toBeGreaterThan(0.3)
    expect(peak).toBeLessThan(0.9)
    expect(dip).toBeLessThan(-0.1)
    expect(Math.abs(pop(3) + POP.rest)).toBeLessThan(0.01)
  })

  test('splashes where the foot crosses the surface, hardest first', () => {
    expect(SPLASHES.length).toBeGreaterThanOrEqual(2)
    expect(SPLASHES[0]!.power).toBe(1)
    expect(SPLASHES[0]!.age).toBeGreaterThan(0.1)
    expect(SPLASHES[0]!.age).toBeLessThan(0.3)
    for (const [i, { age, power }] of SPLASHES.entries()) {
      expect(Math.sign(pop(age - 0.004) * pop(age + 0.004))).toBe(-1)
      if (i) {
        expect(age).toBeGreaterThan(SPLASHES[i - 1]!.age)
        expect(power).toBeLessThan(SPLASHES[i - 1]!.power)
      }
    }
  })

  test('letters are let go one after another, left to right', () => {
    expect(release(0)).toBe(POP.start)
    for (let i = 1; i < LETTERS; i++) expect(release(i) - release(i - 1)).toBeCloseTo(POP.stagger, 9)
    expect(release(LETTERS - 1)).toBeLessThan(2.8)
  })
})

test.describe('rings on the water', () => {
  test('a ring is flat before it starts and thins out as it travels', () => {
    expect(ring(3, 0)).toEqual([0, 0])
    expect(ring(3, -1)).toEqual([0, 0])
    const strongest = (age: number) => {
      let best = 0
      for (let distance = 0; distance < 40; distance += 0.05) best = Math.max(best, Math.abs(ring(distance, age)[0]))
      return best
    }
    expect(strongest(0.5)).toBeGreaterThan(strongest(2))
    expect(strongest(2)).toBeGreaterThan(strongest(5))
    expect(ring(0, 3)[0]).toBeCloseTo(0, 6)
  })

  const name: Source[] = Array.from({ length: LETTERS }, (_, i) => ({ x: (i - 6) * 1.5, z: 0, half: 0.6, scale: 1, release: release(i) }))
  const boat = { x: 0.6, z: -17 }
  const tilt = (since: number) => {
    const { dx, dz } = surface(boat.x, boat.z, since, name)
    return Math.hypot(dx, dz)
  }

  test('the name sends rings to the boat after a few seconds, and then the boat rests', () => {
    let first = Infinity
    let last = 0
    let top = 0
    for (let since = 0; since < 20; since += 0.02) {
      const lean = tilt(since)
      top = Math.max(top, lean)
      if (lean > 0.01) {
        first = Math.min(first, since)
        last = since
      }
    }
    expect(first).toBeGreaterThan(2.5)
    expect(first).toBeLessThan(5)
    expect(top).toBeGreaterThan(0.05)
    expect(top).toBeLessThan(0.4)
    expect(last).toBeLessThan(11)
    expect(tilt(20)).toBeLessThan(1e-3)
  })

  test('an empty sea has no rings', () => {
    expect(surface(0, -17, 4, [])).toEqual({ y: 0, dx: 0, dz: 0 })
    expect(surface(0.6, -17, 0, name)).toEqual({ y: 0, dx: 0, dz: 0 })
  })

  test('rings keep their size on the sea around the name', () => {
    for (let since = 0; since < 12; since += 0.25) {
      for (const x of [-12, -3, 0, 7, 12]) {
        const { y, dx, dz } = surface(x, 1.2, since, name)
        expect(Number.isFinite(y + dx + dz)).toBe(true)
        expect(Math.abs(y)).toBeLessThan(WAVE.size * 13 * 2)
        expect(Math.hypot(dx, dz)).toBeLessThan(2)
      }
    }
  })
})

test.describe('a loose bulb', () => {
  const found = new Map<number, ReturnType<typeof flicker>>()
  for (let since = 4; since < 4 + HOUR; since += 0.01) {
    const event = flicker(since, LETTERS)
    if (event) found.set(event.start, event)
  }
  const events = [...found.values()].sort((a, b) => a.start - b.start)

  test('one letter at a time, every few seconds and not too often', () => {
    expect(events.length).toBeGreaterThan(500)
    expect(events.length).toBeLessThan(900)
    const gaps = events.slice(1).map((event, i) => event.start - events[i]!.end)
    expect(Math.min(...gaps)).toBeGreaterThan(1.5)
    expect(Math.max(...gaps)).toBeLessThan(30)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeGreaterThan(3)
    expect(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length).toBeLessThan(8)
  })

  test('each event is a handful of short dips on one existing letter', () => {
    for (const { letter, start, end, dips } of events) {
      expect(Number.isInteger(letter)).toBe(true)
      expect(letter).toBeGreaterThanOrEqual(0)
      expect(letter).toBeLessThan(LETTERS)
      expect(dips.length).toBeGreaterThanOrEqual(3)
      expect(dips.length).toBeLessThanOrEqual(5)
      expect(end - start).toBeLessThan(1.5)
      for (const { length, depth } of dips) {
        expect(length).toBeGreaterThanOrEqual(0.03)
        expect(length).toBeLessThanOrEqual(0.12)
        expect(depth).toBeGreaterThan(0.25)
        expect(depth).toBeLessThanOrEqual(1)
      }
    }
  })

  test('over time every letter gets its turn, and no letter hogs it', () => {
    const turns = new Array<number>(LETTERS).fill(0)
    for (const { letter } of events) turns[letter]!++
    expect(Math.min(...turns)).toBeGreaterThan(0)
    expect(Math.max(...turns)).toBeLessThan((events.length * 2) / LETTERS)
  })

  test('is the same every time', () => {
    for (const since of [4.1, 9.7, 60, 1234.5]) expect(flicker(since, LETTERS)).toEqual(flicker(since, LETTERS))
  })

  test('the lamp dips and comes back, and never goes above full', () => {
    for (const event of events.slice(0, 200)) {
      let low = 1
      for (let time = event.start - 0.2; time < event.end + 0.4; time += 0.005) {
        const light = brightness(event, time)
        expect(light).toBeGreaterThanOrEqual(0)
        expect(light).toBeLessThanOrEqual(1)
        low = Math.min(low, light)
      }
      expect(low).toBeLessThan(0.7)
      expect(brightness(event, event.start - 0.2)).toBe(1)
      expect(brightness(event, event.end + 0.4)).toBe(1)
    }
  })

  test('a paused scene is never left dim', () => {
    expect(flicker(60, LETTERS)).toBeUndefined()
  })
})
