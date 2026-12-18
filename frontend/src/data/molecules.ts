/**
 * Ball-and-stick molecule definitions for the Molecule specimen.
 * Coordinates are in ångström and approximate but plausible (ideal ring
 * geometry, standard bond lengths, tetrahedral methyl groups). Not
 * crystallographic data.
 */
export type Element = 'C' | 'H' | 'N' | 'O'

export type MoleculeAtom = { el: Element; pos: [number, number, number]; label?: string }
export type MoleculeBond = { a: number; b: number; order: 1 | 2 }

export type MoleculeId = 'caffeine' | 'water' | 'methane'

export type MoleculeDef = {
  id: MoleculeId
  name: string
  formula: string
  atoms: MoleculeAtom[]
  bonds: MoleculeBond[]
}

type V = [number, number, number]
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s]
const polar = (r: number, deg: number): V => {
  const t = (deg * Math.PI) / 180
  return [r * Math.cos(t), r * Math.sin(t), 0]
}
const unit = (deg: number) => polar(1, deg)

/** Three tetrahedral hydrogens on a methyl carbon whose bond points along `dirDeg` (in-plane). */
function methylH(c: V, dirDeg: number): V[] {
  const d = unit(dirDeg)
  const perpA = unit(dirDeg + 90)
  const perpB: V = [0, 0, 1]
  const along = 0.363 // cos(180-109.5) * 1.09
  const radial = 1.028 // sin(...) * 1.09
  return [0, 120, 240].map((phi) => {
    const p = (phi * Math.PI) / 180
    const r = add(scale(perpA, Math.cos(p) * radial), scale(perpB, Math.sin(p) * radial))
    return add(add(c, scale(d, along)), r)
  })
}

function buildCaffeine(): MoleculeDef {
  // six-membered ring (pyrimidinedione) centred at origin
  const R6 = 1.4
  const N1 = polar(R6, 150)
  const C2 = polar(R6, 210)
  const N3 = polar(R6, 270)
  const C4 = polar(R6, 330)
  const C5 = polar(R6, 30)
  const C6 = polar(R6, 90)
  // five-membered (imidazole) ring fused on the C4–C5 edge
  const side = 1.38
  const apothem = side / (2 * Math.tan(Math.PI / 5))
  const R5 = side / (2 * Math.sin(Math.PI / 5))
  const c5: V = [R6 * Math.cos(Math.PI / 6) + apothem, 0, 0]
  const N7 = add(c5, polar(R5, 72))
  const C8 = add(c5, polar(R5, 0))
  const N9 = add(c5, polar(R5, -72))

  const O2 = add(C2, polar(1.23, 210))
  const O6 = add(C6, polar(1.23, 90))
  const Me1 = add(N1, polar(1.47, 150))
  const Me3 = add(N3, polar(1.47, 270))
  const Me7 = add(N7, polar(1.47, 72))
  const H8 = add(C8, polar(1.08, 0))

  const atoms: MoleculeAtom[] = [
    { el: 'N', pos: N1, label: 'N1' }, // 0
    { el: 'C', pos: C2, label: 'C2' }, // 1
    { el: 'N', pos: N3, label: 'N3' }, // 2
    { el: 'C', pos: C4, label: 'C4' }, // 3
    { el: 'C', pos: C5, label: 'C5' }, // 4
    { el: 'C', pos: C6, label: 'C6' }, // 5
    { el: 'N', pos: N7, label: 'N7' }, // 6
    { el: 'C', pos: C8, label: 'C8' }, // 7
    { el: 'N', pos: N9, label: 'N9' }, // 8
    { el: 'O', pos: O2, label: 'O2' }, // 9
    { el: 'O', pos: O6, label: 'O6' }, // 10
    { el: 'C', pos: Me1, label: 'CH3' }, // 11
    { el: 'C', pos: Me3, label: 'CH3' }, // 12
    { el: 'C', pos: Me7, label: 'CH3' }, // 13
    { el: 'H', pos: H8, label: 'H' }, // 14
  ]
  const bonds: MoleculeBond[] = [
    { a: 0, b: 1, order: 1 },
    { a: 1, b: 2, order: 1 },
    { a: 2, b: 3, order: 1 },
    { a: 3, b: 4, order: 2 },
    { a: 4, b: 5, order: 1 },
    { a: 5, b: 0, order: 1 },
    { a: 4, b: 6, order: 1 },
    { a: 6, b: 7, order: 1 },
    { a: 7, b: 8, order: 2 },
    { a: 8, b: 3, order: 1 },
    { a: 1, b: 9, order: 2 },
    { a: 5, b: 10, order: 2 },
    { a: 0, b: 11, order: 1 },
    { a: 2, b: 12, order: 1 },
    { a: 6, b: 13, order: 1 },
    { a: 7, b: 14, order: 1 },
  ]
  const methyls: [number, number][] = [
    [11, 150],
    [12, 270],
    [13, 72],
  ]
  for (const [ci, dir] of methyls) {
    for (const h of methylH(atoms[ci].pos, dir)) {
      atoms.push({ el: 'H', pos: h, label: 'H' })
      bonds.push({ a: ci, b: atoms.length - 1, order: 1 })
    }
  }
  return { id: 'caffeine', name: 'Caffeine', formula: 'C8H10N4O2', atoms, bonds }
}

function buildWater(): MoleculeDef {
  const half = (104.5 / 2) * (Math.PI / 180)
  const r = 0.958
  return {
    id: 'water',
    name: 'Water',
    formula: 'H2O',
    atoms: [
      { el: 'O', pos: [0, 0.12, 0], label: 'O' },
      { el: 'H', pos: [-r * Math.sin(half), 0.12 - r * Math.cos(half), 0], label: 'H' },
      { el: 'H', pos: [r * Math.sin(half), 0.12 - r * Math.cos(half), 0], label: 'H' },
    ],
    bonds: [
      { a: 0, b: 1, order: 1 },
      { a: 0, b: 2, order: 1 },
    ],
  }
}

function buildMethane(): MoleculeDef {
  const k = 1.09 / Math.sqrt(3)
  return {
    id: 'methane',
    name: 'Methane',
    formula: 'CH4',
    atoms: [
      { el: 'C', pos: [0, 0, 0], label: 'C' },
      { el: 'H', pos: [k, k, k], label: 'H' },
      { el: 'H', pos: [-k, -k, k], label: 'H' },
      { el: 'H', pos: [-k, k, -k], label: 'H' },
      { el: 'H', pos: [k, -k, -k], label: 'H' },
    ],
    bonds: [1, 2, 3, 4].map((b) => ({ a: 0, b, order: 1 as const })),
  }
}

export const molecules: MoleculeDef[] = [buildCaffeine(), buildWater(), buildMethane()]

/** Desaturated CPK-like palette (specimen style, not toy-bright). */
export const elementStyle: Record<Element, { color: string; radius: number; name: string }> = {
  C: { color: '#4a4d50', radius: 0.4, name: 'Carbon' },
  H: { color: '#e6e4dd', radius: 0.26, name: 'Hydrogen' },
  N: { color: '#5a6c88', radius: 0.38, name: 'Nitrogen' },
  O: { color: '#a4544c', radius: 0.38, name: 'Oxygen' },
}
