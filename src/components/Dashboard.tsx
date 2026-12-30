import { useAppStore } from '../state/store'
import type { GraphMetrics } from '../lib/graph'
import { styleForType, type Palette } from '../lib/palette'
import { Empty, NodeChip, Panel, Stat } from './ui'

interface Props {
  metrics: GraphMetrics
  palette: Palette
}

const TOP_N = 8

/** Every number here is derived from the loaded graph — nothing is hardcoded. */
export function Dashboard({ metrics, palette }: Props) {
  const graph = useAppStore((state) => state.graph)
  const theme = useAppStore((state) => state.theme)
  const maxBlast = metrics.ranking[0]?.blastRadius ?? 0

  if (graph.nodes.length === 0) {
    return (
      <div className="p-3">
        <Panel title="Dashboard">
          <Empty>Load a dataset to see ecosystem metrics.</Empty>
        </Panel>
      </div>
    )
  }

  return (
    <div className="space-y-3 p-3">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Total components" value={metrics.totalComponents} />
        <Stat label="Dependencies" value={metrics.edgeCount} hint="directed edges" />
      </div>

      <Panel title="Components by type">
        <ul className="space-y-1.5">
          {metrics.countsByType.map(({ type, count }) => {
            const style = styleForType(palette, type, theme)
            const share = metrics.totalComponents === 0 ? 0 : count / metrics.totalComponents
            return (
              <li key={type} className="flex items-center gap-2 text-xs">
                <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: style.color }} />
                <span className="w-32 shrink-0 truncate text-slate-300" title={type}>
                  {type}
                </span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${Math.max(share * 100, 3)}%`, background: style.color }}
                  />
                </span>
                <span className="w-6 shrink-0 text-right tabular-nums text-slate-400">{count}</span>
              </li>
            )
          })}
        </ul>
      </Panel>

      <Panel title="Headline components">
        <div className="space-y-2">
          <Highlight
            label="Most connected"
            hint="highest in-degree + out-degree"
            id={metrics.mostConnected?.id}
            score={metrics.mostConnected?.connectivity}
            detail={
              metrics.mostConnected
                ? `${metrics.mostConnected.inDegree} in · ${metrics.mostConnected.outDegree} out`
                : undefined
            }
            palette={palette}
          />
          <Highlight
            label="Critical component candidate"
            hint="highest criticality score"
            id={metrics.mostCritical?.id}
            score={metrics.mostCritical?.criticality}
            palette={palette}
          />
          <Highlight
            label="Largest blast radius"
            hint="most components downstream"
            id={metrics.largestBlastRadius?.id}
            score={metrics.largestBlastRadius?.blastRadius}
            palette={palette}
          />
        </div>
      </Panel>

      <Panel title={`Top ${Math.min(TOP_N, metrics.ranking.length)} by blast radius`}>
        <ul className="space-y-1.5">
          {metrics.ranking.slice(0, TOP_N).map((node) => (
            <li key={node.id} className="flex items-center gap-2 text-xs">
              <span className="w-36 shrink-0 truncate">
                <NodeChip id={node.id} palette={palette} type={node.type} />
              </span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                <span
                  className="block h-full rounded-full bg-sky-500"
                  style={{
                    width: `${maxBlast === 0 ? 0 : Math.max((node.blastRadius / maxBlast) * 100, 2)}%`,
                  }}
                />
              </span>
              <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">
                {node.blastRadius}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      {metrics.isolatedComponents.length > 0 && (
        <Panel title={`Unconnected components (${metrics.isolatedComponents.length})`}>
          <div className="flex flex-wrap gap-1.5">
            {metrics.isolatedComponents.map((id) => (
              <NodeChip key={id} id={id} palette={palette} />
            ))}
          </div>
          <p className="mt-2 text-[10px] text-slate-500">
            These declare no dependencies and nothing declares them — usually a gap in the data.
          </p>
        </Panel>
      )}
    </div>
  )
}

function Highlight({
  label,
  hint,
  id,
  score,
  detail,
  palette,
}: {
  label: string
  hint: string
  id?: string
  score?: number
  detail?: string
  palette: Palette
}) {
  return (
    <div className="rounded border border-slate-800 bg-slate-800/30 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-slate-500">{label}</span>
        <span className="text-sm font-semibold tabular-nums text-slate-200">{score ?? 0}</span>
      </div>
      <div className="mt-1">
        {id ? <NodeChip id={id} palette={palette} /> : <span className="text-xs text-slate-500">—</span>}
      </div>
      <div className="mt-1 text-[10px] text-slate-500">{detail ? `${hint} · ${detail}` : hint}</div>
    </div>
  )
}
