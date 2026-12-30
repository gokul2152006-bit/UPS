/**
 * Auto-layout via dagre. Nodes are never hand-positioned.
 *
 * Edges are fed to dagre in *impact* orientation (dependency -> consumer) so a
 * left-to-right layout reads the way the analysis does: sources of failure on
 * the left, everything they can break to the right.
 */

import dagre from 'dagre'
import type { GraphEdge } from './types'

export type LayoutDirection = 'LR' | 'TB'

export interface LayoutOptions {
  direction?: LayoutDirection
  nodeWidth?: number
  nodeHeight?: number
  rankSeparation?: number
  nodeSeparation?: number
}

export interface Position {
  x: number
  y: number
}

export const NODE_WIDTH = 220
export const NODE_HEIGHT = 68

/** Returns top-left positions keyed by node id. */
export function layoutGraph(
  nodeIds: string[],
  edges: GraphEdge[],
  options: LayoutOptions = {},
): Map<string, Position> {
  const {
    direction = 'LR',
    nodeWidth = NODE_WIDTH,
    nodeHeight = NODE_HEIGHT,
    rankSeparation = direction === 'LR' ? 140 : 90,
    nodeSeparation = direction === 'LR' ? 28 : 40,
  } = options

  const graph = new dagre.graphlib.Graph()
  graph.setDefaultEdgeLabel(() => ({}))
  graph.setGraph({
    rankdir: direction,
    ranksep: rankSeparation,
    nodesep: nodeSeparation,
    marginx: 40,
    marginy: 40,
  })

  const known = new Set(nodeIds)
  for (const id of nodeIds) graph.setNode(id, { width: nodeWidth, height: nodeHeight })
  for (const edge of edges) {
    if (!known.has(edge.source) || !known.has(edge.target)) continue
    if (edge.source === edge.target) continue
    // Flip: dagre ranks along the impact direction.
    graph.setEdge(edge.target, edge.source)
  }

  dagre.layout(graph)

  const positions = new Map<string, Position>()
  for (const id of nodeIds) {
    const node = graph.node(id)
    if (!node) continue
    positions.set(id, { x: node.x - nodeWidth / 2, y: node.y - nodeHeight / 2 })
  }
  return positions
}
