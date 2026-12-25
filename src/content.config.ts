import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'

const media = z.object({
  kind: z.enum(['video', 'image']),
  group: z.enum(['demo', 'interface', 'results']),
  src: z.string(),
  poster: z.string().optional(),
  alt: z.string(),
  caption: z.string(),
  width: z.number(),
  height: z.number(),
})

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    /** The day of the repository's first commit. The newest project comes first. */
    started: z.coerce.date(),
    /** Its pale colour, by day and by night. */
    tint: z.tuple([z.string(), z.string()]),
    /** The line on the project's card. */
    summary: z.string(),
    description: z.string(),
    result: z.object({ value: z.string(), label: z.string() }),
    stack: z.array(z.string()),
    code: z.url(),
    live: z.object({ label: z.string(), url: z.url() }).optional(),
    problem: z.string(),
    solution: z.string(),
    /** A small diagram of it: blocks with arrows between them. A step can hold a few that happen side by side. */
    flow: z.array(z.array(z.object({ name: z.string(), does: z.string().optional() }))).optional(),
    results: z.array(z.string()).min(1),
    struggles: z.array(z.object({ issue: z.string(), fix: z.string() })).default([]),
    next: z.array(z.string()).default([]),
    media: z.array(media).default([]),
  }),
})

export const collections = { projects }
