import { expect, test, type Page } from '@playwright/test'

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

test('the scene comes back after the browser drops its graphics context', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const scene = page.locator('.scene')
  await expect(scene).toHaveClass(/live/)
  const context = await scene.locator('canvas').evaluateHandle((canvas: HTMLCanvasElement) => canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!)
  await context.evaluate((lost) => lost.loseContext())
  await expect(scene).not.toHaveClass(/live/)
  await expect(scene.getByRole('img')).toBeVisible()
  await context.evaluate((lost) => lost.restoreContext())
  await expect(scene).toHaveClass(/live/)
  await expect.poll(async () => (await scene.locator('canvas').screenshot()).length).toBeGreaterThan(100_000)
  expect(errors).toEqual([])
})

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
