/**
 * Fast indexed unit icosphere — positions + index only.
 *
 * Same subdivision scheme as three's IcosahedronGeometry(1, detail), but
 * vertices shared between faces are de-duplicated with a numeric hash while
 * generating, instead of building a non-indexed mesh and running the generic
 * (string-keyed) mergeVertices afterwards. Detail 64: ~1.3 s → a few tens of ms.
 */
export function buildIcosphereArrays(detail: number) {
  const t = (1 + Math.sqrt(5)) / 2
  // prettier-ignore
  const base = [-1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1]
  // prettier-ignore
  const faces = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1]

  const cols = detail + 1
  const vertCount = 10 * cols * cols + 2
  const positions = new Float32Array(vertCount * 3)
  const indices = new Uint32Array(20 * cols * cols * 3)
  const lookup = new Map<number, number>()
  let nv = 0
  let ni = 0

  const Q = 50000 // quantisation for de-duplication (unit sphere → 0..100000 < 2^17)
  const K = 131072
  const addVertex = (x: number, y: number, z: number) => {
    const l = 1 / Math.hypot(x, y, z)
    x *= l
    y *= l
    z *= l
    const key = (Math.round((x + 1) * Q) * K + Math.round((y + 1) * Q)) * K + Math.round((z + 1) * Q)
    const found = lookup.get(key)
    if (found !== undefined) return found
    positions[nv * 3] = x
    positions[nv * 3 + 1] = y
    positions[nv * 3 + 2] = z
    lookup.set(key, nv)
    return nv++
  }

  const grid: number[][] = []
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f] * 3
    const b = faces[f + 1] * 3
    const c = faces[f + 2] * 3
    // build the triangular grid of vertex ids for this face (three's scheme)
    for (let i = 0; i <= cols; i++) {
      const s = i / cols
      const ajx = base[a] + (base[c] - base[a]) * s
      const ajy = base[a + 1] + (base[c + 1] - base[a + 1]) * s
      const ajz = base[a + 2] + (base[c + 2] - base[a + 2]) * s
      const bjx = base[b] + (base[c] - base[b]) * s
      const bjy = base[b + 1] + (base[c + 1] - base[b + 1]) * s
      const bjz = base[b + 2] + (base[c + 2] - base[b + 2]) * s
      const rows = cols - i
      const row: number[] = (grid[i] = [])
      for (let j = 0; j <= rows; j++) {
        if (j === 0 && i === cols) row[j] = addVertex(ajx, ajy, ajz)
        else {
          const u = rows === 0 ? 0 : j / rows
          row[j] = addVertex(ajx + (bjx - ajx) * u, ajy + (bjy - ajy) * u, ajz + (bjz - ajz) * u)
        }
      }
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < 2 * (cols - i) - 1; j++) {
        const k = Math.floor(j / 2)
        if (j % 2 === 0) {
          indices[ni++] = grid[i][k + 1]
          indices[ni++] = grid[i + 1][k]
          indices[ni++] = grid[i][k]
        } else {
          indices[ni++] = grid[i][k + 1]
          indices[ni++] = grid[i + 1][k + 1]
          indices[ni++] = grid[i + 1][k]
        }
      }
    }
  }
  return { positions: positions.subarray(0, nv * 3), indices: indices.subarray(0, ni), vertexCount: nv }
}
