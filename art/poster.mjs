// Stills of the live scene on a calm day, for visitors without WebGL or who prefer less motion, and for link previews.
// Build, run `npm run preview`, then: node art/poster.mjs http://localhost:4321/
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:4321/'
const root = new URL('../', import.meta.url).pathname
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })

/** Shore: how far down the picture the scene ends. Below it is only sand. */
async function still({ width, height, scheme, shore = 1, css = '' }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
  const start = new Date(2026, 0, 1, scheme === 'dark' ? 22 : 12).getTime() // the theme follows the clock
  await page.route('**/v1/sea', (route) => route.abort())
  await page.clock.install({ time: start })
  await page.goto(site)
  await page.addStyleTag({
    content: `.nav, .pitch, .motion, .caption, #projects { display: none !important }
      .hero { height: ${height * shore}px !important; margin: 0 !important; padding: 0 !important }
      .scene * { transition: none !important } ${css}`,
  })
  await page.locator('.scene.live').waitFor()
  await page.clock.pauseAt(start + 10_000)
  await page.clock.runFor(6_000) // until everything has arrived
  await page.evaluate(() => document.querySelector('.motion').click()) // at rest: no bulb flickers and no ring crosses the bay
  await page.clock.runFor(400)
  const png = await page.screenshot()
  await page.close()
  return sharp(png)
}

const css = '.frame { inset: 0 auto auto 0 !important; width: 100vw !important; height: 100vh !important; translate: none !important }'
const wide = { width: 1300, height: 600, shore: 0.895, css }
const tall = { width: 520, height: 800, css }
await Promise.all([
  ...Object.entries({
    'wide-day': { ...wide, scheme: 'light' },
    'wide-night': { ...wide, scheme: 'dark' },
    'tall-day': { ...tall, scheme: 'light' },
    'tall-night': { ...tall, scheme: 'dark' },
  }).map(async ([name, options]) => {
    const { size } = await (await still(options)).avif({ quality: 52, effort: 6 }).toFile(`${root}src/assets/scene/${name}.avif`)
    console.log(name, Math.round(size / 1024), 'KB')
  }),
  still({ width: 1200, height: 630, scheme: 'light' }).then((image) => image.resize(1200).jpeg({ quality: 88, mozjpeg: true }).toFile(`${root}public/og.jpg`)),
])
await browser.close()
