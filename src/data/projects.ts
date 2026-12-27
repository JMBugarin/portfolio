import { getCollection } from 'astro:content'
import { href } from './site'

/** Every project, newest first. */
export async function newestFirst() {
  return (await getCollection('projects')).sort((a, b) => b.data.started.getTime() - a.data.started.getTime())
}

export async function latestProjectHref() {
  const [latest] = await newestFirst()
  return latest ? href(`projects/${latest.id}/`) : href('#projects')
}

/** "Dec 2026". Dates in the content are UTC days, so they are read in UTC. */
export const month = (date: Date) => date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })
