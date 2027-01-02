import { test as base, expect, type Browser, type Page, type Route } from '@playwright/test'
import { inflateSync } from 'node:zlib'
import sharp from 'sharp'

const HOUR = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()
const silent = { waves: { state: 'unavailable' }, tide: { state: 'unavailable' } }
const swell = { state: 'fresh', at: ago(0.5), height_m: 2.1, period_s: 17, from_deg: 292 }
const low = { state: 'fresh', at: ago(0.1), level_m: -0.592, trend: 'falling', next: { type: 'low', at: ago(-1), level_m: -0.6 } }

/** Answers for the service that reads the buoy, so that no test depends on the weather. Without an answer it is down. */
const say = (page: Page, answer?: object, status = 200) =>
  page.route('**/v1/sea', (route) => (answer ? route.fulfill({ status, json: answer, headers: { 'access-control-allow-origin': '*' } }) : route.abort()))

const test = base.extend<object, { browser: Browser }>({
  browser: [
    async ({ browser }, use) => {
      const open = browser.newContext.bind(browser)
      browser.newContext = async (options) => {
        const context = await open(options)
        await context.route('**/v1/sea', (route) => route.fulfill({ json: silent, headers: { 'access-control-allow-origin': '*' } }))
        // The theme follows the real sun. Here it is day, or night for a dark page, unless a test brings its own time zone.
        if (!options?.timezoneId)
          await context.addInitScript((now) => Object.defineProperty(window, 'sunset', { get: () => () => now, set() {} }), options?.colorScheme === 'dark' ? 1 : 0)
        return context
      }
      await use(browser)
    },
    { scope: 'worker' },
  ],
})

/** Pacer leads the homepage. The remaining cards follow first commit dates, newest first. */
const projects = ['pacer', 'internship-radar', 'parity', 'classmap-transit', 'tilelens', 'classmap']
const pages = ['/', '/bay/', ...projects.map((id) => `/projects/${id}/`)]
const phone = { width: 390, height: 844 }
const picture = /^My name in marquee letters/
/** The warnings of a browser that loses its graphics, and Firefox's advice about drawing without a buffer and unpacking a stream. */
const known = /CONTEXT_LOST_WEBGL|WebGL context was lost|without vertex attrib 0 array|execution of microtasks/

function problemsOn(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    const [type, text] = [message.type(), message.text()]
    if (type === 'error' || (type === 'warning' && !known.test(text))) problems.push(text)
  })
  return problems
}

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const theme = (page: Page) => page.getByRole('banner').getByRole('button')

test('features Pacer, then lists the remaining projects newest first with a metric on every card', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Joshua Bugarin')
  const cards = page.locator('.cards li')
  expect(await cards.locator('h3 a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(
    projects.map((id) => `/projects/${id}/`),
  )
  const sizes = await cards.evaluateAll((all) => all.map((card) => `${card.clientWidth}x${card.clientHeight}`))
  expect(new Set(sizes).size).toBe(1)
  const months = await cards.locator('.stack').evaluateAll((all) => all.map((el) => new Date(`1 ${el.textContent!.split(' · ')[0]} UTC`).getTime()))
  for (const card of await cards.all()) await expect(card.locator('p').first()).toContainText(/\d/)
  expect(months.slice(1).every((time, i) => i === 0 || time <= months[i]!)).toBe(true)
  await cards.nth(3).click({ position: { x: 40, y: 40 } })
  await expect(page).toHaveURL(/\/projects\/classmap-transit\/$/)
})

test('the same drawing of me is the icon, the portrait and the favicon, and it blinks', async ({ page }) => {
  await page.goto('/')
  const hair = 'path[fill="#2a1e19"]'
  const [brand, about] = [page.locator('.brand svg'), page.getByRole('img', { name: /messy dark hair and glasses/ })]
  await expect(about).toHaveCount(1)
  const drawn = await Promise.all([brand, about].map((svg) => svg.locator(hair).first().getAttribute('d')))
  expect(drawn[0]).toBeTruthy()
  expect(drawn[0]).toBe(drawn[1])
  expect((await (await page.request.get('/favicon.svg')).text()).includes(drawn[0]!)).toBe(true)
  for (const svg of [brand, about]) expect(await svg.locator('.eyes').evaluate((eyes) => getComputedStyle(eyes).animationName)).not.toBe('none')
  await expect(brand).toHaveAttribute('aria-hidden', 'true')
})

test('the projects show on the first screen, sharp', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.cards li').first()).toBeInViewport()
  const filters = await page.locator('#projects *, #about *').evaluateAll((all) => [...new Set(all.map((el) => getComputedStyle(el).filter))])
  expect(filters).toEqual(['none'])
})

