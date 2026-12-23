// Packs the card renders from art/out into the images the site serves.
import { mkdir, readdir } from 'node:fs/promises'
import sharp from 'sharp'

const from = new URL('out/', import.meta.url).pathname
const to = new URL('../src/assets/cards/', import.meta.url).pathname
await mkdir(to, { recursive: true })
for (const file of (await readdir(from)).filter((name) => /-(day|night)\.png$/.test(name))) {
  const { size } = await sharp(from + file).avif({ quality: 72, effort: 6, chromaSubsampling: '4:4:4' }).toFile(to + file.replace('.png', '.avif'))
  console.log(file, Math.round(size / 1024), 'KB')
}
