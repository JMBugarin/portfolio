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