test('Latest work opens the newest project from the hero and navigation', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('main').getByRole('link', { name: 'See my projects' })).toHaveCount(0)
  const latest = page.getByRole('link', { name: 'Internship Radar', exact: true })
  const url = await latest.evaluate((link: HTMLAnchorElement) => link.href)
  const title = await latest.innerText()
  await page.getByRole('main').getByRole('link', { name: 'Latest work' }).click()
  await expect(page).toHaveURL(url)
  await expect(page.locator('h1')).toHaveText(title)

  await page.goto('/projects/parity/')
  await expect(page.locator('.onward .cards li')).toHaveCount(3)
  await page.getByRole('banner').getByRole('link', { name: 'Latest work' }).click()
  await expect(page).toHaveURL(url)
  await expect(page.locator('h1')).toHaveText(title)
})

test('the scene arrives on a fresh visit and is simply there on the way back', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/fresh/)
  await page.locator('.cards a').first().click()
  await expect(page.locator('html')).not.toHaveClass(/fresh/)
  await page.getByRole('banner').getByRole('link', { name: 'Joshua Bugarin, home' }).click()
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await expect(page.locator('html')).not.toHaveClass(/fresh/)
})

test('one page fades into the next', async ({ page, browserName }) => {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  await page.addInitScript(() => addEventListener('pagereveal', ({ viewTransition }) => (document.documentElement.dataset.fades = String(!!viewTransition))))
  await page.goto('/')
  for (const [link, title] of [['How I made this', /^How I made this/], ['About', /^Joshua Bugarin/], ['How I made this', /^How I made this/]] as const) {
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })) // the scene sleeps while it is off screen
    await expect(page.locator('.scene')).toHaveClass(/live/)
    await page.getByRole('link', { name: link, exact: true }).click()
    await expect(page).toHaveTitle(title)
    // Firefox can't fade between pages yet, so there the next one just appears.
    if (browserName !== 'firefox') await expect(page.locator('html')).toHaveAttribute('data-fades', 'true')
  }
  expect(problems).toEqual([])
})

test('a reload at the top stays at the top', async ({ page }) => {
  for (const path of ['/projects/pacer/', '/']) {
    await page.goto(path)
    await page.waitForTimeout(1200) // until everything has arrived
    await page.reload()
    await page.waitForTimeout(600)
    expect(await page.evaluate(() => scrollY), path).toBe(0)
  }
})

test('every internal link and file resolves', async ({ page, request }) => {
  const found = new Set<string>()
  for (const path of pages) {
    await page.goto(path)
    for (const url of await page.evaluate(() =>
      [...document.querySelectorAll('a[href], source[src], video[poster]')].map(
        (el) => el.getAttribute('href') ?? el.getAttribute('src') ?? el.getAttribute('poster')!,
      ),
    )) {
      if (url.startsWith('/')) found.add(url.split('#')[0]!)
      if (url.startsWith('#')) await expect(page.locator(url), `${path} ${url}`).toHaveCount(1)
    }
  }
  expect(found.size).toBeGreaterThan(20)
  for (const url of found) expect((await request.get(url)).status(), url).toBe(200)
})

test('the name moves, and the button stops it', async ({ page }) => {
  await page.goto('/')
  const frame = async () => (await page.screenshot({ clip: { x: 0, y: 260, width: 1100, height: 330 } })).toString('base64')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await page.locator('.scene canvas').evaluate(async (el) => void (await Promise.all(el.getAnimations().map((fade) => fade.finished))))
  await expect(page.locator('.scene a')).toHaveCount(0)
  const first = await frame()
  await page.waitForTimeout(300)
  expect(await frame()).not.toBe(first)

  await page.getByRole('button', { name: 'Pause the motion' }).click()
  await page.waitForTimeout(300)
  const held = await frame()
  await page.waitForTimeout(300)
  expect(await frame()).toBe(held)
  await expect(page.getByRole('button', { name: 'Play the motion' })).toBeVisible()
})

test('pausing during the arrival still leaves the whole name in view', { tag: '@desktop' }, async ({ page }) => {
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      const button = document.querySelector<HTMLButtonElement>('.motion:not([hidden])')
      if (!button) return
      observer.disconnect()
      button.click()
    }).observe(document, { subtree: true, childList: true, attributeFilter: ['hidden'] })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Play the motion' })).toBeVisible()
  await page.waitForTimeout(1000) // the scene fades in
  // The letters are coral and the sea is teal. Without the letters, the strip would match the open water beside it.
  const warmth = async (clip: { x: number; y: number; width: number; height: number }) => {
    const { channels } = await sharp(await page.screenshot({ clip })).stats()
    return channels[0]!.mean - channels[2]!.mean
  }
  const name = await warmth({ x: 130, y: 500, width: 440, height: 40 })
  const water = await warmth({ x: 10, y: 500, width: 100, height: 40 })
  expect(name - water).toBeGreaterThan(25)
})

test('the front page says what the buoy and the gauge read, and how old an old reading is', async ({ page }) => {
  const line = page.locator('.caption')
  await say(page, { waves: swell, tide: low })
  await page.goto('/')
  await expect(line).toHaveText('Live from Monterey Bay: 7 ft waves every 17 seconds, tide falling. How I made this')

  await say(page, { waves: { ...swell, state: 'stale', at: ago(5) }, tide: low })
  await page.reload()
  await expect(line).toHaveText('Monterey Bay, 5 hours ago: 7 ft waves every 17 seconds. How I made this')

  const nothing: [answer?: object, status?: number][] = [
    [silent],
    [],
    [{ waves: 'soup', tide: { state: 'fresh', at: 'yesterday', level_m: null } }],
    [{ waves: { ...swell, at: '2000-01-01T00:00:00Z' }, tide: { ...low, at: ago(3) } }],
    [{ waves: swell, tide: low }, 503],
  ]
  for (const [answer, status] of nothing) {
    await say(page, answer, status)
    await page.reload()
    await expect(page.locator('.scene')).toHaveClass(/live/)
    await expect(line).toHaveText('How I made this')
  }
})

test('on a phone, the reading arrives without moving the page', async ({ browser }) => {
  const page = await browser.newPage({ viewport: phone })
  let send = () => {}
  const later = new Promise<void>((done) => (send = done))
  await page.route('**/v1/sea', async (route) => {
    await later
    await route.fulfill({ json: { waves: swell, tide: low }, headers: { 'access-control-allow-origin': '*' } })
  })
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  const heading = page.getByRole('heading', { name: 'Projects', exact: true })
  const before = await heading.boundingBox()
  send()
  await expect(page.locator('.caption')).toContainText('tide falling')
  expect(await heading.boundingBox()).toEqual(before)
  await page.close()
})

test('low tide uncovers the jetty', { tag: '@desktop' }, async ({ browser }) => {
  // Weed grows on the stones that stand in the water most of the time. It is greener than any other stone.
  const weed = async (level: number) => {
    const page = await browser.newPage()
    await say(page, { waves: swell, tide: { ...low, level_m: level } })
    // The scene comes after the reading, so the water starts at its height instead of creeping there.
    await page.route('**/coast*.bin', async (route) => {
      await expect(page.locator('.caption')).toContainText('tide falling')
      await route.continue()
    })
    await page.goto('/')
    await expect(page.locator('.scene')).toHaveClass(/live/)
    await page.waitForTimeout(1000)
    const { data, info } = await sharp(await page.screenshot({ clip: { x: 860, y: 370, width: 340, height: 70 } })).raw().toBuffer({ resolveWithObject: true })
    await page.close()
    let green = 0
    for (let i = 0; i < data.length; i += info.channels) if (data[i + 1]! - data[i]! > 14 && data[i + 1]! < 165) green++
    return green
  }
  const [out, half, full] = await Promise.all([weed(-0.592), weed(0.862), weed(2.1)])
  expect(out).toBeGreaterThan(3 * Math.max(half, full))
})

/** Where the pointer finds something it can take hold of, along a line across the picture. */
async function find(page: Page, cursor: string, y: number) {
  const found = await page.locator('.scene canvas').evaluate(
    (el, { cursor, y }) =>
      Array.from({ length: 64 }, (_, i) => 10 + i * 20).filter((clientX) => {
        el.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY: y }))
        return el.style.cursor === cursor
      }),
    { cursor, y },
  )
  expect(found.length, cursor).toBeGreaterThan(1)
  return (found[0]! + found.at(-1)!) / 2
}

/** Notes on the page when the horn sounds, and keeps it off the speakers. */
const hear = (page: Page) =>
  page.addInitScript(() => {
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      document.documentElement.dataset.horn = 'sounded'
      this.disconnect()
      start.call(this, when)
    }
  })

test('on a phone, a tap finds the boat and the lighthouse where they are drawn', async ({ browser }) => {
  const page = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true })
  await hear(page)
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  const html = page.locator('html')
  await page.waitForTimeout(1500)
  await page.touchscreen.tap(195, 330) // the sky between them
  await page.touchscreen.tap(125, 445) // the hull
  await expect(html).toHaveAttribute('data-horn', 'sounded')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await page.touchscreen.tap(273, 430) // the foot of the tower
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.close()
})

test('the boat can be pulled along and sounds its horn, and the lighthouse turns day into night', async ({ page }) => {
  await hear(page)
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  const html = page.locator('html')
  const boat = await find(page, 'grab', 360)
  await page.mouse.move(boat, 360)
  await page.mouse.down()
  await page.mouse.move(boat + 220, 360, { steps: 8 })
  await page.waitForTimeout(1200)
  await page.mouse.up()
  const now = await find(page, 'grab', 360)
  expect(now - boat).toBeGreaterThan(180)
  expect(await html.getAttribute('data-horn')).toBeNull()
  await page.mouse.click(now, 360)
  await expect(html).toHaveAttribute('data-horn', 'sounded')
  await page.mouse.click(await find(page, 'pointer', 300), 300)
  await expect(html).toHaveAttribute('data-theme', 'dark')
})

