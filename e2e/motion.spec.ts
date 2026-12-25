import { expect, test } from '@playwright/test'
import { brightness, CROSS, drift, DRIFT, flicker, POP, pop, release, ring, rock, ROCK, splash, surface, WAVE, type Row } from '../src/scripts/motion'

const LETTERS = 13
const HOUR = 3600

test.describe('the name coming out of the sea', () => {
  test('each letter starts under water, comes out once, drops back and settles', () => {
    expect(pop(0)).toBeLessThan(-1)
    let peak = -Infinity
    let low = Infinity
    let crossings = 0
    let before = pop(0)
    for (let age = 0.001; age < 3; age += 0.001) {
      const foot = pop(age)
      if (before * foot < 0) crossings++
      before = foot
      peak = Math.max(peak, foot)
      if (age > 0.6) low = Math.min(low, foot)
    }
    expect(crossings).toBe(2)
    expect(peak).toBeGreaterThan(0.15)
    expect(peak).toBeLessThan(0.45)
    expect(low).toBeGreaterThan(-0.2)
    expect(Math.abs(pop(3) + POP.rest)).toBeLessThan(0.01)
  })

  test('the foot goes through the surface soon after the letter is let go', () => {
    expect(CROSS).toBeGreaterThan(0.1)
    expect(CROSS).toBeLessThan(0.3)
    expect(pop(CROSS - 0.004) * pop(CROSS + 0.004)).toBeLessThan(0)
  })

  test('the letters follow each other closely, left to right, so the name comes out as one', () => {
    expect(release(0)).toBe(POP.start)
    for (let i = 1; i < LETTERS; i++) expect(release(i) - release(i - 1)).toBeCloseTo(POP.stagger, 9)
    expect(release(LETTERS - 1) - release(0)).toBeLessThan(0.6)
    expect(release(LETTERS - 1)).toBeLessThan(2.8)
  })

  test('the name hits the water when its middle does', () => {
    expect(splash(LETTERS)).toBeCloseTo(release(6) + CROSS, 9)
  })
})

test.describe('the ripple', () => {
  const name: Row = { left: -7.7, right: 7.7, z: 0, size: WAVE.size * 0.8, start: splash(LETTERS) }
  const boat = { x: -7.2, z: -28 }
  // On a phone the name stands in two rows, six letter heights apart.
  const bays = [
    { where: 'on a wide screen', name, boat },
    { where: 'on a phone', name: { ...name, left: -5, right: 5, z: -3, size: WAVE.size * 0.55 }, boat: { x: -5.9, z: -30 } },
  ]

  test('is flat before it starts, still strong at the boat, and gone soon after', () => {
    expect(ring(3, 0)).toEqual([0, 0])
    expect(ring(3, -1)).toEqual([0, 0])
    const strongest = (age: number) => {
      let best = 0
      for (let distance = 0; distance < 90; distance += 0.05) best = Math.max(best, Math.abs(ring(distance, age)[0]))
      return best
    }
    expect(strongest(0.5)).toBeGreaterThan(strongest(2))
    expect(strongest(2)).toBeGreaterThan(strongest(5))
    const reached = Math.abs(boat.z) / WAVE.speed
    expect(strongest(reached)).toBeGreaterThan(strongest(0.5) / 2)
    expect(strongest(30)).toBeLessThan(1e-3)
  })

  test('is one long, slow swell: many letters wide and several seconds in passing', () => {
    expect((2 * Math.PI) / WAVE.k).toBeGreaterThan(10)
    expect(WAVE.speed).toBeLessThan(5)
    let peak = 0
    for (let since = 0; since < 20; since += 0.01) peak = Math.max(peak, Math.abs(surface(boat.x, boat.z, since, name).y))
    let from = Infinity
    let to = 0
    for (let since = 0; since < 20; since += 0.01) {
      if (Math.abs(surface(boat.x, boat.z, since, name).y) > peak * 0.1) {
        from = Math.min(from, since)
        to = Math.max(to, since)
      }
    }
    expect(to - from).toBeGreaterThan(2)
  })

  for (const { where, name, boat } of bays) {
    test(`${where}, reaches the boat once, several seconds after the name comes out, and then the water is calm`, () => {
      const lean = (since: number) => {
        const { dx, dz } = surface(boat.x, boat.z, since, name)
        return Math.hypot(dx, dz)
      }
      const crests: number[] = []
      const bursts: [number, number][] = []
      let top = 0
      const height = (since: number) => surface(boat.x, boat.z, since, name).y
      for (let since = 0; since < 24; since += 0.01) {
        const slope = lean(since)
        top = Math.max(top, slope)
        if (height(since) > 0.08 && height(since) > height(since - 0.01) && height(since) >= height(since + 0.01)) crests.push(since)
        if (slope > 0.008) {
          if (bursts.length && since - bursts.at(-1)![1] < 0.8) bursts.at(-1)![1] = since
          else bursts.push([since, since])
        }
      }
      expect(crests).toHaveLength(1)
      expect(bursts).toHaveLength(1)
      expect(bursts[0]![0]).toBeGreaterThan(name.start + 3)
      expect(bursts[0]![0]).toBeLessThan(name.start + 8)
      expect(top).toBeGreaterThan(0.03)
      expect(top).toBeLessThan(0.3)
      expect(lean(24)).toBeLessThan(1e-3)
    })

    test(`${where}, rocks the boat slowly, a swing at a time, and then lets it rest`, () => {
      const full = { ...name, size: WAVE.size }
      let peak = 0
      let last = 0
      let side = 0
      const flips: number[] = []
      for (let since = 0; since < 30; since += 0.02) {
        const { heel } = rock(boat.x, boat.z, since, full)
        peak = Math.max(peak, Math.abs(heel))
        if (Math.abs(heel) > 0.005) {
          if (side && Math.sign(heel) !== side) flips.push(since)
          side = Math.sign(heel)
        }
        if (Math.abs(heel) > 0.02) last = since
      }
      expect(peak).toBeGreaterThan(0.08)
      expect(peak).toBeLessThan(0.2)
      expect(flips.length).toBeGreaterThanOrEqual(3)
      for (const [i, flip] of flips.slice(1, 4).entries()) expect(flip - flips[i]!).toBeGreaterThan(1.4)
      expect(last - name.start).toBeGreaterThan(8)
      expect(last).toBeLessThan(name.start + 18)
      expect(Math.abs(rock(boat.x, boat.z, 40, full).heel)).toBeLessThan(1e-6)
      expect(ROCK.zeta).toBeLessThan(0.5)
      expect((2 * Math.PI) / ROCK.omega).toBeGreaterThan(3)
    })
  }

  test('is nothing at all before the name hits the water', () => {
    expect(surface(boat.x, boat.z, name.start - 0.1, name)).toEqual({ y: 0, dx: 0, dz: 0 })
    expect(rock(boat.x, boat.z, 0, name)).toEqual({ heel: 0, pitch: 0 })
  })

  test('stays bounded all around the name', () => {
    for (let since = 0; since < 12; since += 0.25) {
      for (const x of [-12, -3, 0, 7, 12]) {
        for (const z of [-28, -17, -3, 1.2, 8]) {
          const { y, dx, dz } = surface(x, z, since, name)
          expect(Number.isFinite(y + dx + dz)).toBe(true)
          expect(Math.abs(y)).toBeLessThan(name.size * 1.5)
          expect(Math.hypot(dx, dz)).toBeLessThan(1)
        }
      }
    }
  })
})

