import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useNodesState,
  useReactFlow,
  type Edge,
  type NodeMouseHandler,
} from '@xyflow/react'
import { useAppStore } from '../state/store'
import { getBlastRadius } from '../lib/graph'
import { NODE_HEIGHT, NODE_WIDTH, layoutGraph } from '../lib/layout'
import type { Palette } from '../lib/palette'
import { styleForType } from '../lib/palette'
import type { ViewModel } from '../lib/view'
import { ServiceNode, type ServiceFlowNode, type ServiceNodeData } from './ServiceNode'
import { statusStyle } from './statusStyles'

const nodeTypes = { service: ServiceNode }

interface Props {
  view: ViewModel
  palette: Palette
}

export function GraphCanvas({ view, palette }: Props) {
  const graph = useAppStore((state) => state.graph)
  const hiddenTypes = useAppStore((state) => state.hiddenTypes)
  const downNodes = useAppStore((state) => state.downNodes)
  const selectedId = useAppStore((state) => state.selectedId)
  const layoutDirection = useAppStore((state) => state.layoutDirection)
  const theme = useAppStore((state) => state.theme)
  const focusRequest = useAppStore((state) => state.focusRequest)
  const select = useAppStore((state) => state.select)
  const toggleDown = useAppStore((state) => state.toggleDown)

  const { setCenter, fitView } = useReactFlow()

  const visible = useMemo(() => {
    const nodes = graph.nodes.filter((node) => !hiddenTypes.has(node.type))
    const ids = new Set(nodes.map((node) => node.id))
    const edges = graph.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
    return { nodes, edges }
  }, [graph, hiddenTypes])

  const positions = useMemo(
    () => layoutGraph(visible.nodes.map((node) => node.id), visible.edges, {
      direction: layoutDirection,
    }),
    [visible, layoutDirection],
  )

  const blastRadii = useMemo(() => {
    const map = new Map<string, number>()
    for (const node of graph.nodes) map.set(node.id, getBlastRadius(graph, node.id))
    return map
  }, [graph])

  // Node data is rebuilt on every analysis change; positions come from dagre.
  const nodeData = useMemo(() => {
    const data = new Map<string, ServiceNodeData>()
    const downStyle = statusStyle('down', theme)
    for (const node of visible.nodes) {
      data.set(node.id, {
        label: node.name,
        type: node.type,
        typeStyle: styleForType(palette, node.type, theme),
        status: view.statuses.get(node.id) ?? 'normal',
        statusStyle: statusStyle(view.statuses.get(node.id), theme),
        downStyle,
        isDown: downNodes.has(node.id),
        isIsolated: view.isolated.has(node.id),
        isSelected: selectedId === node.id,
        isInferred: !node.declared,
        blastRadius: blastRadii.get(node.id) ?? 0,
        horizontal: layoutDirection === 'LR',
        onToggleDown: toggleDown,
      })
    }
    return data
  }, [visible.nodes, palette, view, downNodes, selectedId, blastRadii, layoutDirection, theme, toggleDown])

  const nodeDataRef = useRef(nodeData)
  nodeDataRef.current = nodeData

  // React Flow owns node positions from here on, so nodes stay draggable while
  // analysis state keeps flowing into their data.
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<ServiceFlowNode>([])

  useEffect(() => {
    setFlowNodes(
      visible.nodes.map((node) => ({
        id: node.id,
        type: 'service' as const,
        position: positions.get(node.id) ?? { x: 0, y: 0 },
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        data: nodeDataRef.current.get(node.id)!,
      })),
    )
  }, [visible.nodes, positions, setFlowNodes])

  useEffect(() => {
    setFlowNodes((current) =>
      current.map((node) => {
        const data = nodeData.get(node.id)
        return data && data !== node.data ? { ...node, data } : node
      }),
    )
  }, [nodeData, setFlowNodes])

  const flowEdges = useMemo<Edge[]>(
    () =>
      visible.edges.map((edge) => {
        const highlighted = view.highlightedEdges.has(edge.id)
        // Impact flows from the dependency to the dependent, so the arrow is
        // drawn target -> source relative to the data model.
        const style = statusStyle(view.statuses.get(edge.source), theme)
        const color = highlighted
          ? style.color
          : view.focused
            ? 'var(--app-edge-faded)'
            : 'var(--app-edge-muted)'
        return {
          id: edge.id,
          source: edge.target,
          target: edge.source,
          animated: highlighted,
          style: { stroke: color, strokeWidth: highlighted ? 2 : 1.2 },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        }
      }),
    [visible.edges, view, theme],
  )

  const onNodeClick = useCallback<NodeMouseHandler>((_, node) => select(node.id), [select])
  const onNodeContextMenu = useCallback<NodeMouseHandler>(
    (event, node) => {
      event.preventDefault()
      toggleDown(node.id)
    },
    [toggleDown],
  )

  // Re-fit when the dataset, filters or layout direction change.
  useEffect(() => {
    const timer = window.setTimeout(() => void fitView({ padding: 0.15, duration: 300 }), 30)
    return () => window.clearTimeout(timer)
  }, [fitView, positions])

  // Search / "locate" pans and zooms to a node.
  useEffect(() => {
    if (!focusRequest) return
    const position = positions.get(focusRequest.id)
    if (!position) return
    void setCenter(position.x + NODE_WIDTH / 2, position.y + NODE_HEIGHT / 2, {
      zoom: 1.15,
      duration: 500,
    })
  }, [focusRequest, positions, setCenter])

  if (graph.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-400">
        <div>
          <p className="text-base font-medium text-slate-200">No components loaded</p>
          <p className="mt-1">Upload or paste YAML on the left to render a dependency graph.</p>
        </div>
      </div>
    )
  }

  if (visible.nodes.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-slate-400">
        Every component type is filtered out — re-enable a type to see the graph.
      </div>
    )
  }

  return (
    <ReactFlow
      nodes={flowNodes}
      edges={flowEdges}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={onNodeClick}
      onNodeContextMenu={onNodeContextMenu}
      onPaneClick={() => select(null)}
      nodesConnectable={false}
      edgesFocusable={false}
      onlyRenderVisibleElements={visible.nodes.length > 150}
      minZoom={0.1}
      maxZoom={2.5}
      proOptions={{ hideAttribution: true }}
      fitView
    >
      <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--app-grid)" />
      <Controls className="!bottom-4 !left-4 !shadow-none" showInteractive={false} />
      <MiniMap
        pannable
        zoomable
        className="!bottom-4 !right-4"
        maskColor="var(--app-minimap-mask)"
        nodeColor={(node) => (node.data as ServiceFlowNode['data']).statusStyle.color}
        nodeStrokeWidth={2}
      />
    </ReactFlow>
  )
}
