/*
 * Where the water meets the jetty. The tide moves that line, so the foam is worked out here for the water's real height
 * instead of being baked into the mesh. Distances are in letter heights, on the lighthouse's own axes.
 */

/** The patch of water the foam map covers, its cells, and the distance past which there is no foam. */
export const SHORE = { low: [-10, -4], size: [54, 12], cells: [270, 60], far: 2.5 } as const

/** How far each cell is from the nearest stone at the waterline, as a share of `far` in 255ths. Nine numbers make a triangle, and `height` is how high the water stands on it. */
export function shoreline(triangles: Float32Array, height: number) {
  const { low, size, cells, far } = SHORE
  const [across, down] = cells
  const nearest = new Float32Array(across * down).fill(far * far)
  const cell = [size[0] / across, size[1] / down] as const

  for (let i = 0; i < triangles.length; i += 9) {
    const ends: number[] = []
    for (let k = 0; k < 3; k++) {
      const [a, b] = [i + k * 3, i + ((k + 1) % 3) * 3]
      const [low, high] = [triangles[a + 1]!, triangles[b + 1]!]
      if (low < height === high < height) continue
      const t = (height - low) / (high - low)
      ends.push(triangles[a]! + (triangles[b]! - triangles[a]!) * t, triangles[a + 2]! + (triangles[b + 2]! - triangles[a + 2]!) * t)
    }
    const [ax, az, bx, bz] = ends
    if (ax === undefined || az === undefined || bx === undefined || bz === undefined) continue
    const [dx, dz] = [bx - ax, bz - az]
    const long = dx * dx + dz * dz || 1
    const from = (a: number, b: number, axis: 0 | 1) => Math.max(0, Math.floor((Math.min(a, b) - far - low[axis]) / cell[axis]))
    const to = (a: number, b: number, axis: 0 | 1) => Math.min(cells[axis], Math.ceil((Math.max(a, b) + far - low[axis]) / cell[axis]))
    for (let row = from(az, bz, 1); row < to(az, bz, 1); row++) {
      const z = low[1] + (row + 0.5) * cell[1] - az
      for (let column = from(ax, bx, 0); column < to(ax, bx, 0); column++) {
        const x = low[0] + (column + 0.5) * cell[0] - ax
        const t = Math.min(1, Math.max(0, (x * dx + z * dz) / long))
        const gap = (x - t * dx) ** 2 + (z - t * dz) ** 2
        const at = row * across + column
        if (gap < nearest[at]!) nearest[at] = gap
      }
    }
  }
  return Uint8Array.from(nearest, (gap) => Math.round((Math.sqrt(gap) / far) * 255))
}
