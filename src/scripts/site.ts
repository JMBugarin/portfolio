type Theme = 'light' | 'dark'
declare global {
  function applyTheme(theme?: Theme): void
  function themeByClock(): Theme
}

let switching: ViewTransition | undefined
let unsaved: Theme | undefined // Private windows can refuse storage. The choice still holds for this page.
const root = document.documentElement
const button = document.querySelector<HTMLButtonElement>('.theme')!

export const isDark = () => root.dataset.theme === 'dark'

function label() {
  button.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme')
}

function turn(theme: Theme) {
  const change = () => {
    applyTheme(theme)
    label()
    root.dispatchEvent(new Event('themechange'))
  }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  root.classList.add('switching')
  const transition = (switching = document.startViewTransition(change))
  transition.finished.finally(() => transition === switching && root.classList.remove('switching'))
}

button.addEventListener('click', () => {
  const choice = isDark() ? 'light' : 'dark'
  // Back to what the clock says is back to following it.
  unsaved = choice === themeByClock() ? undefined : choice
  try {
    if (unsaved) localStorage.theme = unsaved
    else localStorage.removeItem('theme')
    unsaved = undefined
  } catch {}
  turn(choice)
})

function follow() {
  if (document.hidden) return
  let choice = unsaved
  try {
    choice ??= localStorage.theme
  } catch {}
  const theme = choice || themeByClock()
  if (theme !== root.dataset.theme) turn(theme)
}
setInterval(follow, 60_000)
document.addEventListener('visibilitychange', follow)
label()
