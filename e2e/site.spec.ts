import { expect, test, type Page, type Route } from '@playwright/test'
import sharp from 'sharp'

const projects = ['pacer', 'tilelens', 'classmap', 'classmap-transit', 'internship-radar', 'parity']
const phone = { width: 390, height: 844 }

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
const theme = (page: Page) => page.getByRole('banner').getByRole('button')

test('lists the public projects in order, on matching cards', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Joshua Bugarin')
  const cards = page.locator('.cards li')
  expect(await cards.locator('h3 a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(
    projects.map((id) => `/projects/${id}/`),
  )
  const sizes = await cards.evaluateAll((all) => all.map((card) => `${card.clientWidth}x${card.clientHeight}`))
  expect(new Set(sizes).size).toBe(1)
  await cards.nth(2).click({ position: { x: 40, y: 40 } })
  await expect(page).toHaveURL(/\/projects\/classmap\/$/)
})

test('every internal link and file resolves', async ({ page, request }) => {
  const found = new Set<string>()
  for (const path of ['/', ...projects.map((id) => `/projects/${id}/`)]) {
    await page.goto(path)
    for (const url of await page.evaluate(() =>
      [...document.querySelectorAll('a[href], source[src], video[poster]')].map(
        (el) => el.getAttribute('href') ?? el.getAttribute('src') ?? el.getAttribute('poster')!,
      ),
    )) {
      if (url.startsWith('/')) found.add(url.split('#')[0]!)
    }
  }
  expect(found.size).toBeGreaterThan(20)
  for (const url of found) expect((await request.get(url)).status(), url).toBe(200)
})

test('the name moves, and the button stops it', async ({ page }) => {
  await page.goto('/')
  const canvas = page.locator('.scene canvas')
  const frame = async () => (await canvas.screenshot()).toString('base64')
  await expect(page.locator('.scene')).toHaveClass(/live/)
  await expect(page.locator('.scene a')).toHaveCount(0)
  const first = await frame()
  await page.waitForTimeout(300)
  expect(await frame()).not.toBe(first)

  await page.getByRole('button', { name: 'Pause the motion' }).click()
  await page.mouse.move(0, 0)
  await page.waitForTimeout(300)
  const held = await frame()
  await page.waitForTimeout(300)
  expect(await frame()).toBe(held)
  await expect(page.getByRole('button', { name: 'Play the motion' })).toBeVisible()
})

for (const paused of [false, true]) {
  test(`the scene comes back after losing its graphics context while ${paused ? 'paused' : 'playing'}`, async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (message) => /^(warning|error)$/.test(message.type()) && problems.push(message.text()))
    await page.goto('/')
    const scene = page.locator('.scene')
    const canvas = scene.locator('canvas')
    await expect(scene).toHaveClass(/live/)
    if (paused) await page.getByRole('button', { name: 'Pause the motion' }).click()
    const context = await canvas.evaluateHandle((el: HTMLCanvasElement) => el.getContext('webgl2')!.getExtension('WEBGL_lose_context')!)
    await context.evaluate((lost) => lost.loseContext())
    await expect(scene).not.toHaveClass(/live/)
    await expect(scene.getByRole('img')).toBeVisible()
    await context.evaluate((lost) => lost.restoreContext())
    await expect(scene).toHaveClass(/live/)
    await expect(scene.getByRole('img', { includeHidden: true })).toBeHidden()
    expect((await canvas.screenshot()).length).toBeGreaterThan(100_000)
    await expect(page.getByRole('button', { name: paused ? 'Play the motion' : 'Pause the motion' })).toBeVisible()
    expect(problems.filter((text) => !text.includes('CONTEXT_LOST_WEBGL'))).toEqual([])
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
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (/webgl/i.test(message.text()) && !message.text().includes('CONTEXT_LOST_WEBGL')) problems.push(message.text())
  })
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

test('shader polling stops when the context is lost during compilation', async ({ page }) => {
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
  test(`the whole name fits in short windows, motion: ${reducedMotion}`, async ({ browser }) => {
    const sizes = [[320, 200], [320, 480], [375, 553], [390, 664], [667, 331], [1366, 650], [1536, 600], [1920, 650]] as const
    await Promise.all(
      sizes.map(async ([width, height]) => {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion })
        await page.goto('/', { waitUntil: 'networkidle' })
        const scene = page.locator('.scene')
        if (reducedMotion === 'no-preference') await expect(scene).toHaveClass(/live/)
        await page.waitForTimeout(700)
        const box = (await scene.boundingBox())!
        // Letters are nearly black, and only pale water may touch the bottom edge. The pause button sits at the right.
        const strip = await page.screenshot({ fullPage: true, clip: { x: 0, y: box.y + box.height - 16, width: width * 0.8, height: 16 } })
        expect((await sharp(strip).stats()).channels[0]!.min, `${width}x${height}`).toBeGreaterThan(180)
        await page.close()
      }),
    )
  })
}

