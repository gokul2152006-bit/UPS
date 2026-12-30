import { useMemo } from 'react'
import { useAppStore } from '../state/store'
import { groupByType, type ViewModel } from '../lib/view'
import { styleForType, type Palette } from '../lib/palette'
import { Chain, Empty, NodeChip, Panel, Stat } from './ui'
import { statusStyles } from './statusStyles'

interface Props {
  palette: Palette
  view: ViewModel
}

/**
 * Live outage simulation. There is no "run" button: the panel renders whatever
 * the current `downNodes` set implies, so flipping a switch updates everything.
 * One down node and ten down nodes go through exactly the same code path.
 */
export function OutageSimulationPanel({ palette, view }: Props) {
  const graph = useAppStore((state) => state.graph)
  const theme = useAppStore((state) => state.theme)
  const styles = statusStyles(theme)
  const toggleDown = useAppStore((state) => state.toggleDown)
  const clearDown = useAppStore((state) => state.clearDown)

  const { outage } = view
  const impacted = useMemo(
    () => [...outage.impactedIds].sort((a, b) => (outage.depths.get(a) ?? 0) - (outage.depths.get(b) ?? 0) || a.localeCompare(b)),
    [outage],
  )
  const grouped = useMemo(() => groupByType(graph, outage.impactedIds), [graph, outage.impactedIds])

  if (outage.downIds.length === 0) {
    return (
      <div className="p-3">
        <Panel title="Outage simulation">
          <Empty>
            Nothing is down. Flip the ⏻ switch on any node (or right-click it) to take it out of
            service — take several down at once to see the combined blast radius.
          </Empty>
        </Panel>
      </div>
    )
  }

  return (
    <div className="space-y-3 p-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Down" value={outage.downIds.length} accent={styles.down.color} hint="switched off" />
        <Stat
          label="Impacted"
          value={outage.impactedIds.size}
          accent={styles['impact-direct'].color}
          hint="deduped union"
        />
        <Stat
          label="Cut off"
          value={outage.isolatedIds.size}
          accent={styles.down.color}
          hint="no healthy path"
        />
      </div>

      <Panel
        title={`Down components (${outage.downIds.length})`}
        action={
          <button
            type="button"
            onClick={clearDown}
            className="text-[11px] text-sky-400 hover:text-sky-300"
          >
            Reset all
          </button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {outage.downIds.sort().map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => toggleDown(id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-red-500/50 bg-red-500/15 px-2 py-1 text-xs text-red-200 hover:bg-red-500/25"
              title="Bring back up"
            >
              {id}
              <span className="text-[10px] text-red-300">✕</span>
            </button>
          ))}
        </div>
      </Panel>

      <Panel title={`Impacted components (${outage.impactedIds.size})`}>
        {impacted.length === 0 ? (
          <Empty>Nothing else depends on what is down — the failure is contained.</Empty>
        ) : (
          <ul className="space-y-1.5">
            {impacted.map((id) => {
              const sources = outage.sources.get(id) ?? []
              const isolated = outage.isolatedIds.has(id)
              return (
                <li key={id} className="rounded bg-slate-800/40 px-2 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <NodeChip id={id} palette={palette} />
                    <span className="rounded bg-slate-700/60 px-1.5 text-[10px] tabular-nums text-slate-300">
                      hop {outage.depths.get(id)}
                    </span>
                    {isolated && (
                      <span className="rounded bg-red-500/20 px-1.5 text-[10px] text-red-300">
                        cut off
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    impacted via <span className="text-red-300">{sources.join(', ')}</span>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      {grouped.length > 0 && (
        <Panel title="Impact by type">
          <ul className="space-y-1.5">
            {grouped.map(({ type, ids }) => {
              const style = styleForType(palette, type, theme)
              return (
                <li key={type}>
                  <div className="mb-1 flex items-center gap-1.5 text-[11px]">
                    <span className="h-2 w-2 rounded-sm" style={{ background: style.color }} />
                    <span className="text-slate-300">{type}</span>
                    <span className="tabular-nums text-slate-500">{ids.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {ids.map((id) => (
                      <NodeChip key={id} id={id} palette={palette} type={type} />
                    ))}
                  </div>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}

      <Panel title="Propagation chains">
        <ul className="space-y-2.5">
          {outage.downIds.sort().map((downId) => {
            const result = outage.perSource.get(downId)
            const chains = result?.chains ?? []
            return (
              <li key={downId}>
                <div className="mb-1 text-[11px] font-medium text-red-300">{downId}</div>
                {chains.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Nothing downstream.</p>
                ) : (
                  <ul className="space-y-1">
                    {chains.map((path) => (
                      <li key={path.join('>')}>
                        <Chain path={path} palette={palette} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </Panel>
    </div>
  )
}