test('the keyboard can pull the boat and sound its horn', { tag: '@desktop' }, async ({ page, browserName }) => {
  // In Safari, Tab skips buttons unless Option is down.
  const tab = browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  await hear(page)
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  const html = page.locator('html')
  const helm = page.getByRole('button', { name: /^Sailboat/ })
  const shown = () => helm.evaluate((el) => getComputedStyle(el).clipPath === 'none')
  expect(await shown()).toBe(false)
  const boat = await find(page, 'grab', 360)
  await page.getByRole('button', { name: 'Pause the motion' }).focus()
  await page.keyboard.press(tab)
  await expect(helm).toBeFocused()
  await expect(helm).toBeInViewport({ ratio: 1 })
  expect(await shown()).toBe(true)
  await page.keyboard.press('Space')
  await expect(html).toHaveAttribute('data-horn', 'sounded')
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(700)
  }
  expect((await find(page, 'grab', 360)) - boat).toBeGreaterThan(180)
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(900)
  expect((await find(page, 'grab', 360)) - boat).toBeLessThan(260)
  await page.keyboard.press(tab)
  expect(await shown()).toBe(false)
})

test('the bulbs are dark by day and lit by night', async ({ browser }) => {
  const lit = async (colorScheme: 'light' | 'dark') => {
    const page = await browser.newPage({ colorScheme })
    await page.goto('/')
    await expect(page.locator('.scene')).toHaveClass(/live/)
    await page.waitForTimeout(3000)
    const { data, info } = await sharp(await page.screenshot({ clip: { x: 110, y: 440, width: 1040, height: 85 } })).raw().toBuffer({ resolveWithObject: true })
    await page.close()
    let warm = 0
    for (let i = 0; i < data.length; i += info.channels) {
      const [red, green, blue] = [data[i]!, data[i + 1]!, data[i + 2]!]
      if (red > 250 && red - green > 7 && green > 222 && blue > 180 && blue < 222) warm++
    }
    return warm
  }
  const [day, night] = await Promise.all([lit('light'), lit('dark')])
  expect(day).toBeLessThan(20)
  expect(night).toBeGreaterThan(200)
})

test('a machine that is too slow for the live scene gets the still picture', async ({ page }) => {
  await page.addInitScript(() => {
    const next = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (draw) => setTimeout(() => next(draw), 250)
  })
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await expect(page.locator('.scene')).toHaveClass(/still/, { timeout: 20_000 })
  await expect(page.getByRole('img', { name: picture })).toBeVisible()
  await expect(page.locator('.motion')).toBeHidden()
})

test('after hours with the lid closed the scene is as sharp as before, and asks for a new reading', async ({ page }) => {
  let asked = 0
  let up = true
  const start = Date.now()
  let later = 0
  const then = (hours: number) => new Date(start + later + hours * HOUR).toISOString()
  await page.route('**/v1/sea', (route) => {
    asked++
    const answer = { waves: { ...swell, at: then(-0.5) }, tide: { ...low, at: then(-0.1), next: { ...low.next, at: then(1) } } }
    return up ? route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*' } }) : route.abort()
  })
  await page.clock.install({ time: start })
  await page.goto('/')
  const scene = page.locator('.scene')
  await expect(scene).toHaveClass(/live/)
  await page.clock.pauseAt(start + 60_000)
  await page.clock.runFor(1_000)
  const width = () => scene.locator('canvas').evaluate((el: HTMLCanvasElement) => el.width)
  const before = await width()
  expect(asked).toBe(1)
  later = 3 * HOUR
  await page.clock.fastForward(later)
  await page.clock.runFor(6_000)
  await expect(scene).toHaveClass(/live/)
  expect(await width()).toBe(before)
  expect(asked).toBe(2)

  // When the service can't be reached, the last reading goes away until it can.
  up = false
  await page.clock.fastForward(610_000)
  await expect(page.locator('.caption')).toHaveText('How I made this')
  up = true
  await page.clock.fastForward(61_000)
  await expect(page.locator('.caption')).toContainText('Live from Monterey Bay')
})

