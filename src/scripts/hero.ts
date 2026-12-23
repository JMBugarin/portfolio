import type { Coast } from './coast'
import { isDark } from './site'

const stage = document.querySelector<HTMLElement>('.scene')!
const canvas = stage.querySelector('canvas')!
const pause = stage.querySelector('button')!

const START = 13.4 // the beam is about to cross the name
const DUSK = 1.1 // seconds between day and night

let scene: Coast
let frame = 0
let last = 0
let clock = START
let night = Number(isDark())
let playing = true
let seen = true
const pointer = { x: 0, y: 0 }
const look = { x: 0, y: 0 }

// A slow device gets fewer pixels before it gets a slower scene.
let sharpness = 1
let pace = 0
let frames = 0

function tick(now: number) {
  const step = Math.min((now - last) / 1000, 0.1)
  last = now
  if (playing) clock += step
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

  scene.draw(clock, night * night * (3 - 2 * night), look)
  frame = seen && (playing || night !== goal) ? requestAnimationFrame(tick) : 0
}

function wake() {
  if (frame || !seen) return
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

async function start() {
  const { coast } = await import('./coast')
  const load = async () => {
    scene = await coast(canvas, { day: 0xf2 / 255, night: 0x0f / 255 })
    stage.classList.add('live')
  }
  await load()
  new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting
    wake()
  }).observe(stage)
  new ResizeObserver(() => {
    scene.resize(sharpness)
    wake()
  }).observe(canvas)
  document.documentElement.addEventListener('themechange', wake)
  // Phones take the graphics memory back from hidden tabs. The still picture stands in until it returns.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    stage.classList.remove('live')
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
    pause.classList.toggle('paused', !playing)
    pause.setAttribute('aria-label', playing ? 'Pause the motion' : 'Play the motion')
    wake()
  })
  pause.hidden = false
}

// Without WebGL, or with reduced motion, the still picture underneath stays.
if (matchMedia('(prefers-reduced-motion: no-preference)').matches) start().catch(() => {})
