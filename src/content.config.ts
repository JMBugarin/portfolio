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
    order: z.number(),
    /** Position in JOSHUABUGARIN of the letter that opens this project. */
    letter: z.number().int().min(0).max(12),
    /** Finishes the sentence "Pacer, ..." */
    short: z.string(),
    description: z.string(),
    result: z.object({ value: z.string(), label: z.string() }),
    stack: z.array(z.string()),
    code: z.url(),
    live: z.object({ label: z.string(), url: z.url() }).optional(),
    art: z.object({
      scene: z.string(),
      alt: z.string(),
      caption: z.string(),
      bars: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
    }),
    problem: z.string(),
    solution: z.string(),
    results: z.array(z.string()).min(1),
    struggles: z.array(z.object({ issue: z.string(), fix: z.string() })).default([]),
    next: z.array(z.string()).default([]),
    media: z.array(media).default([]),
  }),
})

export const collections = { projects }
