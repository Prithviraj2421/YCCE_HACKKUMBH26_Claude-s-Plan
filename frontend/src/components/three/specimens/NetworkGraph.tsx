import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  RingGeometry,
  SphereGeometry,
  Vector3,
  DoubleSide,
  Mesh,
  Quaternion,
} from 'three'
import { PALETTE, damp } from './specimenMaterials'

export type NetworkGraphProps = { running?: boolean }

const NODE_COUNT = 24
const RADIUS = 1.5
const STEP = 0.62 // seconds per BFS level
const HOLD = 1.8 // seconds the completed traversal is held before looping

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Graph = {
  nodes: Vector3[]
  edges: [number, number][]
  level: number[]
  parent: number[]
  maxLevel: number
}

function buildGraph(): Graph {
  const rand = rng(7)
  // Fibonacci sphere with gentle jitter, flattened slightly into an ellipsoid
  const nodes: Vector3[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < NODE_COUNT; i++) {
    const y = 1 - (i / (NODE_COUNT - 1)) * 2
    const r = Math.sqrt(1 - y * y)
    const th = golden * i
    const j = 0.85 + rand() * 0.3
    nodes.push(new Vector3(Math.cos(th) * r * RADIUS * j, y * RADIUS * 0.78 * j, Math.sin(th) * r * RADIUS * j))
  }
  // 3-nearest-neighbour edges
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  const set = new Set<string>()
  const edges: [number, number][] = []
  const addEdge = (a: number, b: number) => {
    const k = key(a, b)
    if (a === b || set.has(k)) return
    set.add(k)
    edges.push([Math.min(a, b), Math.max(a, b)])
  }
  nodes.forEach((p, i) => {
    nodes
      .map((q, j) => ({ j, d: p.distanceToSquared(q) }))
      .filter((o) => o.j !== i)
      .sort((x, y) => x.d - y.d)
      .slice(0, 3)
      .forEach((o) => addEdge(i, o.j))
  })
  // guarantee connectivity: join components by their closest pair
  const comp = nodes.map((_, i) => i)
  const find = (i: number): number => (comp[i] === i ? i : (comp[i] = find(comp[i])))
  edges.forEach(([a, b]) => (comp[find(a)] = find(b)))
  for (;;) {
    const roots = new Set(nodes.map((_, i) => find(i)))
    if (roots.size <= 1) break
    let best: [number, number, number] = [0, 0, Infinity]
    for (let a = 0; a < NODE_COUNT; a++)
      for (let b = 0; b < NODE_COUNT; b++)
        if (find(a) !== find(b)) {
          const d = nodes[a].distanceToSquared(nodes[b])
          if (d < best[2]) best = [a, b, d]
        }
    addEdge(best[0], best[1])
    comp[find(best[0])] = find(best[1])
  }
  // breadth-first search from node 0
  const adj: number[][] = nodes.map(() => [])
  edges.forEach(([a, b]) => {
    adj[a].push(b)
    adj[b].push(a)
  })
  const level = nodes.map(() => -1)
  const parent = nodes.map(() => -1)
  level[0] = 0
  const queue = [0]
  while (queue.length) {
    const u = queue.shift() as number
    for (const v of adj[u])
      if (level[v] < 0) {
        level[v] = level[u] + 1
        parent[v] = u
        queue.push(v)
      }
  }
  return { nodes, edges, level, parent, maxLevel: Math.max(...level) }
}

/**
 * Technology specimen: a breadth-first search wave moving through a fixed
 * 24-node graph. Visited nodes turn bronze; tree edges trace from parent
 * to child; the traversal holds, then loops.
 */