test('the page behind the scene wipes between the picture and its wireframe', { tag: '@desktop' }, async ({ page }) => {
  await say(page, { waves: swell, tide: low })
  await page.goto('/bay/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await expect(page.locator('.now')).toContainText('7 ft every 17 seconds, from the west')
  await expect(page.locator('.now')).toContainText('−1.9 ft, falling until')
  await page.waitForTimeout(1000)
  // The wireframe is drawn on paper, and the picture has a sky.
  const sky = async (x: number) => {
    const { channels } = await sharp(await page.screenshot({ clip: { x, y: 90, width: 60, height: 10 } })).stats()
    return channels[2]!.mean - channels[0]!.mean
  }
  expect(await sky(620)).toBeGreaterThan(20)
  expect(await sky(1200)).toBeLessThan(0)
  const wipe = page.getByRole('slider', { name: /wireframe/ })
  await wipe.press('End')
  await expect.poll(() => sky(1150)).toBeGreaterThan(20)
  await wipe.press('Home')
  await expect.poll(() => sky(620)).toBeLessThan(0)
})

for (const paused of [false, true]) {
  test(`the scene comes back after losing its graphics context while ${paused ? 'paused' : 'playing'}`, async ({ page }) => {
    const problems = problemsOn(page)
    await page.goto('/')
    const scene = page.locator('.scene')
    const canvas = scene.locator('canvas')
    await expect(scene).toHaveClass(/live/)
    if (paused) await page.getByRole('button', { name: 'Pause the motion' }).click()
    const context = await canvas.evaluateHandle((el: HTMLCanvasElement) => el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!)
    await context.evaluate((lost) => lost.loseContext())
    await expect(scene).not.toHaveClass(/live/)
    await expect(canvas).toBeHidden()
    await expect(scene.getByRole('img', { name: picture })).toBeVisible()
    await context.evaluate((lost) => lost.restoreContext())
    await expect(scene).toHaveClass(/live/)
    await expect(scene.locator('img')).toBeHidden()
    expect((await canvas.screenshot()).length).toBeGreaterThan(100_000)
    await expect(page.getByRole('button', { name: paused ? 'Play the motion' : 'Pause the motion' })).toBeVisible()
    expect(problems).toEqual([])
  })
}

async function restoreDuringLoad(page: Page) {
  const canvas = page.locator('.scene canvas')
  await canvas.evaluate(async (el: HTMLCanvasElement) => {
    const context = el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!
    const lost = new Promise((done) => el.addEventListener('webglcontextlost', done, { once: true }))
    context.loseContext()
    await lost
    await new Promise((done) => setTimeout(done, 250))
    context.restoreContext()
  })
  await expect(page.locator('.scene')).toHaveClass(/live/)
}

test('a late mesh cannot replace the recovered scene', async ({ page }) => {
  const problems = problemsOn(page)
  const first = new Promise<Route>((resolve) => {
    void page.route('**/*.bin', (route) => resolve(route), { times: 1 })
  })
  await page.goto('/')
  const route = await first
  const response = await route.fetch()
  await page.waitForTimeout(600)
  await restoreDuringLoad(page)
  const canvas = page.locator('.scene canvas')
  expect((await canvas.screenshot()).length).toBeGreaterThan(100_000)
  await route.fulfill({ response })
  await page.waitForTimeout(500)
  expect((await canvas.screenshot()).length).toBeGreaterThan(100_000)
  expect(problems).toEqual([])
})

test('shader polling stops when the context is lost during compilation', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox has no KHR_parallel_shader_compile, so the scene never polls')
  await page.addInitScript(() => {
    const prototype = WebGL2RenderingContext.prototype
    const get = prototype.getProgramParameter
    let pending: WebGLProgram | undefined
    let completion: number | undefined
    let polls = 0
    prototype.getProgramParameter = function (program, parameter) {
      completion ??= this.getExtension('KHR_parallel_shader_compile')!.COMPLETION_STATUS_KHR
      if (parameter === completion) {
        pending ??= program
        if (program === pending) {
          document.documentElement.dataset.polls = String(++polls)
          return false
        }
      }
      return get.call(this, program, parameter)
    }
  })
  await page.goto('/')
  const polls = () => page.locator('html').getAttribute('data-polls')
  await expect.poll(async () => Number(await polls())).toBeGreaterThan(1)
  await restoreDuringLoad(page)
  const count = await polls()
  await page.waitForTimeout(200)
  expect(await polls()).toBe(count)
})

test('asking for less motion stops the scene on an open page', async ({ page }) => {
  await page.goto('/')
  const scene = page.locator('.scene')
  await expect(scene).toHaveClass(/live/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(scene).not.toHaveClass(/live/)
  await expect(page.locator('.motion')).toBeHidden()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(scene).toHaveClass(/live/)
})

for (const reducedMotion of ['reduce', 'no-preference'] as const) {
  test(`the whole name fits in any window, motion: ${reducedMotion}`, async ({ browser, baseURL }) => {
    const sizes = [[320, 200], [320, 480], [375, 553], [390, 664], [430, 932], [667, 331], [1366, 650], [1536, 600], [1920, 650], [2560, 1300]] as const
    await Promise.all(
      sizes.map(async ([width, height]) => {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion })
        await page.goto('/', { waitUntil: 'networkidle', referer: `${baseURL}/projects/` }) // on the way back nothing arrives, so the name is at rest
        const scene = page.locator('.scene')
        if (reducedMotion === 'no-preference') await expect(scene).toHaveClass(/live/)
        await page.waitForTimeout(700)
        const box = (await scene.boundingBox())!
        // The letters are coral, and only pale sand and the line of text on it may touch the bottom edge. The pause button and the slider lie on the sand.
        const strip = await page.screenshot({ fullPage: true, style: '.caption, .dial { visibility: hidden }', clip: { x: 0, y: box.y + box.height - 12, width: width * 0.8, height: 12 } })
        expect((await sharp(strip).stats()).channels[2]!.min, `${width}x${height}`).toBeGreaterThan(200)
        // Where the frame in site.css puts the top of the first row of letters
        const frame = (await page.locator('.frame').boundingBox())!
        const top = frame.y + frame.height * (frame.width > frame.height ? 0.66 : 0.73)
        const pitch = (await page.locator('.pitch').boundingBox())!
        expect(pitch.y + pitch.height, `${width}x${height}`).toBeLessThan(top)
        await page.close()
      }),
    )
  })
}