test('reduced motion and missing WebGL keep the still picture', async ({ browser }) => {
  const calm = await browser.newPage({ reducedMotion: 'reduce' })
  const plain = await browser.newPage()
  await plain.addInitScript(() => (HTMLCanvasElement.prototype.getContext = () => null))
  for (const page of [calm, plain]) {
    await page.goto('/', { waitUntil: 'networkidle' })
    await expect(page.locator('.scene')).not.toHaveClass(/live/)
    await expect(page.getByRole('img', { name: /^My name in rounded letters/ })).toBeVisible()
    await expect(page.locator('.motion')).toBeHidden()
    await page.close()
  }
})

test('phones download only their own still', async ({ browser }) => {
  const page = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true })
  const stills: string[] = []
  page.on('request', (request) => stills.push(request.url().match(/(?:wide|tall)-(?:day|night)/)?.[0] ?? ''))
  await page.goto('/', { waitUntil: 'networkidle' })
  expect([...new Set(stills.filter(Boolean))]).toEqual(['tall-day'])
  await page.close()
})

test('one button changes the theme, and the choice beats the system setting', async ({ page }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const card = () => page.locator('.cards img').first().evaluate((img: HTMLImageElement) => img.currentSrc)
  await page.goto('/')
  await page.locator('.cards').scrollIntoViewIfNeeded()
  await expect(theme(page)).toHaveCount(1)
  await expect(theme(page)).toHaveAccessibleName('Switch to dark theme')
  const day = [await paper(), await card()]
  await theme(page).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('html')).not.toHaveClass(/switching/)
  await expect.poll(card).toMatch(/pacer-night/)
  const night = [await paper(), await card()]
  expect(night[0]).not.toBe(day[0])

  await page.goto('/projects/pacer/')
  expect(await paper()).toBe(night[0])
  await theme(page).click()
  await page.goto('/')
  expect(await paper()).toBe(day[0])
  await page.locator('.cards').scrollIntoViewIfNeeded()
  await expect.poll(card).toBe(day[1])
})

test('follows a dark system without being asked', async ({ browser }) => {
  const page = await browser.newPage({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(theme(page)).toHaveAccessibleName('Switch to light theme')
  await page.close()
})

for (const id of projects) {
  test(`${id} leads with its result and shows its work`, async ({ page }) => {
    await page.goto(`/projects/${id}/`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.locator('header .result')).toBeInViewport()
    await expect(page.locator('article > header').locator('img, picture')).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Code on GitHub' })).toHaveAttribute('href', /^https:\/\/github\.com\/JMBugarin\/[\w-]+$/)
    for (const name of ['Results', 'Why I built it']) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
    await page.getByText('Decisions and limits').click()
    await expect(page.locator('details[open] li').first()).toBeVisible()
    await page.evaluate(() => document.querySelectorAll('img').forEach((img) => (img.loading = 'eager')))
    await expect.poll(() => page.evaluate(() => [...document.images].every((img) => img.naturalWidth > 0))).toBe(true)
  })
}

for (const width of [320, 360, 430, 768, 1024, 1920]) {
  test(`nothing is cut off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/', ...projects.map((id) => `/projects/${id}/`)]) {
      await page.goto(path)
      expect(await fits(page), path).toBe(true)
    }
  })
}

test('reads and works without scripts', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.locator('.cards li')).toHaveCount(6)
  await expect(page.getByRole('img', { name: /^My name in rounded letters/ })).toBeVisible()
  await expect(page.locator('.theme')).toBeHidden()
  await page.goto('/projects/pacer/')
  await page.getByText('What went wrong').click()
  await expect(page.locator('details[open] li').first()).toBeVisible()
  await context.close()
})

test('the résumé is a PDF', async ({ page, request }) => {
  await page.goto('/')
  const link = page.getByRole('main').getByRole('link', { name: 'Résumé (PDF)' })
  await expect(link).toBeInViewport()
  const file = await request.get((await link.getAttribute('href'))!)
  expect(file.headers()['content-type']).toContain('pdf')
})
