type Theme = 'light' | 'dark'
declare global {
  /** A choice is a theme or an hour. Without one the page follows the sun. */
  function applyTheme(choice?: string): void
  function themeChoice(): string | undefined
  /** How far the light has gone over the bay: 0 at noon, 1 from sunset to sunrise. */
  function sunset(): number
}

let switching: ViewTransition | undefined
let unsaved: string | undefined // Private windows can refuse storage. The choice still holds for this page.
const root = document.documentElement
const button = document.querySelector<HTMLButtonElement>('.theme')!
const dial = document.querySelector<HTMLInputElement>('.dial input')

export const isDark = () => root.dataset.theme === 'dark'
/** From noon (0) over sunset (0.5) to night (1). */
const hour = () => Number(root.dataset.hour)
/** The same for the scene. It skips the part of dusk where neither dark nor light text is easy to read on the sky. */
export const nightfall = () => (isDark() ? 0.65 + 0.35 * hour() : hour())
/** How far the light page has gone to its sunset colours. */
export const dimmed = () => Number(root.style.getPropertyValue('--dim'))
/** Seconds the scene takes from noon to night. It keeps up with a hand on the slider. */
export let dusk = 1.8
const sunHour = () => (sunset() < 1 ? sunset() / 2 : 1)
const themeAt = (at: number): Theme => (at < 0.6 ? 'light' : 'dark')
const chosen = () => unsaved ?? themeChoice()

function change() {
  applyTheme(chosen())
  button.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme')
  if (dial) {
    dial.value = String(hour())
    dial.setAttribute('aria-valuetext', hour() < 0.15 ? 'Day' : hour() < 0.4 ? 'Afternoon' : hour() < 0.6 ? 'Sunset' : hour() < 0.85 ? 'Dusk' : 'Night')
  }
  root.dispatchEvent(new Event('themechange'))
}

function turn() {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  root.classList.add('switching')
  const transition = (switching = document.startViewTransition(change))
  transition.finished.finally(() => transition === switching && root.classList.remove('switching'))
}

/** Saves a choice. Back to what the sun says is back to following it. */
function choose(choice?: string) {
  unsaved = undefined
  try {
    if (choice) localStorage.theme = choice
    else localStorage.removeItem('theme')
  } catch {
    unsaved = choice
  }
}

button.addEventListener('click', () => {
  const wanted = isDark() ? 'light' : 'dark'
  dusk = 1.8
  choose(wanted === themeAt(sunHour()) ? undefined : wanted)
  turn()
})

dial?.addEventListener('input', () => {
  const wanted = dial.valueAsNumber
  choose(Math.abs(wanted - sunHour()) < 0.005 ? undefined : String(wanted))
  const same = themeAt(wanted) === root.dataset.theme
  dusk = same ? 0.4 : 1.8
  if (same) change()
  else turn()
})

function follow() {
  if (document.hidden) return
  if (chosen() || themeAt(sunHour()) === root.dataset.theme) change()
  else turn()
}
setInterval(follow, 60_000)
document.addEventListener('visibilitychange', follow)
change()
