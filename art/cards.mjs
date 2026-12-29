// The picture on each project's card: a crop of a real screen, or real output set in the same size.
// node art/cards.mjs
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import sharp from 'sharp'

const root = new URL('../', import.meta.url).pathname
const [width, height] = [960, 600]

const crops = {
  tilelens: ['tilelens/discord-live-02-1600.webp', { left: 200, top: 248, width: 832, height: 520 }],
  classmap: ['classmap/web-10-walk-or-bus-1600.webp', { left: 0, top: 0, width: 1240, height: 775 }],
  'classmap-transit': ['classmap-transit/live-departures-1600.webp', { left: 16, top: 396, width: 640, height: 400 }],
  'internship-radar': ['internship-radar/list-phone-780.webp', { left: 0, top: 784, width: 780, height: 488 }],
}

// docs/results.md in the Pacer repo, To-C chat at a 2% cache
const policies = [
  ['LRU', 24.36],
  ["ATC'25", 27.97],
  ['Pacer', 30.19],
  ['Belady, offline', 55.16],
]

const pages = {
  pacer: `
    <h1>Cache hits on a held-out hour of traffic</h1>
    <dl>${policies.map(([name, hits]) => `<dt>${name}</dt><dd class="${name}"><i style="width:${(hits / 55.16) * 78}%"></i>${hits.toFixed(1)}%</dd>`).join('')}</dl>`,
  // What a real run printed for "Hi", greedy, 24 tokens. Engine A dies after six, and the gateway goes on with engine B.
  parity: `
    <pre><b>$</b> curl -sSN $PARITY/v1/chat/completions \\
    -H 'X-Detsim-Fault: 1:die@6' \\
    -H 'X-Parity-Debug: 1' -d @hi.json \\
    | grep -Eo '" \\w+"|resume.*|\\[DONE]' | xargs -n6
 brown  draw  through  this  good  come
<em>resume attempt=2 replica=B from=A reason=reset at=6</em>
 be  give  42  us  then  life
 thing  sea  be  before  jumps  where
 earth  write  why  page  a  little
[DONE]
<b>$</b> <u> </u></pre>`,
}

const font = (await readFile(`${root}node_modules/@fontsource-variable/sn-pro/files/sn-pro-latin-wght-normal.woff2`)).toString('base64')
const style = `
  @font-face { font-family: 'SN Pro'; src: url(data:font/woff2;base64,${font}); font-weight: 200 900 }
  * { margin: 0; box-sizing: border-box }
  body { width: 480px; height: 300px; padding: 28px 28px 0; background: #fffdf9; color: #27353d; font: 500 15px/1.3 'SN Pro' }
  h1 { font-size: 16px; font-weight: 550 }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 20px 14px; align-items: center; margin-top: 26px }
  dd { display: flex; align-items: center; gap: 9px; font-variant-numeric: tabular-nums }
  i { height: 22px; border-radius: 0 4px 4px 0; background: #d5cec1 }
  dd.Pacer i { background: #dd8268 }
  dd.Pacer { font-weight: 700 }
  pre { font: 500 13px/1.74 ui-monospace, 'SF Mono', Menlo, monospace }
  pre b { color: #4f8583 }
  pre em { color: #b3503a; font-style: normal }
  pre u { background: #27353d; text-decoration: none }`

const save = async (id, image) => {
  const { size } = await image.avif({ quality: 62, effort: 6 }).toFile(`${root}src/assets/cards/${id}.avif`)
  console.log(id, Math.round(size / 1024), 'KB')
}

const browser = await chromium.launch({ channel: 'chrome' })
await Promise.all([
  ...Object.entries(crops).map(([id, [file, box]]) => save(id, sharp(`${root}public/media/${file}`).extract(box).resize(width, height))),
  ...Object.entries(pages).map(async ([id, body]) => {
    const page = await browser.newPage({ viewport: { width: width / 2, height: height / 2 }, deviceScaleFactor: 2 })
    await page.setContent(`<style>${style}</style>${body}`)
    await page.evaluate(() => document.fonts.ready)
    await save(id, sharp(await page.screenshot()))
  }),
])
await browser.close()
