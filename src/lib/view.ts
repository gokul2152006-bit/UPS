/**
 * Derives what the canvas should look like from the current analysis state.
 *
 * Pure: takes the graph plus the interaction state and returns per-node status,
 * so the React layer only renders. Kept out of `graph.ts` because it is about
 * presentation, not topology.
 */

import type { ChangeImpactResult, CombinedImpact } from './graph'
import { getChangeImpact, getCombinedImpact } from './graph'
import type { Graph } from './types'

export type AnalysisMode = 'outage' | 'change'

export type NodeStatus =
  | 'normal'
  | 'down'
  | 'impact-direct'
  | 'impact-indirect'
  | 'change-source'
  | 'change-direct'
  | 'change-indirect'
  | 'dimmed'

export interface ViewModel {
  mode: AnalysisMode
  /** Live outage state; computed whatever the mode, so the summary never goes stale. */
  outage: CombinedImpact
  change: ChangeImpactResult | null
  statuses: Map<string, NodeStatus>
  /** Impacted node -> the down node(s) it is reachable from. */
  via: Map<string, string[]>
  isolated: Set<string>
  highlightedEdges: Set<string>
  /** True when some nodes are emphasised and the rest are dimmed. */
  focused: boolean
}

export interface ViewInput {
  graph: Graph
  downIds: string[]
  mode: AnalysisMode
  selectedId: string | null
}

export function computeViewModel({ graph, downIds, mode, selectedId }: ViewInput): ViewModel {
  const outage = getCombinedImpact(graph, downIds)
  const change =
    mode === 'change' && selectedId !== null && graph.nodes.some((n) => n.id === selectedId)
      ? getChangeImpact(graph, selectedId)
      : null

  const statuses = new Map<string, NodeStatus>()
  const highlightedEdges = new Set<string>()
  let focused = false

  if (change) {
    focused = true
    for (const node of graph.nodes) statuses.set(node.id, 'dimmed')
    statuses.set(change.nodeId, 'change-source')
    for (const id of change.direct) statuses.set(id, 'change-direct')
    for (const id of change.indirect) statuses.set(id, 'change-indirect')
    for (const edge of change.downstream.edges) highlightedEdges.add(edge.id)
  } else if (outage.downIds.length > 0) {
    focused = true
    for (const node of graph.nodes) statuses.set(node.id, 'dimmed')
    for (const id of outage.impactedIds) {
      statuses.set(id, outage.depths.get(id) === 1 ? 'impact-direct' : 'impact-indirect')
    }
    for (const edge of outage.edges) highlightedEdges.add(edge.id)
  } else {
    for (const node of graph.nodes) statuses.set(node.id, 'normal')
  }

  // A node that is explicitly down always reads as down, in either mode.
  for (const id of outage.downIds) statuses.set(id, 'down')

  return {
    mode,
    outage,
    change,
    statuses,
    via: outage.sources,
    isolated: outage.isolatedIds,
    highlightedEdges,
    focused,
  }
}

/** Groups ids by their component type, for the "impacted by type" breakdown. */
export function groupByType(graph: Graph, ids: Iterable<string>): { type: string; ids: string[] }[] {
  const typeOf = new Map(graph.nodes.map((node) => [node.id, node.type]))
  const groups = new Map<string, string[]>()
  for (const id of ids) {
    const type = typeOf.get(id) ?? 'Unknown'
    const bucket = groups.get(type)
    if (bucket) bucket.push(id)
    else groups.set(type, [id])
  }
  return [...groups.entries()]
    .map(([type, list]) => ({ type, ids: list.sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => b.ids.length - a.ids.length || a.type.localeCompare(b.type))
}
