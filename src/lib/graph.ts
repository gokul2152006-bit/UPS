/**
 * Pure, framework-agnostic graph algorithms.
 *
 * Nothing in this file knows about React, React Flow, YAML or the sample
 * dataset. Every function takes a `Graph` and plain ids, and every traversal
 * is cycle-safe (visited sets) -- the input is not assumed to be a DAG.
 */

import type { Graph, GraphEdge, GraphNode } from './types'

export type Direction = 'downstream' | 'upstream'

export interface GraphIndex {
  nodeById: Map<string, GraphNode>
  /** node -> ids it depends on (outgoing edges). */
  dependencies: Map<string, string[]>
  /** node -> ids that depend on it (incoming edges). */
  consumers: Map<string, string[]>
  edgeById: Map<string, GraphEdge>
}

const indexCache = new WeakMap<Graph, GraphIndex>()

/** Builds (and memoises per graph object) the adjacency index. */
export function indexGraph(graph: Graph): GraphIndex {
  const cached = indexCache.get(graph)
  if (cached) return cached

  const nodeById = new Map<string, GraphNode>()
  const dependencies = new Map<string, string[]>()
  const consumers = new Map<string, string[]>()
  const edgeById = new Map<string, GraphEdge>()

  for (const node of graph.nodes) {
    nodeById.set(node.id, node)
    dependencies.set(node.id, [])
    consumers.set(node.id, [])
  }
  for (const edge of graph.edges) {
    if (!dependencies.has(edge.source)) dependencies.set(edge.source, [])
    if (!consumers.has(edge.target)) consumers.set(edge.target, [])
    edgeById.set(edge.id, edge)
    dependencies.get(edge.source)!.push(edge.target)
    consumers.get(edge.target)!.push(edge.source)
  }

  const built: GraphIndex = { nodeById, dependencies, consumers, edgeById }
  indexCache.set(graph, built)
  return built
}

export function edgeId(source: string, target: string): string {
  return `${source}->${target}`
}

export function hasNode(graph: Graph, nodeId: string): boolean {
  return indexGraph(graph).nodeById.has(nodeId)
}

/** Ids this node depends on (depth 1, upstream). */
export function getDependencies(graph: Graph, nodeId: string): string[] {
  return indexGraph(graph).dependencies.get(nodeId) ?? []
}

/** Ids that depend on this node (depth 1, downstream). */
export function getConsumers(graph: Graph, nodeId: string): string[] {
  return indexGraph(graph).consumers.get(nodeId) ?? []
}

export interface ImpactResult {
  sourceId: string
  direction: Direction
  /** Reachable nodes, excluding the source itself, ordered by increasing depth. */
  nodes: string[]
  nodeIds: Set<string>
  /** Every edge inside the reachable sub-graph, in model orientation. */
  edges: GraphEdge[]
  /** Shortest hop count from the source. */
  depths: Map<string, number>
  /** Shortest path source -> node, inclusive of both ends. */
  paths: Map<string, string[]>
  /** Readable end-to-end chains, i.e. paths to the terminal reachable nodes. */
  chains: string[][]
}

function emptyResult(sourceId: string, direction: Direction): ImpactResult {
  return {
    sourceId,
    direction,
    nodes: [],
    nodeIds: new Set(),
    edges: [],
    depths: new Map(),
    paths: new Map(),
    chains: [],
  }
}

function traverse(graph: Graph, startId: string, direction: Direction): ImpactResult {
  const idx = indexGraph(graph)
  if (!idx.nodeById.has(startId)) return emptyResult(startId, direction)

  const neighboursOf = (id: string) =>
    direction === 'downstream' ? (idx.consumers.get(id) ?? []) : (idx.dependencies.get(id) ?? [])

  const visited = new Set<string>([startId])
  const depths = new Map<string, number>([[startId, 0]])
  const parent = new Map<string, string>()
  const order: string[] = []
  const edges = new Map<string, GraphEdge>()

  const queue: string[] = [startId]
  while (queue.length > 0) {
    const current = queue.shift()!
    const depth = depths.get(current)!
    for (const next of neighboursOf(current)) {
      // Record the connecting edge even when `next` was already seen, so the
      // result carries the full sub-graph rather than just the BFS tree.
      const id =
        direction === 'downstream' ? edgeId(next, current) : edgeId(current, next)
      const edge = idx.edgeById.get(id)
      if (edge) edges.set(edge.id, edge)

      if (next === startId || visited.has(next)) continue
      visited.add(next)
      depths.set(next, depth + 1)
      parent.set(next, current)
      order.push(next)
      queue.push(next)
    }
  }

  const paths = new Map<string, string[]>()
  paths.set(startId, [startId])
  for (const id of order) {
    const path: string[] = [id]
    let cursor = id
    while (parent.has(cursor)) {
      cursor = parent.get(cursor)!
      path.push(cursor)
    }
    path.reverse()
    paths.set(id, path)
  }

  const reached = new Set(order)
  // A chain ends where impact stops propagating: no onward neighbour that is
  // itself part of the reachable set.
  const terminals = order.filter(
    (id) => !neighboursOf(id).some((n) => reached.has(n)),
  )
  const chainSources = terminals.length > 0 ? terminals : order
  const chains = chainSources.map((id) => paths.get(id)!)

  return {
    sourceId: startId,
    direction,
    nodes: order,
    nodeIds: reached,
    edges: [...edges.values()],
    depths,
    paths,
    chains,
  }
}

/** "What breaks if this fails" -- everything that (transitively) depends on the node. */
export function getDownstream(graph: Graph, nodeId: string): ImpactResult {
  return traverse(graph, nodeId, 'downstream')
}

/** "What does this depend on" -- everything the node (transitively) relies on. */
export function getUpstream(graph: Graph, nodeId: string): ImpactResult {
  return traverse(graph, nodeId, 'upstream')
}

/** Total distinct downstream components. */
export function getBlastRadius(graph: Graph, nodeId: string): number {
  return getDownstream(graph, nodeId).nodes.length
}

/**
 * Named separately from `getBlastRadius` on purpose: today the dataset's
 * convention is "criticality == blast radius", but scoring can evolve (type
 * weighting, depth decay) without touching any call site.
 */
export function getCriticalityScore(graph: Graph, nodeId: string): number {
  return getBlastRadius(graph, nodeId)
}

export function inDegree(graph: Graph, nodeId: string): number {
  return getConsumers(graph, nodeId).length
}

export function outDegree(graph: Graph, nodeId: string): number {
  return getDependencies(graph, nodeId).length
}

/** Most-connected score: in-degree + out-degree. */
export function getConnectivityScore(graph: Graph, nodeId: string): number {
  return inDegree(graph, nodeId) + outDegree(graph, nodeId)
}

export interface CombinedImpact {
  /** The nodes explicitly toggled down (filtered to ids that exist). */
  downIds: string[]
  /** Deduped union of downstream sets, excluding the down nodes themselves. */
  impactedIds: Set<string>
  /** impacted ∪ down -- everything rendered as "not healthy". */
  affectedIds: Set<string>
  /** Impacted node -> which down node(s) it is reachable from. */
  sources: Map<string, string[]>
  /** Impacted node -> shortest hop count from the nearest down node. */
  depths: Map<string, number>
  /** Shortest propagation chain reaching each impacted node. */
  paths: Map<string, string[]>
  /** Deduped union of the traversed edges. */
  edges: GraphEdge[]
  perSource: Map<string, ImpactResult>
  /** Impacted nodes with no remaining healthy path to a working dependency. */
  isolatedIds: Set<string>
}

/**
 * Union (not sum) of the downstream sets of every down node. Shared downstream
 * components are counted once, and each keeps the list of failures it can be
 * reached from.
 */
export function getCombinedImpact(graph: Graph, nodeIds: string[]): CombinedImpact {
  const idx = indexGraph(graph)
  const downIds = [...new Set(nodeIds)].filter((id) => idx.nodeById.has(id))
  const downSet = new Set(downIds)

  const impactedIds = new Set<string>()
  const sources = new Map<string, string[]>()
  const depths = new Map<string, number>()
  const paths = new Map<string, string[]>()
  const edges = new Map<string, GraphEdge>()
  const perSource = new Map<string, ImpactResult>()

  for (const downId of downIds) {
    const result = getDownstream(graph, downId)
    perSource.set(downId, result)
    for (const edge of result.edges) edges.set(edge.id, edge)
    for (const id of result.nodes) {
      // A node that is itself down is reported as down, not as collateral.
      if (downSet.has(id)) continue
      impactedIds.add(id)
      const via = sources.get(id)
      if (via) via.push(downId)
      else sources.set(id, [downId])

      const depth = result.depths.get(id)!
      if (!depths.has(id) || depth < depths.get(id)!) {
        depths.set(id, depth)
        paths.set(id, result.paths.get(id)!)
      }
    }
  }

  const affectedIds = new Set<string>([...downSet, ...impactedIds])
  const isolatedIds = new Set<string>()
  if (downIds.length > 0) {
    const memo = new Map<string, boolean>()
    for (const id of impactedIds) {
      if (isFullyIsolated(graph, id, downSet, memo)) isolatedIds.add(id)
    }
  }

  return {
    downIds,
    impactedIds,
    affectedIds,
    sources,
    depths,
    paths,
    edges: [...edges.values()],
    perSource,
    isolatedIds,
  }
}

/**
 * True when no healthy path into `nodeId` remains: every dependency is either
 * down itself or is transitively cut off too.
 *
 * A node with no dependencies is self-sufficient, so it is only isolated when
 * it is itself down. Cycles resolve optimistically (a node currently being
 * evaluated is not treated as proof of isolation), which keeps a healthy
 * cyclic pair healthy while still isolating it once a real failure cuts it off.
 */
export function isFullyIsolated(
  graph: Graph,
  nodeId: string,
  downNodeIds: Set<string>,
  memo: Map<string, boolean> = new Map(),
  inProgress: Set<string> = new Set(),
): boolean {
  if (downNodeIds.has(nodeId)) return true
  const cached = memo.get(nodeId)
  if (cached !== undefined) return cached
  if (inProgress.has(nodeId)) return false

  const deps = getDependencies(graph, nodeId).filter((dep) => dep !== nodeId)
  if (deps.length === 0) return false

  inProgress.add(nodeId)
  const isolated = deps.every((dep) =>
    isFullyIsolated(graph, dep, downNodeIds, memo, inProgress),
  )
  inProgress.delete(nodeId)
  memo.set(nodeId, isolated)
  return isolated
}

export interface TestScopeItem {
  nodeId: string
  type: string
  kind: 'source' | 'direct' | 'indirect'
  /** Propagation path from the modified component to this one. */
  via: string[]
  text: string
}

export interface ChangeImpactResult {
  nodeId: string
  /** Depth-1 consumers. */
  direct: string[]
  /** Depth >= 2 consumers. */
  indirect: string[]
  downstream: ImpactResult
  testScope: TestScopeItem[]
}

/**
 * "What do I need to test if I modify this" -- direct vs indirect impact plus a
 * rule-based validation scope. The wording is generated from the graph itself,
 * so it stays sensible for any dataset.
 */
export function getChangeImpact(graph: Graph, nodeId: string): ChangeImpactResult {
  const idx = indexGraph(graph)
  const downstream = getDownstream(graph, nodeId)
  const direct = downstream.nodes.filter((id) => downstream.depths.get(id) === 1)
  const indirect = downstream.nodes.filter((id) => (downstream.depths.get(id) ?? 0) >= 2)

  const typeOf = (id: string) => idx.nodeById.get(id)?.type ?? 'Unknown'
  const testScope: TestScopeItem[] = []

  if (idx.nodeById.has(nodeId)) {
    testScope.push({
      nodeId,
      type: typeOf(nodeId),
      kind: 'source',
      via: [nodeId],
      text: `Unit and contract test ${nodeId} (${typeOf(nodeId)}) — the component being changed.`,
    })
  }
  for (const id of direct) {
    testScope.push({
      nodeId: id,
      type: typeOf(id),
      kind: 'direct',
      via: downstream.paths.get(id) ?? [nodeId, id],
      text: `Revalidate ${id} (${typeOf(id)}) — it calls ${nodeId} directly; re-run its integration tests against the new behaviour.`,
    })
  }
  for (const id of indirect) {
    const path = downstream.paths.get(id) ?? [nodeId, id]
    testScope.push({
      nodeId: id,
      type: typeOf(id),
      kind: 'indirect',
      via: path,
      text: `Regression-test ${id} (${typeOf(id)}) — impacted indirectly via ${path.join(' → ')}.`,
    })
  }

  return { nodeId, direct, indirect, downstream, testScope }
}

export interface RankedNode {
  id: string
  type: string
  blastRadius: number
  criticality: number
  connectivity: number
  inDegree: number
  outDegree: number
}

export function rankNodes(graph: Graph): RankedNode[] {
  return graph.nodes
    .map((node) => ({
      id: node.id,
      type: node.type,
      blastRadius: getBlastRadius(graph, node.id),
      criticality: getCriticalityScore(graph, node.id),
      connectivity: getConnectivityScore(graph, node.id),
      inDegree: inDegree(graph, node.id),
      outDegree: outDegree(graph, node.id),
    }))
    .sort((a, b) => b.blastRadius - a.blastRadius || a.id.localeCompare(b.id))
}

export interface GraphMetrics {
  totalComponents: number
  /** Counts per whatever `type` strings exist in the data. */
  countsByType: { type: string; count: number }[]
  types: string[]
  mostConnected: RankedNode | null
  mostCritical: RankedNode | null
  largestBlastRadius: RankedNode | null
  /** All nodes ranked by blast radius, descending. */
  ranking: RankedNode[]
  edgeCount: number
  isolatedComponents: string[]
}

export function computeMetrics(graph: Graph): GraphMetrics {
  const ranking = rankNodes(graph)
  const counts = new Map<string, number>()
  for (const node of graph.nodes) counts.set(node.type, (counts.get(node.type) ?? 0) + 1)

  const pickMax = (key: 'connectivity' | 'criticality' | 'blastRadius'): RankedNode | null =>
    ranking.reduce<RankedNode | null>(
      (best, node) => (best === null || node[key] > best[key] ? node : best),
      null,
    )

  return {
    totalComponents: graph.nodes.length,
    countsByType: [...counts.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
    types: [...counts.keys()].sort((a, b) => a.localeCompare(b)),
    mostConnected: pickMax('connectivity'),
    mostCritical: pickMax('criticality'),
    largestBlastRadius: pickMax('blastRadius'),
    ranking,
    edgeCount: graph.edges.length,
    isolatedComponents: ranking
      .filter((node) => node.connectivity === 0)
      .map((node) => node.id),
  }
}
