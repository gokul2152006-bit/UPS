import { describe, expect, it } from 'vitest'
import type { Graph } from '../src/lib/types'
import {
  computeMetrics,
  getBlastRadius,
  getChangeImpact,
  getCombinedImpact,
  getConnectivityScore,
  getConsumers,
  getCriticalityScore,
  getDependencies,
  getDownstream,
  getUpstream,
  inDegree,
  isFullyIsolated,
  outDegree,
  rankNodes,
} from '../src/lib/graph'
import { computeViewModel, groupByType } from '../src/lib/view'

/** Builds a graph from `{ node: [things it depends on] }`. */
function makeGraph(spec: Record<string, string[]>, types: Record<string, string> = {}): Graph {
  const ids = new Set<string>(Object.keys(spec))
  for (const deps of Object.values(spec)) for (const dep of deps) ids.add(dep)
  return {
    nodes: [...ids].sort().map((id) => ({
      id,
      name: id,
      type: types[id] ?? 'Component',
      declared: true,
      sources: ['test'],
    })),
    edges: Object.entries(spec).flatMap(([source, deps]) =>
      deps.map((target) => ({ id: `${source}->${target}`, source, target })),
    ),
  }
}

//        d
//       /
// a <- b <- c        (edges point from dependent to dependency)
// "a" is depended on by b and d; b is depended on by c.
const chain = makeGraph({ b: ['a'], c: ['b'], d: ['a'] })

describe('adjacency', () => {
  it('reads dependencies and consumers off the edge direction', () => {
    expect(getDependencies(chain, 'b')).toEqual(['a'])
    expect(getConsumers(chain, 'a').sort()).toEqual(['b', 'd'])
    expect(getDependencies(chain, 'a')).toEqual([])
  })

  it('returns empty lists for unknown ids instead of throwing', () => {
    expect(getDependencies(chain, 'nope')).toEqual([])
    expect(getConsumers(chain, 'nope')).toEqual([])
  })
})

describe('getDownstream', () => {
  it('walks the consumer direction transitively', () => {
    const result = getDownstream(chain, 'a')
    expect([...result.nodeIds].sort()).toEqual(['b', 'c', 'd'])
    expect(result.depths.get('b')).toBe(1)
    expect(result.depths.get('c')).toBe(2)
    expect(result.depths.get('d')).toBe(1)
  })

  it('excludes the source node from its own impact set', () => {
    expect(getDownstream(chain, 'a').nodeIds.has('a')).toBe(false)
  })

  it('returns the impacted edges, not just the nodes', () => {
    const ids = getDownstream(chain, 'a').edges.map((edge) => edge.id).sort()
    expect(ids).toEqual(['b->a', 'c->b', 'd->a'])
  })

  it('reports the propagation path to each impacted node', () => {
    expect(getDownstream(chain, 'a').paths.get('c')).toEqual(['a', 'b', 'c'])
  })

  it('produces end-to-end chains ending at terminal consumers', () => {
    const chains = getDownstream(chain, 'a').chains.map((path) => path.join('>')).sort()
    expect(chains).toEqual(['a>b>c', 'a>d'])
  })

  it('is empty for a node nothing depends on', () => {
    const result = getDownstream(chain, 'c')
    expect(result.nodes).toEqual([])
    expect(result.chains).toEqual([])
  })

  it('returns an empty result for an unknown node', () => {
    expect(getDownstream(chain, 'ghost').nodes).toEqual([])
  })

  it('collects cross edges inside the impacted sub-graph, not only tree edges', () => {
    // b and c both depend on a, and c also depends on b.
    const diamond = makeGraph({ b: ['a'], c: ['a', 'b'] })
    const ids = getDownstream(diamond, 'a').edges.map((edge) => edge.id).sort()
    expect(ids).toEqual(['b->a', 'c->a', 'c->b'])
  })
})

describe('getUpstream', () => {
  it('walks the dependency direction transitively', () => {
    const result = getUpstream(chain, 'c')
    expect([...result.nodeIds].sort()).toEqual(['a', 'b'])
    expect(result.paths.get('a')).toEqual(['c', 'b', 'a'])
  })
})

describe('cycle safety', () => {
  const cyclic = makeGraph({ a: ['c'], b: ['a'], c: ['b'] })

  it('terminates on a cycle and visits each node once', () => {
    const result = getDownstream(cyclic, 'a')
    expect([...result.nodeIds].sort()).toEqual(['b', 'c'])
    expect(result.nodes).toHaveLength(2)
  })

  it('terminates walking upstream through a cycle', () => {
    expect([...getUpstream(cyclic, 'a').nodeIds].sort()).toEqual(['b', 'c'])
  })

  it('still yields chains when every reachable node sits on the cycle', () => {
    const result = getDownstream(cyclic, 'a')
    expect(result.chains.length).toBeGreaterThan(0)
    for (const path of result.chains) expect(path[0]).toBe('a')
  })

  it('handles a two-node cycle in combined impact', () => {
    const pair = makeGraph({ a: ['b'], b: ['a'] })
    const combined = getCombinedImpact(pair, ['a'])
    expect([...combined.impactedIds]).toEqual(['b'])
  })
})

describe('degenerate inputs', () => {
  it('gives a disconnected node zero impact', () => {
    const lonely = makeGraph({ a: ['b'], loner: [] })
    expect(getBlastRadius(lonely, 'loner')).toBe(0)
    expect(getConnectivityScore(lonely, 'loner')).toBe(0)
  })

  it('does not loop forever on a self-reference', () => {
    const selfish: Graph = {
      nodes: [{ id: 'a', name: 'a', type: 'Component', declared: true, sources: [] }],
      edges: [{ id: 'a->a', source: 'a', target: 'a' }],
    }
    expect(getDownstream(selfish, 'a').nodes).toEqual([])
    expect(isFullyIsolated(selfish, 'a', new Set())).toBe(false)
  })

  it('handles an empty graph', () => {
    const empty: Graph = { nodes: [], edges: [] }
    expect(getBlastRadius(empty, 'a')).toBe(0)
    expect(computeMetrics(empty).totalComponents).toBe(0)
    expect(getCombinedImpact(empty, ['a']).downIds).toEqual([])
  })
})

describe('scores', () => {
  it('blast radius counts distinct downstream nodes', () => {
    expect(getBlastRadius(chain, 'a')).toBe(3)
    expect(getBlastRadius(chain, 'b')).toBe(1)
  })

  it('criticality tracks blast radius but is its own call site', () => {
    for (const node of chain.nodes) {
      expect(getCriticalityScore(chain, node.id)).toBe(getBlastRadius(chain, node.id))
    }
  })

  it('connectivity is in-degree plus out-degree', () => {
    expect(inDegree(chain, 'a')).toBe(2)
    expect(outDegree(chain, 'a')).toBe(0)
    expect(getConnectivityScore(chain, 'a')).toBe(2)
    expect(getConnectivityScore(chain, 'b')).toBe(2)
  })

  it('does not double-count a shared downstream node', () => {
    // "d" is reachable from "a" through both "b" and "c".
    const diamond = makeGraph({ b: ['a'], c: ['a'], d: ['b', 'c'] })
    expect(getBlastRadius(diamond, 'a')).toBe(3)
  })
})

describe('getCombinedImpact', () => {
  //  shared depends on both x and y; only x also feeds "xOnly".
  const multi = makeGraph({ shared: ['x', 'y'], xOnly: ['x'], leaf: ['shared'] })

  it('unions downstream sets instead of summing them', () => {
    const combined = getCombinedImpact(multi, ['x', 'y'])
    expect([...combined.impactedIds].sort()).toEqual(['leaf', 'shared', 'xOnly'])
    expect(combined.impactedIds.size).toBeLessThan(
      getBlastRadius(multi, 'x') + getBlastRadius(multi, 'y'),
    )
  })

  it('records every failure a node is reachable from', () => {
    const combined = getCombinedImpact(multi, ['x', 'y'])
    expect(combined.sources.get('shared')!.sort()).toEqual(['x', 'y'])
    expect(combined.sources.get('xOnly')).toEqual(['x'])
  })

  it('keeps the shortest propagation depth and path across failures', () => {
    const combined = getCombinedImpact(multi, ['x', 'y'])
    expect(combined.depths.get('leaf')).toBe(2)
    expect(combined.paths.get('shared')!.length).toBe(2)
  })

  it('reports a node that is itself down as down, not as collateral', () => {
    const combined = getCombinedImpact(multi, ['x', 'shared'])
    expect(combined.impactedIds.has('shared')).toBe(false)
    expect(combined.affectedIds.has('shared')).toBe(true)
    expect(combined.downIds.sort()).toEqual(['shared', 'x'])
  })

  it('matches single-node downstream when exactly one node is down', () => {
    const combined = getCombinedImpact(multi, ['x'])
    expect([...combined.impactedIds].sort()).toEqual([...getDownstream(multi, 'x').nodeIds].sort())
  })

  it('ignores duplicates and unknown ids', () => {
    const combined = getCombinedImpact(multi, ['x', 'x', 'ghost'])
    expect(combined.downIds).toEqual(['x'])
  })

  it('is empty when nothing is down', () => {
    const combined = getCombinedImpact(multi, [])
    expect(combined.impactedIds.size).toBe(0)
    expect(combined.isolatedIds.size).toBe(0)
  })
})

describe('isFullyIsolated', () => {
  // "app" survives while either replica is up; "solo" depends only on "primary".
  const redundant = makeGraph({
    app: ['replicaA', 'replicaB'],
    solo: ['primary'],
    replicaA: ['primary'],
    replicaB: ['secondary'],
  })

  it('treats a node with no dependencies as healthy unless it is itself down', () => {
    expect(isFullyIsolated(redundant, 'primary', new Set())).toBe(false)
    expect(isFullyIsolated(redundant, 'primary', new Set(['primary']))).toBe(true)
  })

  it('is false while at least one dependency path stays healthy', () => {
    expect(isFullyIsolated(redundant, 'app', new Set(['replicaA']))).toBe(false)
  })

  it('is true once every dependency is down', () => {
    expect(isFullyIsolated(redundant, 'app', new Set(['replicaA', 'replicaB']))).toBe(true)
  })

  it('is true when the remaining dependencies are themselves cut off', () => {
    // Taking out primary and secondary isolates both replicas, so app follows.
    expect(isFullyIsolated(redundant, 'app', new Set(['primary', 'secondary']))).toBe(true)
    expect(isFullyIsolated(redundant, 'solo', new Set(['primary']))).toBe(true)
  })

  it('separates "impacted" from "isolated" in combined impact', () => {
    const combined = getCombinedImpact(redundant, ['replicaA'])
    expect(combined.impactedIds.has('app')).toBe(true)
    expect(combined.isolatedIds.has('app')).toBe(false)

    const both = getCombinedImpact(redundant, ['replicaA', 'replicaB'])
    expect(both.isolatedIds.has('app')).toBe(true)
  })

  it('does not hang on a dependency cycle', () => {
    const cyclic = makeGraph({ a: ['b'], b: ['a'], c: ['a'] })
    expect(isFullyIsolated(cyclic, 'a', new Set())).toBe(false)
    expect(isFullyIsolated(cyclic, 'c', new Set(['a']))).toBe(true)
    expect(isFullyIsolated(cyclic, 'c', new Set(['b']))).toBe(true)
  })
})

describe('getChangeImpact', () => {
  const graph = makeGraph({ b: ['a'], c: ['a'], d: ['b'], e: ['d'] }, { a: 'API', d: 'Application' })

  it('splits depth-1 consumers from deeper ones', () => {
    const impact = getChangeImpact(graph, 'a')
    expect(impact.direct.sort()).toEqual(['b', 'c'])
    expect(impact.indirect.sort()).toEqual(['d', 'e'])
  })

  it('generates a scope line for the changed node and every impacted node', () => {
    const impact = getChangeImpact(graph, 'a')
    expect(impact.testScope).toHaveLength(5)
    expect(impact.testScope[0].kind).toBe('source')
    expect(impact.testScope.filter((item) => item.kind === 'direct')).toHaveLength(2)
    expect(impact.testScope.filter((item) => item.kind === 'indirect')).toHaveLength(2)
  })

  it('derives scope text from the data, including the propagation path', () => {
    const impact = getChangeImpact(graph, 'a')
    const indirect = impact.testScope.find((item) => item.nodeId === 'e')!
    expect(indirect.via).toEqual(['a', 'b', 'd', 'e'])
    expect(indirect.text).toContain('a → b → d → e')
    const direct = impact.testScope.find((item) => item.nodeId === 'b')!
    expect(direct.text).toContain('b')
    expect(direct.text).toContain('a')
  })

  it('carries the node type through to the scope items', () => {
    const impact = getChangeImpact(graph, 'a')
    expect(impact.testScope.find((item) => item.nodeId === 'd')!.type).toBe('Application')
  })

  it('produces an empty scope body for a leaf component', () => {
    const impact = getChangeImpact(graph, 'e')
    expect(impact.direct).toEqual([])
    expect(impact.indirect).toEqual([])
    expect(impact.testScope).toHaveLength(1)
  })
})

describe('metrics', () => {
  const graph = makeGraph(
    { b: ['a'], c: ['a'], d: ['b'] },
    { a: 'API', b: 'API', c: 'Database', d: 'Application' },
  )

  it('counts components by whatever types exist', () => {
    const metrics = computeMetrics(graph)
    expect(metrics.totalComponents).toBe(4)
    expect(metrics.countsByType).toEqual([
      { type: 'API', count: 2 },
      { type: 'Application', count: 1 },
      { type: 'Database', count: 1 },
    ])
    expect(metrics.types).toEqual(['API', 'Application', 'Database'])
  })

  it('picks the most connected, most critical and largest blast radius', () => {
    const metrics = computeMetrics(graph)
    expect(metrics.mostConnected!.id).toBe('a')
    expect(metrics.mostCritical!.id).toBe('a')
    expect(metrics.largestBlastRadius!.id).toBe('a')
    expect(metrics.largestBlastRadius!.blastRadius).toBe(3)
  })

  it('ranks every node by blast radius, descending', () => {
    const ranked = rankNodes(graph)
    expect(ranked.map((node) => node.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(ranked.map((node) => node.blastRadius)).toEqual([3, 1, 0, 0])
  })

  it('adapts to a type that the code has never seen', () => {
    const exotic = makeGraph({ q: ['queue'] }, { queue: 'Message Queue' })
    expect(computeMetrics(exotic).types).toContain('Message Queue')
  })
})

describe('view model', () => {
  const graph = makeGraph({ b: ['a'], c: ['b'], d: ['x'] }, { a: 'API', d: 'Application' })

  it('leaves every node normal on a healthy graph', () => {
    const view = computeViewModel({ graph, downIds: [], mode: 'outage', selectedId: null })
    expect([...view.statuses.values()].every((status) => status === 'normal')).toBe(true)
    expect(view.focused).toBe(false)
  })

  it('marks down, direct, indirect and dimmed nodes during an outage', () => {
    const view = computeViewModel({ graph, downIds: ['a'], mode: 'outage', selectedId: null })
    expect(view.statuses.get('a')).toBe('down')
    expect(view.statuses.get('b')).toBe('impact-direct')
    expect(view.statuses.get('c')).toBe('impact-indirect')
    expect(view.statuses.get('d')).toBe('dimmed')
    expect(view.focused).toBe(true)
  })

  it('keeps down nodes red while showing change impact', () => {
    const view = computeViewModel({ graph, downIds: ['x'], mode: 'change', selectedId: 'a' })
    expect(view.statuses.get('a')).toBe('change-source')
    expect(view.statuses.get('b')).toBe('change-direct')
    expect(view.statuses.get('c')).toBe('change-indirect')
    expect(view.statuses.get('x')).toBe('down')
  })

  it('still reports live outage numbers while in change mode', () => {
    const view = computeViewModel({ graph, downIds: ['a'], mode: 'change', selectedId: 'a' })
    expect(view.outage.impactedIds.size).toBe(2)
  })

  it('groups ids by type', () => {
    expect(groupByType(graph, ['a', 'd'])).toEqual([
      { type: 'API', ids: ['a'] },
      { type: 'Application', ids: ['d'] },
    ])
  })
})
