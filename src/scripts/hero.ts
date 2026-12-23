import type { Coast } from './coast'
import { isDark } from './site'

const stage = document.querySelector<HTMLElement>('.scene')!
const frame = stage.querySelector<HTMLElement>('.frame')!
const canvas = stage.querySelector('canvas')!
const pause = stage.querySelector('button')!
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const START = 13.4 // the beam is about to cross the name
const DUSK = 1.8 // seconds between morning and night

const root = document.documentElement
const ARRIVED = 60

let scene: Coast | undefined
let loading: AbortController | undefined
let request = 0
let last = 0
let clock = START
let since = root.classList.contains('fresh') ? 0 : ARRIVED
let night = Number(isDark())
let playing = true
let seen = true
const pointer = { x: 0, y: 0 }
const look = { x: 0, y: 0 }

// A slow device gets fewer pixels before it gets a slower scene.
let sharpness = 1
let pace = 0
let frames = 0

/** A still picture stands in whenever the live scene can't run. */
function show(live: boolean) {
  stage.classList.toggle('live', live)
  stage.classList.toggle('still', !live)
  pause.hidden = !live
}

function tick(now: number) {
  request = 0
  if (calm.matches) return show(false)
  if (!scene) return
  const step = Math.min((now - last) / 1000, 0.1)
  last = now
  if (playing) {
    clock += step
    since += step
  }
  const goal = Number(isDark())
  night = goal ? Math.min(1, night + step / DUSK) : Math.max(0, night - step / DUSK)
  const ease = 1 - Math.exp(-step * 3)
  look.x += (pointer.x - look.x) * ease
  look.y += (pointer.y - look.y) * ease

  pace += (step - pace) / 20
  if (++frames > 60 && pace > 1 / 24 && sharpness > 0.5) {
    sharpness *= 0.75
    frames = 0
    scene.resize(sharpness)
  }

  scene.draw(clock, since, night * night * (3 - 2 * night), look)
  show(true)
  if (seen && (playing || night !== goal)) request = requestAnimationFrame(tick)
}

function wake() {
  if (request || !seen) return
  last = performance.now()
  request = requestAnimationFrame(tick)
}

async function load() {
  loading = new AbortController()
  const { signal } = loading
  try {
    const { coast } = await import('./coast')
    signal.throwIfAborted()
    scene = await coast(canvas, frame, signal)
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
pause.addEventListener('click', () => {
  playing = !playing
  since = ARRIVED // early on, the name is still under water
  root.classList.toggle('paused', !playing)
  pause.setAttribute('aria-label', playing ? 'Pause the motion' : 'Play the motion')
  wake()
})
start()

// What comes after the name stays out of focus until someone goes there.
const projects = document.querySelector('#projects')!
const focus = () => root.classList.add('focused')
if (scrollY > 8) focus()
addEventListener('scroll', focus, { once: true, passive: true })
for (const type of ['pointerenter', 'focusin']) projects.addEventListener(type, focus, { once: true })
