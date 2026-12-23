// Stills of the live scene, for visitors without WebGL or who prefer less motion, and for link previews.
// Build, run `npm run preview`, then: node art/poster.mjs http://localhost:4321/
import { mkdir } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const site = process.argv[2] ?? 'http://localhost:4321/'
const root = new URL('../', import.meta.url).pathname
const browser = await chromium.launch({ channel: 'chrome' })

async function still({ width, height, scheme, after = 20 }) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: scheme })
  await page.clock.install({ time: 0 })
  await page.goto(site)
  await page.addStyleTag({ content: `.scene { height: ${height}px !important; margin: 0 !important } .nav, .scene :not(canvas) { display: none !important } .scene canvas { transition: none !important }` })
  await page.locator('.scene.live').waitFor()
  await page.clock.pauseAt(10_000)
  await page.clock.runFor(after)
  const png = await page.screenshot()
  await page.close()
  return sharp(png)
}

await mkdir(`${root}src/assets/scene`, { recursive: true })
await Promise.all(
  [
    ['wide-day', { width: 1280, height: 732, scheme: 'light' }],
    ['wide-night', { width: 1280, height: 732, scheme: 'dark' }],
    ['tall-day', { width: 390, height: 558, scheme: 'light' }],
    ['tall-night', { width: 390, height: 558, scheme: 'dark' }],
  ].map(async ([name, options]) => {
    const { size } = await (await still(options)).avif({ quality: 50, effort: 6, chromaSubsampling: '4:2:0' }).toFile(`${root}src/assets/scene/${name}.avif`)
    console.log(name, Math.round(size / 1024), 'KB')
  }),
)
await (await still({ width: 1200, height: 630, scheme: 'dark', after: 1000 })).resize(1200).jpeg({ quality: 86 }).toFile(`${root}public/og.jpg`)
await browser.close()