export function NetworkGraph({ running = true }: NetworkGraphProps) {
  const graph = useMemo(buildGraph, [])
  const groupRef = useRef<Group>(null)
  const nodesRef = useRef<InstancedMesh>(null)
  const sourceRef = useRef<Mesh>(null)
  const clock = useRef(0)
  const visit = useRef<number[]>(graph.nodes.map(() => 0))

  const res = useMemo(() => {
    const nodeGeo = new SphereGeometry(1, 20, 14)
    const nodeMat = new MeshBasicMaterial({ color: new Color('#ffffff') })
    const ringGeo = new RingGeometry(0.105, 0.115, 48)
    const ringMat = new MeshBasicMaterial({ color: new Color(PALETTE.accent), side: DoubleSide, transparent: true })

    const basePos = new Float32Array(graph.edges.length * 6)
    graph.edges.forEach(([a, b], i) => {
      graph.nodes[a].toArray(basePos, i * 6)
      graph.nodes[b].toArray(basePos, i * 6 + 3)
    })
    const baseGeo = new BufferGeometry()
    baseGeo.setAttribute('position', new BufferAttribute(basePos, 3))
    const baseMat = new LineBasicMaterial({ color: new Color(PALETTE.porcelain), transparent: true, opacity: 0.18 })
    const baseLines = new LineSegments(baseGeo, baseMat)

    const treeChildren = graph.nodes.map((_, i) => i).filter((i) => graph.parent[i] >= 0)
    const tracePos = new Float32Array(treeChildren.length * 6)
    const traceGeo = new BufferGeometry()
    traceGeo.setAttribute('position', new BufferAttribute(tracePos, 3))
    const traceMat = new LineBasicMaterial({ color: new Color(PALETTE.accent), transparent: true, opacity: 0.9 })
    const traceLines = new LineSegments(traceGeo, traceMat)
    traceLines.frustumCulled = false

    return { nodeGeo, nodeMat, ringGeo, ringMat, baseGeo, baseMat, baseLines, traceGeo, traceMat, traceLines, treeChildren }
  }, [graph])

  useEffect(
    () => () => {
      ;[res.nodeGeo, res.ringGeo, res.baseGeo, res.traceGeo].forEach((g) => g.dispose())
      ;[res.nodeMat, res.ringMat, res.baseMat, res.traceMat].forEach((m) => m.dispose())
    },
    [res],
  )

  // unvisited: muted grey (ink-family, readable on paper); visited: bronze
  const dim = useMemo(() => new Color(PALETTE.stone), [])
  const lit = useMemo(() => new Color(PALETTE.accent), [])
  const tmpC = useMemo(() => new Color(), [])
  const tmpM = useMemo(() => new Matrix4(), [])
  const tmpV = useMemo(() => new Vector3(), [])
  const tmpQ = useMemo(() => new Quaternion(), [])

  useLayoutEffect(() => {
    const mesh = nodesRef.current
    if (!mesh) return
    graph.nodes.forEach((p, i) => {
      tmpM.makeScale(0.045, 0.045, 0.045).setPosition(p)
      mesh.setMatrixAt(i, tmpM)
      mesh.setColorAt(i, dim)
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }, [graph, dim, tmpM])

  const cycle = (graph.maxLevel + 1) * STEP + HOLD

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    // when paused, show the completed traversal (static, still informative)
    if (running) clock.current = (clock.current + dt) % cycle
    const t = running ? clock.current : cycle
    if (running && groupRef.current) groupRef.current.rotation.y += dt * 0.08

    const mesh = nodesRef.current
    if (mesh) {
      graph.nodes.forEach((p, i) => {
        const target = t >= graph.level[i] * STEP ? 1 : 0
        const v = running ? damp(visit.current[i], target, 9, dt) : 1
        visit.current[i] = v
        // a decelerating scale settle when a node is reached
        const since = t - graph.level[i] * STEP
        const pop = running && since > 0 && since < 0.5 ? Math.sin((since / 0.5) * Math.PI) * 0.35 * (1 - since / 0.5) : 0
        const s = (i === 0 ? 0.06 : 0.045) * (1 + pop + v * 0.2)
        tmpM.makeScale(s, s, s).setPosition(p)
        mesh.setMatrixAt(i, tmpM)
        tmpC.copy(dim).lerp(lit, v)
        mesh.setColorAt(i, tmpC)
      })
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }

    // trace tree edges progressively from parent to child
    const pos = res.traceGeo.attributes.position as BufferAttribute
    const arr = pos.array as Float32Array
    res.treeChildren.forEach((c, k) => {
      const parentIdx = graph.parent[c]
      const start = graph.level[parentIdx] * STEP
      const prog = Math.min(1, Math.max(0, (t - start) / STEP))
      const e = 1 - Math.pow(1 - prog, 3)
      const a = graph.nodes[parentIdx]
      tmpV.copy(a).lerp(graph.nodes[c], e)
      a.toArray(arr, k * 6)
      tmpV.toArray(arr, k * 6 + 3)
    })
    pos.needsUpdate = true
    // fade the trace out at the end of each loop
    const fadeOut = running ? 1 - Math.min(1, Math.max(0, (t - (cycle - 0.5)) / 0.5)) : 1
    res.traceMat.opacity = 0.85 * fadeOut
    res.ringMat.opacity = 0.9

    const ring = sourceRef.current
    if (ring && groupRef.current) {
      // billboard the source marker toward the camera
      groupRef.current.getWorldQuaternion(tmpQ)
      ring.quaternion.copy(tmpQ.invert().multiply(state.camera.quaternion))
    }
  })

  return (
    <group ref={groupRef} name="network-graph">
      <primitive object={res.baseLines} />
      <primitive object={res.traceLines} />
      <instancedMesh ref={nodesRef} args={[res.nodeGeo, res.nodeMat, graph.nodes.length]} raycast={() => null} />
      <mesh ref={sourceRef} geometry={res.ringGeo} material={res.ringMat} position={graph.nodes[0]} raycast={() => null} />
    </group>
  )
}
