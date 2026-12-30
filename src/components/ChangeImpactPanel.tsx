import { useState } from 'react'
import { useAppStore } from '../state/store'
import type { ViewModel } from '../lib/view'
import type { Palette } from '../lib/palette'
import { Chain, Empty, NodeChip, Panel, Stat } from './ui'
import { statusStyles } from './statusStyles'

interface Props {
  palette: Palette
  view: ViewModel
}

/**
 * Change impact for the selected component: depth-1 consumers versus everything
 * deeper, plus a validation scope generated from the graph itself.
 */
export function ChangeImpactPanel({ palette, view }: Props) {
  const selectedId = useAppStore((state) => state.selectedId)
  const styles = statusStyles(useAppStore((state) => state.theme))
  const setMode = useAppStore((state) => state.setMode)
  const [copied, setCopied] = useState(false)

  const change = view.change
  if (!change) {
    return (
      <div className="p-3">
        <Panel title="Change impact">
          <Empty>
            {selectedId
              ? 'Switch this component into change mode to see what a modification would touch.'
              : 'Select a component to analyse what a change to it would affect.'}
          </Empty>
          {selectedId && (
            <button
              type="button"
              onClick={() => setMode('change')}
              className="mt-2 rounded bg-violet-600/80 px-2 py-1.5 text-xs font-medium text-white hover:bg-violet-600"
            >
              Analyze change impact
            </button>
          )}
        </Panel>
      </div>
    )
  }

  const scopeText = change.testScope.map((item) => `- ${item.text}`).join('\n')

  return (
    <div className="space-y-3 p-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat
          label="Changing"
          value={<span className="text-sm">{change.nodeId}</span>}
          accent={styles['change-source'].color}
        />
        <Stat
          label="Direct"
          value={change.direct.length}
          accent={styles['change-direct'].color}
          hint="depth 1"
        />
        <Stat
          label="Indirect"
          value={change.indirect.length}
          accent={styles['change-indirect'].color}
          hint="depth 2+"
        />
      </div>

      <Panel title={`Direct impact (${change.direct.length})`}>
        {change.direct.length === 0 ? (
          <Empty>No component calls this one directly.</Empty>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {change.direct.map((id) => (
              <NodeChip key={id} id={id} palette={palette} />
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`Indirect impact (${change.indirect.length})`}>
        {change.indirect.length === 0 ? (
          <Empty>Impact stops at the direct consumers.</Empty>
        ) : (
          <ul className="space-y-1.5">
            {change.indirect.map((id) => (
              <li key={id}>
                <Chain path={change.downstream.paths.get(id) ?? [change.nodeId, id]} palette={palette} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title={`Suggested validation scope (${change.testScope.length})`}
        action={
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(scopeText).then(() => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              })
            }}
            className="text-[11px] text-sky-400 hover:text-sky-300"
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        }
      >
        <ol className="space-y-1.5">
          {change.testScope.map((item) => (
            <li
              key={`${item.kind}-${item.nodeId}`}
              className="rounded border-l-2 bg-slate-800/40 px-2 py-1.5 text-[11px] leading-relaxed text-slate-300"
              style={{
                borderColor:
                  item.kind === 'source'
                    ? styles['change-source'].color
                    : item.kind === 'direct'
                      ? styles['change-direct'].color
                      : styles['change-indirect'].color,
              }}
            >
              {item.text}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  )
}
