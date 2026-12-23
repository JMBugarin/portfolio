import { expect, test, type Page } from '@playwright/test'
import outlines from '../src/data/outlines.json' with { type: 'json' }

const projects = ['pacer', 'tilelens', 'classmap', 'classmap-transit', 'internship-radar', 'parity']
const doors = { 1: 'Turn the lights', 2: 'Classmap Transit', 3: 'Classmap', 4: 'Parity', 6: 'Pacer', 8: 'TileLens', 9: 'Internship Radar' }
const phone = { width: 390, height: 844 }

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

/** The door under each of a grid of points over one letter. */
const under = (page: Page, layout: 'wide' | 'tall', index: number) =>
  page.evaluate(
    ({ cut, height }) => {
      const box = document.querySelector('.name')!.getBoundingClientRect()
      const [xs, ys] = [0, 1].map((axis) => cut.map((point) => point[axis]!))
      const at = (values: number[], f: number) => Math.min(...values) + (Math.max(...values) - Math.min(...values)) * f
      const names = []
      for (let i = 1; i < 12; i++) {
        for (let j = 1; j < 12; j++) {
          const x = box.x + (at(xs!, i / 12) / 1000) * box.width
          const y = box.y + (at(ys!, j / 12) / height) * box.height
          names.push(document.elementFromPoint(x, y)?.closest('.door')?.getAttribute('aria-label') ?? '')
        }
      }
      return names.filter(Boolean)
    },
    { cut: outlines[layout].letters[index]!.cut, height: outlines[layout].height },
  )

test('lists the public projects in order, each with its code', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Joshua Bugarin')
  const cards = page.locator('.project')
  expect(await cards.locator('h3 a').evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(
    projects.map((id) => `/projects/${id}/`),
  )
  for (const link of await cards.getByRole('link', { name: /code on GitHub/ }).all()) {
    await expect(link).toHaveAttribute('href', /^https:\/\/github\.com\/JMBugarin\/[\w-]+$/)
  }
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

for (const layout of ['wide', 'tall'] as const) {
  test(`letters are doors only where the ${layout} paper is cut`, async ({ page }) => {
    if (layout === 'tall') await page.setViewportSize(phone)
    await page.goto('/')
    for (const [index, label] of Object.entries(doors)) {
      const hits = await under(page, layout, Number(index))
      expect(hits.length, label).toBeGreaterThan(40)
      for (const hit of hits) expect(hit).toMatch(new RegExp(`^${label}(,| off$)`))
    }
    expect(await under(page, layout, 0)).toEqual([])
  })
}

test('phones download only their own cut of the name', async ({ browser }) => {
  const page = await browser.newPage({ viewport: phone, isMobile: true, hasTouch: true })
  const art: string[] = []
  page.on('request', (request) => art.push(request.url().match(/(?:wide|tall)-(?:day|lit)/)?.[0] ?? ''))
  await page.goto('/', { waitUntil: 'networkidle' })
  expect([...new Set(art.filter(Boolean))]).toEqual(['tall-day'])
  await page.close()
})

test('a letter opens its project', async ({ page }) => {
  await page.goto('/')
  const box = (await page.locator('.name').boundingBox())!
  const xs = outlines.wide.letters[6]!.cut.map(([x]) => x!)
  const ys = outlines.wide.letters[6]!.cut.map(([, y]) => y!)
  const x = box.x + ((Math.min(...xs) + 12) / 1000) * box.width
  const y = box.y + ((Math.min(...ys) + 40) / outlines.wide.height) * box.height
  await page.mouse.move(x, y)
  await expect(page.locator('.hint b')).toHaveText(/^Pacer, /)
  await page.mouse.click(x, y)
  await expect(page).toHaveURL(/\/projects\/pacer\/$/)
})

test('the lights switch is remembered and beats the system setting', async ({ page }) => {
  const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const scene = () => page.locator('.scene picture:last-child img').evaluate((img: HTMLImageElement) => img.currentSrc)
  await page.goto('/')
  const day = [await paper(), await scene()]
  await page.getByRole('banner').getByRole('button', { name: 'Turn the lights off' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-lights', 'off')
  await expect(page.locator('html')).not.toHaveClass(/flipping/)
  const night = [await paper(), await scene()]
  expect(night[0]).not.toBe(day[0])
  expect(night[1]).not.toBe(day[1])

  await page.reload()
  expect(await paper()).toBe(night[0])
  await expect.poll(scene).toBe(night[1])
  await page.getByRole('banner').getByRole('button', { name: 'Turn the lights on' }).click()
  await expect.poll(scene).toBe(day[1])
})

test('follows a dark system without being asked', async ({ browser }) => {
  const page = await browser.newPage({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.getByRole('banner').getByRole('button', { name: 'Turn the lights on' })).toBeVisible()
  await page.close()
})

for (const id of projects) {
  test(`${id} leads with its result and shows its work`, async ({ page }) => {
    await page.goto(`/projects/${id}/`)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.locator('header .result')).toBeInViewport()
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
  await expect(page.locator('.project')).toHaveCount(6)
  await expect(page.getByRole('link', { name: /^Pacer, / })).toBeAttached()
  await expect(page.locator('button.lights').first()).toBeHidden()
  await page.goto('/projects/pacer/')
  await page.getByText('What went wrong').click()
  await expect(page.locator('details[open] li').first()).toBeVisible()
  await context.close()
})

test('the cut-out plays once, and never with reduced motion', async ({ browser }) => {
  const still = await browser.newPage({ reducedMotion: 'reduce' })
  await still.goto('/')
  await expect(still.locator('html')).not.toHaveClass(/intro/)
  await still.close()
  const page = await browser.newPage()
  await page.goto('/')
  await expect(page.locator('html')).toHaveClass(/intro.*cut/)
  await page.reload()
  await expect(page.locator('html')).not.toHaveClass(/intro/)
  await page.close()
})

test('the résumé is a PDF', async ({ page, request }) => {
  await page.goto('/')
  const link = page.getByRole('main').getByRole('link', { name: 'Résumé (PDF)' })
  await expect(link).toBeInViewport()
  const file = await request.get((await link.getAttribute('href'))!)
  expect(file.headers()['content-type']).toContain('pdf')
})
