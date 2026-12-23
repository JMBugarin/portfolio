declare global {
  function applyTheme(choice?: 'light' | 'dark'): void
}

const root = document.documentElement
const system = matchMedia('(prefers-color-scheme: dark)')
const button = document.querySelector<HTMLButtonElement>('.theme')!

export const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches)

function changed() {
  button.setAttribute('aria-label', isDark() ? 'Switch to light theme' : 'Switch to dark theme')
  root.dispatchEvent(new Event('themechange'))
}

button.addEventListener('click', () => {
  const choice = isDark() ? 'light' : 'dark'
  try {
    localStorage.theme = choice
  } catch {
    // Private windows can refuse storage. The choice still holds for this page.
  }
  const change = () => {
    applyTheme(choice)
    changed()
  }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  root.classList.add('switching')
  document.startViewTransition(change).finished.finally(() => root.classList.remove('switching'))
})
system.addEventListener('change', changed)
changed()
