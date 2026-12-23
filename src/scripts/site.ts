declare global {
  function applyLights(choice?: 'on' | 'off'): void
}

const root = document.documentElement
const systemDark = matchMedia('(prefers-color-scheme: dark)')
const switches = document.querySelectorAll<HTMLButtonElement>('button.lights')

const areOff = () => (root.dataset.lights ? root.dataset.lights === 'off' : systemDark.matches)

function label() {
  for (const button of switches) button.setAttribute('aria-label', areOff() ? 'Turn the lights on' : 'Turn the lights off')
}

/** Resolves once every eager image has its current source, or after a second. */
async function settled() {
  await new Promise((resolve) => setTimeout(resolve))
  const pending = [...document.images].filter((image) => !image.complete && image.loading !== 'lazy')
  const loaded = pending.map((image) => new Promise((resolve) => image.addEventListener('load', resolve, { once: true })))
  await Promise.race([Promise.all(loaded), new Promise((resolve) => setTimeout(resolve, 1000))])
}

function flip(event: MouseEvent) {
  const choice = areOff() ? 'on' : 'off'
  try {
    localStorage.lights = choice
  } catch {
    // Private windows can refuse storage. The choice still holds for this page.
  }
  const change = () => {
    applyLights(choice)
    label()
    return settled()
  }
  if (!document.startViewTransition) return void change()

  const box = (event.currentTarget as Element).getBoundingClientRect()
  const x = event.detail ? event.clientX : box.x + box.width / 2
  const y = event.detail ? event.clientY : box.y + box.height / 2
  root.style.setProperty('--from', `${x}px ${y}px`)
  root.classList.add('flipping')
  document.startViewTransition(change).finished.finally(() => root.classList.remove('flipping'))
}

for (const button of switches) button.addEventListener('click', flip)
systemDark.addEventListener('change', label)
label()

const name = document.querySelector<HTMLElement>('.name')
if (name) {
  const hint = document.querySelector('.hint b')!
  const say = (event: Event) => {
    const door = (event.target as Element).closest<HTMLElement>('.door')
    hint.textContent = (!event.type.endsWith('out') && door?.dataset.hint) || ''
  }
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) name.addEventListener(type, say)

  if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
    addEventListener(
      'pointermove',
      ({ clientX, clientY }) => {
        name.style.setProperty('--x', String(clientX / innerWidth - 0.5))
        name.style.setProperty('--y', String(clientY / innerHeight - 0.5))
      },
      { passive: true },
    )
  }
  if (root.classList.contains('intro')) settled().then(() => root.classList.add('cut'))
}

export {}
