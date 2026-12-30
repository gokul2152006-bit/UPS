import { useAppStore } from '../state/store'
import { getConnectivityScore, getConsumers, getCriticalityScore, getDependencies, inDegree, outDegree } from '../lib/graph'
import { styleForType, type Palette } from '../lib/palette'
import type { ViewModel } from '../lib/view'
import { Empty, NodeChip, Panel, Stat } from './ui'
import { statusStyle } from './statusStyles'

interface Props {
  palette: Palette
  view: ViewModel
}

export function NodeDetailPanel({ palette, view }: Props) {
  const graph = useAppStore((state) => state.graph)
  const theme = useAppStore((state) => state.theme)
  const selectedId = useAppStore((state) => state.selectedId)
  const downNodes = useAppStore((state) => state.downNodes)
  const toggleDown = useAppStore((state) => state.toggleDown)
  const setMode = useAppStore((state) => state.setMode)

  const node = graph.nodes.find((candidate) => candidate.id === selectedId)
  if (!node) {
    return (
      <div className="p-3">
        <Panel title="Component">
          <Empty>
            Select a component on the canvas — or search for one — to see its dependencies,
            consumers and analysis actions.
          </Empty>
        </Panel>
      </div>
    )
  }

  const style = styleForType(palette, node.type, theme)
  const status = statusStyle(view.statuses.get(node.id), theme)
  const dependencies = getDependencies(graph, node.id)
  const consumers = getConsumers(graph, node.id)
  const isDown = downNodes.has(node.id)
  const via = view.via.get(node.id) ?? []

  return (
    <div className="space-y-3 p-3">
      <Panel>
        <div className="flex items-start gap-2">
          <span className="mt-0.5 h-8 w-1.5 shrink-0 rounded" style={{ background: style.color }} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-slate-100" title={node.name}>
              {node.name}
            </h2>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span className="rounded px-1.5 py-0.5" style={{ background: style.fill, color: style.color }}>
                {node.type}
              </span>
              <span className="rounded px-1.5 py-0.5" style={{ background: `${status.color}22`, color: status.color }}>
                {status.label}
              </span>
              {!node.declared && (
                <span className="rounded bg-slate-700/70 px-1.5 py-0.5 text-slate-300">
                  inferred from references
                </span>
              )}
            </div>
            {node.sources.length > 0 && (
              <p className="mt-1 truncate font-mono text-[10px] text-slate-500" title={node.sources.join(', ')}>
                {node.sources.join(', ')}
              </p>
            )}
          </div>
        </div>

        {via.length > 0 && (
          <p className="mt-2 rounded bg-slate-800/60 px-2 py-1.5 text-[11px] text-slate-300">
            Impacted via{' '}
            {via.map((source, index) => (
              <span key={source}>
                {index > 0 && ', '}
                <span className="text-red-300">{source}</span>
              </span>
            ))}
            {view.isolated.has(node.id) && (
              <span className="ml-1 text-red-400">— no healthy dependency path remains.</span>
            )}
          </p>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('outage')
              toggleDown(node.id)
            }}
            className={`rounded px-2 py-1.5 text-xs font-medium transition-colors ${
              isDown
                ? 'bg-emerald-600/80 text-white hover:bg-emerald-600'
                : 'bg-red-600/80 text-white hover:bg-red-600'
            }`}
          >
            {isDown ? 'Bring back up' : 'Simulate outage'}
          </button>
          <button
            type="button"
            onClick={() => setMode('change')}
            className="rounded bg-violet-600/80 px-2 py-1.5 text-xs font-medium text-white transition-colors hover:bg-violet-600"
          >
            Analyze change impact
          </button>
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-2">
        <Stat
          label="Blast radius"
          value={getCriticalityScore(graph, node.id)}
          hint="components downstream"
        />
        <Stat
          label="Connectivity"
          value={getConnectivityScore(graph, node.id)}
          hint={`${inDegree(graph, node.id)} in · ${outDegree(graph, node.id)} out`}
        />
      </div>

      <Panel title={`Depends on (${dependencies.length})`}>
        {dependencies.length === 0 ? (
          <Empty>Nothing — this component has no upstream dependencies.</Empty>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {dependencies.sort().map((id) => (
              <NodeChip key={id} id={id} palette={palette} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`Consumed by (${consumers.length})`}>
        {consumers.length === 0 ? (
          <Empty>Nothing depends on this component directly.</Empty>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {consumers.sort().map((id) => (
              <NodeChip key={id} id={id} palette={palette} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}