test.describe('the sloop', () => {
  test('drifts right at a steady pace', () => {
    expect(drift(-4, 0, 30)).toBeCloseTo(-4)
    expect(drift(-4, 10, 30) - drift(-4, 0, 30)).toBeCloseTo(10 * DRIFT)
    expect(drift(-4, 100, 30) - drift(-4, 90, 30)).toBeCloseTo(10 * DRIFT)
    expect(DRIFT).toBeGreaterThan(0.05)
    expect(DRIFT).toBeLessThan(0.3)
  })

  test('goes out of the picture on the right and comes back in on the left', () => {
    const span = 20
    let wraps = 0
    let before = drift(0, 0, span)
    for (let time = 0.5; time < (4 * span) / DRIFT; time += 0.5) {
      const now = drift(0, time, span)
      expect(now).toBeGreaterThanOrEqual(-span)
      expect(now).toBeLessThan(span)
      if (now < before) {
        wraps++
        expect(before).toBeGreaterThan(span - 1)
        expect(now).toBeLessThan(-span + 1)
      }
      before = now
    }
    expect(wraps).toBe(2)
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
    const wrong = events.filter(({ letter, start, end, dips }) => {
      const short = dips.every(({ length, depth }) => length >= 0.03 && length <= 0.12 && depth > 0.25 && depth <= 1)
      return !(Number.isInteger(letter) && letter >= 0 && letter < LETTERS && dips.length >= 3 && dips.length <= 5 && end - start < 1.5 && short)
    })
    expect(wrong).toEqual([])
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
      const light: number[] = []
      for (let time = event.start - 0.2; time < event.end + 0.4; time += 0.005) light.push(brightness(event, time))
      const low = Math.min(...light)
      expect(low).toBeGreaterThanOrEqual(0)
      expect(low).toBeLessThan(0.7)
      expect(Math.max(...light)).toBeLessThanOrEqual(1)
      expect(brightness(event, event.start - 0.2)).toBe(1)
      expect(brightness(event, event.end + 0.4)).toBe(1)
    }
  })

  test('a paused scene is never left dim', () => {
    expect(flicker(60, LETTERS)).toBeUndefined()
  })
})
