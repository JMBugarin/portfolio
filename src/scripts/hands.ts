import type { Coast } from './coast'

/** How far the sloop was pulled from where it would have drifted, in letter heights, and how far that makes it lean, in radians. */
export interface Boat {
  shift: number
  tug: number
}

const limit = (value: number, most: number) => Math.min(most, Math.max(-most, value))

/** One short, soft blast of a small boat's horn. */
let audio: AudioContext | undefined
function horn() {
  audio ??= new AudioContext()
  void audio.resume()
  const now = audio.currentTime
  const [soft, loudness] = [audio.createBiquadFilter(), audio.createGain()]
  soft.type = 'lowpass'
  soft.frequency.value = 640
  loudness.gain.setValueAtTime(0.0001, now)
  loudness.gain.exponentialRampToValueAtTime(0.08, now + 0.09)
  loudness.gain.setValueAtTime(0.08, now + 0.6)
  loudness.gain.exponentialRampToValueAtTime(0.0001, now + 1.25)
  soft.connect(loudness).connect(audio.destination)
  for (const pitch of [185, 233]) {
    const reed = audio.createOscillator()
    reed.type = 'sawtooth'
    reed.frequency.value = pitch
    reed.connect(soft)
    reed.start(now)
    reed.stop(now + 1.3)
  }
}

/** What a hand can do in the scene: pull the sloop along, sound its horn, and turn day into night at the lighthouse. `helm` is the sloop's button for the keyboard. */
export function hands(canvas: HTMLCanvasElement, helm: HTMLButtonElement, scene: () => Coast | undefined, wake: () => void) {
  const boat: Boat = { shift: 0, tug: 0 }
  let goal = 0
  let hold: { from: number; shift: number } | undefined
  let pulled = false

  const under = ({ clientX, clientY }: MouseEvent) => {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    return scene()?.at((clientX - left) / width, (clientY - top) / height)
  }
  const toot = () => {
    horn()
    boat.tug = 0.09
    wake()
  }

  helm.addEventListener('click', toot)
  helm.addEventListener('keydown', (event) => {
    const way = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!way || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    goal = boat.shift + way * 0.08 * (scene()?.reach() ?? 0)
    wake()
  })

  canvas.addEventListener('pointerdown', (event) => {
    pulled = false
    if (event.button || under(event) !== 'boat') return
    event.preventDefault()
    canvas.setPointerCapture(event.pointerId)
    hold = { from: event.clientX, shift: boat.shift }
  })
  canvas.addEventListener('pointermove', (event) => {
    if (!hold) {
      const thing = under(event)
      canvas.style.cursor = thing === 'boat' ? 'grab' : thing ? 'pointer' : ''
      return
    }
    const pull = event.clientX - hold.from
    pulled ||= Math.abs(pull) > 6
    if (!pulled) return
    canvas.style.cursor = 'grabbing'
    goal = hold.shift + (pull / canvas.clientWidth) * (scene()?.reach() ?? 0)
    wake()
  })
  for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => (hold = undefined))
  canvas.addEventListener('click', (event) => {
    const thing = pulled ? undefined : under(event)
    if (thing === 'lighthouse') document.querySelector<HTMLButtonElement>('.theme')?.click()
    if (thing === 'boat') toot()
  })

  return {
    boat,
    /** Lets the sloop follow the hand for a moment. It is heavy, so it lags behind and leans. Says whether it is still moving. */
    follow(step: number) {
      if (!step) return !!hold
      const way = (goal - boat.shift) * (1 - Math.exp(-step * 4))
      boat.shift += way
      boat.tug += (limit((way / step) * 0.05, 0.2) - boat.tug) * (1 - Math.exp(-step * 5))
      return !!hold || Math.abs(goal - boat.shift) > 0.01 || Math.abs(boat.tug) > 0.004
    },
  }
}