test('reduced motion and missing WebGL get the still picture', async ({ browser }) => {
  const calm = await browser.newPage({ reducedMotion: 'reduce' })
  const plain = await browser.newPage()
  await plain.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null))
  for (const page of [calm, plain]) {
    await page.goto('/', { waitUntil: 'networkidle' })
    await expect(page.locator('.scene')).not.toHaveClass(/live/)
    await expect(page.getByRole('img', { name: picture })).toBeVisible()
    await expect(page.locator('.motion')).toBeHidden()
    // There is nothing to drag or tap, so nothing says so.
    await page.goto('/bay/')
    await expect(page.locator('.running')).toHaveCount(2)
    for (const words of await page.locator('.running').all()) await expect(words).toBeHidden()
    await expect(page.getByRole('link', { name: 'Code on GitHub' })).toBeVisible()
    await page.close()
  }
})

test('a still downloads only when it is needed, and only the right one', async ({ browser }) => {
  for (const [reducedMotion, wanted] of [['no-preference', []], ['reduce', ['tall-day']]] as const) {
    const page = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true, reducedMotion })
    const stills: string[] = []
    page.on('request', (request) => stills.push(request.url().match(/(?:wide|tall)-(?:day|night)/)?.[0] ?? ''))
    await page.goto('/', { waitUntil: 'networkidle' })
    expect([...new Set(stills.filter(Boolean))]).toEqual(wanted)
    await page.close()
  }
})

test('one button changes the theme, and the choice stays on the next page', { tag: '@desktop' }, async ({ browser }) => {
  const page = await browser.newPage({ reducedMotion: 'reduce' })
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const still = () => page.locator('.scene img').evaluate((img: HTMLImageElement) => img.currentSrc)
  await page.goto('/')
  await expect(theme(page)).toHaveCount(1)
  await expect(theme(page)).toHaveAccessibleName('Switch to dark theme')
  await expect.poll(still).toMatch(/wide-day/)
  const day = await paper()
  await theme(page).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect.poll(still).toMatch(/wide-night/)
  const night = await paper()
  expect(night).not.toBe(day)

  await page.goto('/projects/pacer/')
  expect(await paper()).toBe(night)
  await theme(page).click()
  await page.goto('/')
  expect(await paper()).toBe(day)
  await expect.poll(still).toMatch(/wide-day/)
  await page.close()
})

test('the sun goes down while the page changes theme', { tag: '@desktop' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await theme(page).click()
  // The transition draws the live scene over the page, so what sits on the scene needs a layer of its own.
  await expect.poll(() => page.evaluate(() => document.getAnimations().map(({ effect }) => (effect instanceof KeyframeEffect ? effect.pseudoElement : null)))).toContain('::view-transition-new(pitch)')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).not.toHaveClass(/switching/)
  const sky = async () => (await sharp(await page.screenshot({ clip: { x: 500, y: 0, width: 200, height: 60 } })).stats()).channels[2]!.mean
  await expect.poll(sky).toBeLessThan(90)
})

test('the slider takes the bay from day to night, and the hour stays on the next page', async ({ page }) => {
  await page.goto('/')
  const html = page.locator('html')
  const dial = page.getByRole('slider', { name: 'Time of day' })
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await expect(dial).toHaveValue('0')
  const box = (await dial.boundingBox())!
  const at = async (hour: number) => {
    await page.mouse.move(box.x + 11 + hour * (box.width - 22), box.y + box.height / 2, { steps: 4 })
    await page.waitForTimeout(300)
  }
  await at(0)
  await page.mouse.down()
  await at(0.5)
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(dial).toHaveAttribute('aria-valuetext', 'Sunset')
  expect(await html.evaluate((el) => Number(el.style.getPropertyValue('--dim')))).toBeGreaterThan(0.9)
  await at(0.7) // the page fades to dark, and the hand still holds the slider
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await at(0.9)
  await page.mouse.up()
  const hour = Number(await dial.inputValue())
  expect(hour).toBeGreaterThan(0.85)

  await page.goto('/projects/pacer/')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.goto('/')
  await expect(dial).toHaveValue(String(hour))
  await dial.focus()
  await page.keyboard.press('Home') // where the sun is
  await expect(html).toHaveAttribute('data-theme', 'light')
  expect(await page.evaluate(() => localStorage.theme)).toBeUndefined()
})

