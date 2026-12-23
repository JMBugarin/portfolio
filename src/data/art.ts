import type { ImageMetadata } from 'astro'
import outlines from './outlines.json'

const files = import.meta.glob<ImageMetadata>('../assets/art/*.avif', { eager: true, import: 'default' })

export function art(name: string): ImageMetadata {
  const image = files[`../assets/art/${name}.avif`]
  if (!image) throw new Error(`No artwork named "${name}" in src/assets/art`)
  return image
}

export type Layout = 'wide' | 'tall'
type Loop = number[][]

export const layouts: Layout[] = ['wide', 'tall']
export const viewBox = (layout: Layout) => `0 0 1000 ${outlines[layout].height}`
export const path = (loop: Loop) => `M${loop.map((point) => point.join(' ')).join('L')}Z`
export const letter = (layout: Layout, index: number): Loop => outlines[layout].letters[index]!.cut

/** The page with the letters cut out of it. */
export const page = (layout: Layout) =>
  `M-2-2H1002V${outlines[layout].height + 2}H-2Z` +
  outlines[layout].letters.map(({ cut, islands }) => [cut, ...islands].map(path).join('')).join('')

/** The same letter as a CSS clip-path. */
export const clip = (layout: Layout, index: number) =>
  `polygon(${letter(layout, index)
    .map(([x, y]) => `${(x! / 10).toFixed(2)}% ${((y! / outlines[layout].height) * 100).toFixed(2)}%`)
    .join(',')})`

/** The page above the waterline. */
export const shore = `M-150-20${outlines.shore.map((point) => `L${point.join(' ')}`).join('')}L1150-20Z`
