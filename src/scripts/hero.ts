import type { Coast } from './coast'
import { hands } from './hands'
import { between, CALM, read, report, seaOf } from './sea'
import { dimmed, dusk, isDark, nightfall } from './site'

const stage = document.querySelector<HTMLElement>('.scene')!
const frame = stage.querySelector<HTMLElement>('.frame')!
const canvas = stage.querySelector('canvas')!
const pause = stage.querySelector<HTMLButtonElement>('.motion')!
const helm = stage.querySelector<HTMLButtonElement>('.helm')!
const wipe = stage.querySelector<HTMLInputElement>('.wipe')
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const START = 13.4 // the beam is about to cross the name
const FADE = 0.9 // seconds the page takes between its themes in site.css
const TURN = 8 // seconds the water takes to follow a new reading
const FRESH = 600_000 // milliseconds before it asks for the next one
const GRIP = 44 // how wide the grip of the wireframe slider is in site.css

const root = document.documentElement
const ARRIVED = 60

let scene: Coast | undefined
let loading: AbortController | undefined
let request = 0
let last = 0
let clock = START
let since = root.classList.contains('fresh') ? 0 : ARRIVED
let dim = dimmed()
let night = nightfall()
let dark = isDark() ? 1 : 0 // how far the sand has gone to the dark page
let playing = true
let seen = true
let [before, after, turned] = [CALM, CALM, 1]
let asked = -Infinity
const pointer = { x: 0, y: 0 }
const look = { x: 0, y: 0 }

// A slow device gets fewer pixels before it gets a slower scene. One that is too slow for even that gets the still picture.
let sharpness = 1
let waited = 0
let pace = 0
let slow = 0 // how long it has been too slow

const toward = (goal: number, from: number, step: number) => (goal > from ? Math.min(goal, from + step) : Math.max(goal, from - step))

/** A still picture stands in whenever the live scene can't run. */
function show(live: boolean) {
  stage.classList.toggle('live', live)
  stage.classList.toggle('still', !live)
  pause.hidden = helm.hidden = !live
}

function tick(now: number) {
  request = 0
  if (calm.matches) return show(false)
  if (!scene) return
  const wait = (now - last) / 1000
  const step = Math.min(wait, 0.1)
  last = now
  if (playing) {
    clock += step
    since += step
    turned = Math.min(1, turned + step / TURN)
  }
  if (!isDark()) dim = dimmed()
  const [goal, page] = [nightfall(), isDark() ? 1 : 0]
  night = toward(goal, night, step / dusk)
  dark = toward(page, dark, step / FADE)
  const ease = 1 - Math.exp(-step * 3)
  look.x += (pointer.x - look.x) * ease
  look.y += (pointer.y - look.y) * ease

  // One long wait is a hidden tab, a closed lid or a hiccup. A slow machine has them in a row.
  const held = Math.min(wait, waited)
  waited = wait
  pace += (held - pace) * Math.min(1, held * 3)
  slow = pace > 1 / 24 ? slow + held : 0
  if (slow > 1.2 && sharpness > 0.5) {
    sharpness *= 0.75
    slow = 0
    scene.resize(sharpness)
  } else if (slow > 3 && pace > 1 / 10) return show(false)

  const pulled = hand.follow(step)
  const cut = wipe ? (GRIP / 2 + (wipe.valueAsNumber / 100) * (canvas.clientWidth - GRIP)) / canvas.clientWidth : 1
  scene.draw({ time: clock, since, night, dim, dark, look, sea: between(before, after, turned), boat: hand.boat, cut })
  show(true)
  if (seen && (playing || pulled || night !== goal || dark !== page)) request = requestAnimationFrame(tick)
}

function wake() {
  if (request || !seen) return
  last = performance.now()
  request = requestAnimationFrame(tick)
}

const hand = hands(canvas, helm, () => scene, wake)

async function load() {
  loading = new AbortController()
  const { signal } = loading
  try {
    const { coast } = await import('./coast')
    signal.throwIfAborted()
    scene = await coast(canvas, frame, !!wipe, signal)
    scene.resize(sharpness)
    wake()
  } catch (error) {
    if (!signal.aborted) show(false)
    if (import.meta.env.DEV) console.error(error)
  }
}

function start() {
  if (!calm.matches && !loading) void load()
  wake()
}

/** Turns the water to the latest readings. The scene doesn't wait for them. */
async function listen() {
  if (document.hidden || Date.now() - asked < FRESH) return
  asked = Date.now()
  const answer = await read()
  if (!answer) asked = -Infinity // it tries again in a minute
  const reading = answer ?? {}
  const lines = report(reading)
  for (const place of document.querySelectorAll<HTMLElement>('[data-live]')) place.textContent = lines[place.dataset.live as keyof typeof lines]
  ;[before, after, turned] = [after, seaOf(reading), scene ? 0 : 1]
}

new IntersectionObserver(([entry]) => {
  seen = entry!.isIntersecting
  wake()
}).observe(stage)
new ResizeObserver(() => {
  scene?.resize(sharpness)
  wake()
}).observe(canvas)
root.addEventListener('themechange', wake)
calm.addEventListener('change', start)

// Phones take the graphics memory back from hidden tabs.
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault()
  loading?.abort()
  scene = undefined
  since = ARRIVED
  show(false)
})
canvas.addEventListener('webglcontextrestored', load)

if (matchMedia('(hover: hover)').matches) {
  addEventListener(
    'pointermove',
    ({ clientX, clientY }) => {
      pointer.x = (clientX / innerWidth) * 2 - 1
      pointer.y = 1 - (clientY / innerHeight) * 2
    },
    { passive: true },
  )
}
wipe?.addEventListener('input', wake)
pause.addEventListener('click', () => {
  playing = !playing
  since = ARRIVED // early on, the name is still under water
  root.classList.toggle('paused', !playing)
  pause.setAttribute('aria-label', playing ? 'Pause the motion' : 'Play the motion')
  wake()
})
start()
void listen()
setInterval(listen, 60_000)
document.addEventListener('visibilitychange', listen)
