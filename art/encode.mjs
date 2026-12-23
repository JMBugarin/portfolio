// Packs renders from art/out into the masters Astro resizes at build time: node art/encode.mjs [name ...]
import { readdir, mkdir } from 'node:fs/promises'
import sharp from 'sharp'

const from = new URL('out/', import.meta.url).pathname
const to = new URL('../src/assets/art/', import.meta.url).pathname
await mkdir(to, { recursive: true })
const only = process.argv.slice(2)
for (const file of await readdir(from)) {
  if (only.length && !only.includes(file.replace('.png', ''))) continue
  // Page shadows fainter than 6% only show up as compression blocks.
  const { size } = await sharp(from + file).linear([1, 1, 1, 1.064], [0, 0, 0, -16]).avif({ quality: 82, effort: 6, chromaSubsampling: '4:4:4' }).toFile(to + file.replace('.png', '.avif'))
  console.log(file, Math.round(size / 1024), 'KB')
}
