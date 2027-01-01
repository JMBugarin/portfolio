const base = import.meta.env.BASE_URL.replace(/\/$/, '')

export const href = (path = '') => `${base}/${path.replace(/^\//, '')}`

export const site = {
  name: 'Joshua Bugarin',
  description:
    'Computer science student at UC Santa Cruz. A learned cache policy in Rust, a live bus service in Go, a campus map, and what each one measured.',
  email: 'jbugarin85424@gmail.com',
  github: 'https://github.com/JMBugarin',
  linkedin: 'https://linkedin.com/in/Joshua-bugarin',
  resume: 'resume/Joshua-Bugarin-Resume.pdf',
  toolbox: [
    { label: 'Languages', items: ['Python', 'Rust', 'Go', 'C', 'TypeScript', 'Dart', 'Swift', 'SQL'] },
    { label: 'Services', items: ['PostgreSQL', 'Docker', 'AWS EC2', 'Linux', 'GitHub Actions', 'k6'] },
    { label: 'Libraries', items: ['LightGBM', 'OpenCV', 'NumPy', 'React Native', 'Expo', 'React', 'MapLibre', 'PySide6'] },
  ],
}

/** A project's day colour in the light of a sunset. */
const evening = (day: string) => {
  const [from, sun] = [day, '#d8a78c'].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
  return `#${from!.map((value, i) => Math.round(value + (sun![i]! - value) * 0.4).toString(16).padStart(2, '0')).join('')}`
}
export const hours = ([day, night]: [string, string]): [string, string, string] => [day, evening(day), night]
/** The colour of the hour. The sun moves --late from 0% to 100% over the light day. */
export const byHour = ([day, sunset, night]: [string, string, string]) =>
  `light-dark(color-mix(in srgb-linear, ${day}, ${sunset} var(--late)), ${night})`