// Sunrise and sunset at 36.96 N, 122 W from the US Naval Observatory, in UTC
for (const [rise, set] of [
  ['2026-12-31T15:21Z', '2026-12-31T01:01Z'],
  ['2027-03-20T14:12Z', '2027-03-20T02:19Z'],
  ['2027-06-21T12:49Z', '2027-06-21T03:31Z'],
  ['2027-09-22T13:56Z', '2027-09-22T02:06Z'],
  ['2028-02-29T14:39Z', '2028-02-29T02:01Z'],
] as const) {
  test(`turns light at sunrise and dark at sunset over the bay on ${rise.slice(0, 10)}`, async ({ browser }) => {
    const page = await browser.newPage({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' })
    await page.goto('/')
    const at = (time: string, minutes: number) =>
      page.evaluate((now) => {
        const real = Date.now
        Date.now = () => now
        const gone = sunset()
        Date.now = real
        return gone < 1 ? 'light' : 'dark'
      }, Date.parse(time) + minutes * 60_000)
    expect([await at(rise, -2), await at(rise, 2), await at(set, -2), await at(set, 2)]).toEqual(['dark', 'light', 'light', 'dark'])
    await page.close()
  })
}

for (const [time, wanted, system] of [
  ['2026-12-31T20:00Z', 'light', 'dark'],
  ['2026-12-31T06:00Z', 'dark', 'light'],
] as const) {
  test(`arrives ${wanted} when the bay is, on a ${system} system`, async ({ browser }) => {
    const page = await browser.newPage({ timezoneId: 'Asia/Tokyo', colorScheme: system, reducedMotion: 'reduce' })
    await page.clock.install({ time: new Date(time) })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', wanted)
    await expect(theme(page)).toHaveAccessibleName(`Switch to ${system} theme`)
    await expect.poll(() => page.locator('.scene img').evaluate((img: HTMLImageElement) => img.currentSrc)).toMatch(wanted === 'dark' ? /night/ : /day/)
    await page.close()
  })
}

test('the light page fades towards sunset, comes back in the morning, and keeps its full light by choice', async ({ browser }) => {
  const page = await browser.newPage({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' })
  const html = page.locator('html')
  /** The page's colour as the screen shows it. */
  const paper = async () => {
    await page.evaluate(() => document.querySelector('.project h2')!.scrollIntoView({ block: 'start', behavior: 'instant' }))
    const { channels } = await sharp(await page.screenshot({ clip: { x: 0, y: 300, width: 8, height: 8 } })).stats()
    return channels.slice(0, 3).reduce((sum, { mean }) => sum + mean, 0)
  }
  const dim = () => html.evaluate((el) => Number(el.style.getPropertyValue('--dim')))
  const look = async () => [await dim(), await paper()] as const
  await page.clock.install({ time: new Date('2026-12-31T20:11:00Z') }) // solar noon
  await page.goto('/projects/pacer/')
  const noon = await look()
  await page.clock.fastForward('03:00:00')
  const afternoon = await look()
  await page.clock.fastForward('01:45:00')
  const evening = await look()
  await expect(html).toHaveAttribute('data-theme', 'light')
  expect(noon[0]).toBeLessThan(0.001)
  expect(afternoon[0]).toBeGreaterThan(0.1)
  expect(evening[0]).toBeGreaterThan(0.85)
  expect(noon[1]).toBeGreaterThan(afternoon[1] + 5)
  expect(afternoon[1]).toBeGreaterThan(evening[1] + 30)

  await page.clock.fastForward('02:00:00')
  await expect(html).toHaveAttribute('data-theme', 'dark')
  expect(await dim()).toBe(0)
  await theme(page).click()
  await expect(html).toHaveAttribute('data-theme', 'light')
  expect((await look())[1]).toBeCloseTo(noon[1], 0)
  await theme(page).click()

  await page.clock.fastForward('12:30:00') // just after sunrise
  await expect(html).toHaveAttribute('data-theme', 'light')
  const morning = await dim()
  expect(morning).toBeGreaterThan(0.7)
  await page.clock.fastForward('02:00:00')
  expect(await dim()).toBeLessThan(morning - 0.3)
  await page.close()
})

test('the water meets the page without a seam at every hour', { tag: '@desktop' }, async ({ browser }) => {
  for (const gone of [0, 0.5, 0.95]) {
    const page = await browser.newPage({ timezoneId: 'Asia/Tokyo' })
    await page.addInitScript((now) => Object.defineProperty(window, 'sunset', { get: () => () => now, set() {} }), gone)
    await page.goto('/')
    await expect(page.locator('.scene')).toHaveClass(/live/)
    await page.waitForTimeout(3000)
    const end = await page.locator('.scene').evaluate((el) => el.getBoundingClientRect().bottom)
    const strip = async (y: number) => (await sharp(await page.screenshot({ clip: { x: 20, y, width: 40, height: 2 } })).stats()).channels.slice(0, 3).map(({ mean }) => mean)
    const [sand, paper] = [await strip(end - 5), await strip(end + 4)]
    for (const i of [0, 1, 2]) expect(Math.abs(sand[i]! - paper[i]!), `${gone}`).toBeLessThan(3)
    await page.close()
  }
})

for (const storage of ['saved', 'refused']) {
  test(`an open page turns with the sun until a choice is made (${storage})`, async ({ browser }) => {
    const page = await browser.newPage({ timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' })
    if (storage === 'refused')
      await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('no', 'SecurityError') } }))
    await page.clock.install({ time: new Date('2026-12-31T00:59:00Z') })
    await page.goto('/')
    const html = page.locator('html')
    await expect(html).toHaveAttribute('data-theme', 'light')
    await page.clock.fastForward('05:00')
    await expect(html).toHaveAttribute('data-theme', 'dark')
    await expect(theme(page)).toHaveAccessibleName('Switch to light theme')

    await theme(page).click() // light at night is a choice
    await page.clock.fastForward('05:00')
    await expect(html).toHaveAttribute('data-theme', 'light')
    await page.clock.fastForward('24:00:00')
    await expect(html).toHaveAttribute('data-theme', 'light')

    await theme(page).click() // dark at night is the sun again
    await page.clock.fastForward('18:00:00')
    await expect(html).toHaveAttribute('data-theme', 'light')
    await page.close()
  })
}

for (const id of projects) {
  test(`${id} leads with its result and shows its work`, async ({ page }) => {
    await page.goto(`/projects/${id}/`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.locator('header .result')).toBeInViewport()
    await expect(page.locator('article > header').locator('img, picture')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Code on GitHub' })).toHaveAttribute('href', /^https:\/\/github\.com\/JMBugarin\/[\w-]+$/)
    for (const name of ['Results', 'Why I built it', 'More projects', 'Contact']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await page.getByText('Decisions and limits').click()
    await expect(page.locator('details[open] li').first()).toBeVisible()
    await page.evaluate(() => document.querySelectorAll('img').forEach((img) => (img.loading = 'eager')))
    await expect.poll(() => page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0))).toBe(true)
  })
}

for (const width of [320, 360, 430, 768, 1024, 1920]) {
  test(`nothing is cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of [...pages, '/nowhere/']) {
      await page.goto(path)
      expect(await fits(page), path).toBe(true)
      // One row of navigation, all of it on the screen
      const boxes = await page.locator('.nav :is(.brand, nav a, button)').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON()))
      for (const { left, right, bottom } of boxes) expect(left >= 0 && right <= width && bottom <= 88, path).toBe(true)
    }
  })
}

test('the boat above the contact details rides on the wave, not under it', async ({ page }) => {
  await page.goto('/')
  await page.addStyleTag({
    content: `
      .sloop path { fill: none }
      .sloop .hull, .sloop .hull + path { fill: #f0f }
      .calm::after { visibility: hidden }`,
  })
  const hull = async (calm: boolean) => {
    await page.locator('#contact').evaluate((foot, off) => foot.classList.toggle('calm', off), calm)
    const { data, info } = await sharp(await page.screenshot()).raw().toBuffer({ resolveWithObject: true })
    let shown = 0
    for (let i = 0; i < data.length; i += info.channels) if (data[i]! > 240 && data[i + 1]! < 15 && data[i + 2]! > 240) shown++
    return shown
  }
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    await page.locator('.sloop').evaluate((boat) => boat.scrollIntoView({ block: 'center', behavior: 'instant' }))
    for (let time = 0; time < 9000; time += 1500) {
      await page.evaluate((at) => {
        for (const one of document.getAnimations()) {
          one.pause()
          one.currentTime = at
        }
      }, time)
      const whole = await hull(true)
      expect(whole).toBeGreaterThan(1000)
      // Firefox gives 0.77 to 0.82, by where the page falls between two pixels.
      expect((await hull(false)) / whole, `at ${width}px, ${time / 1000}s in`).toBeGreaterThan(0.75)
    }
  }
})

test('reads and works without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.cards li')).toHaveCount(6)
  await expect(page.getByRole('img', { name: picture })).toBeVisible()
  await expect(page.locator('.theme')).toBeHidden()
  await page.goto('/bay/')
  await expect(page.getByText('With JavaScript on')).toBeVisible()
  await expect(page.getByText('Asking the buoy')).toBeHidden()
  await expect(page.getByRole('slider')).toBeHidden()
  await expect(page.getByText('Drag the handle')).toBeHidden()
  await expect(page.getByText('Your browser')).toBeVisible()
  await page.goto('/projects/pacer/')
  await page.getByText('What went wrong').click()
  await expect(page.locator('details[open] li').first()).toBeVisible()
  await context.close()
})

test('the résumé is a PDF', async ({ page, request }) => {
  await page.goto('/')
  const link = page.getByRole('main').getByRole('link', { name: 'Résumé' })
  await expect(link).toBeInViewport()
  const file = await request.get((await link.getAttribute('href'))!)
  expect(file.headers()['content-type']).toContain('pdf')

  // Job sites read the characters. Without real spaces they join the links, and joined letters hide `offline`.
  const parts = [...(await file.body()).toString('latin1').matchAll(/stream\r?\n([^]*?)endstream/g)].flatMap(([, data]) => {
    try {
      return inflateSync(Buffer.from(data!, 'latin1')).toString('latin1')
    } catch {
      return []
    }
  })
  expect(parts.join('').split('( )').length).toBeGreaterThan(400)
  expect(parts.filter((part) => /beginbf(char|range)[^]*<FB0[0-6]>/i.test(part))).toEqual([])
})
