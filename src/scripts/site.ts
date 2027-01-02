type Theme = 'light' | 'dark'
declare global {
  /** Without a choice the page follows the sun. */
  function applyTheme(choice?: Theme): void
  function themeChoice(): Theme | undefined
  /** How far the light has gone over the bay: 0 at noon, 1 from sunset to sunrise. */
  function sunset(): number
}

let switching: ViewTransition | undefined
let unsaved: Theme | undefined // Private windows can refuse storage. The choice still holds for this page.
const root = document.documentElement
const button = document.querySelector<HTMLButtonElement>('.theme')!

export const isDark = () => root.dataset.theme === 'dark'
/** How far the light page has gone to its sunset colours. */
export const dimmed = () => Number(root.style.getPropertyValue('--dim'))
const bySun = (): Theme => (sunset() < 1 ? 'light' : 'dark')

function change(choice?: Theme) {
  applyTheme(choice)
  button.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme')
  root.dispatchEvent(new Event('themechange'))
}

function turn(choice?: Theme) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change(choice)
  root.classList.add('switching')
  const transition = (switching = document.startViewTransition(() => change(choice)))
  transition.finished.finally(() => transition === switching && root.classList.remove('switching'))
}

button.addEventListener('click', () => {
  const wanted = isDark() ? 'light' : 'dark'
  // Back to what the sun says is back to following it.
  const choice = wanted === bySun() ? undefined : wanted
  unsaved = undefined
  try {
    if (choice) localStorage.theme = choice
    else localStorage.removeItem('theme')
  } catch {
    unsaved = choice
  }
  turn(choice)
})

function follow() {
  if (document.hidden) return
  const choice = unsaved ?? themeChoice()
  if ((choice || bySun()) === root.dataset.theme) change(choice)
  else turn(choice)
}
setInterval(follow, 60_000)
document.addEventListener('visibilitychange', follow)
change(themeChoice())
