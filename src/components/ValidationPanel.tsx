import { useMemo, useState } from 'react'
import { useAppStore } from '../state/store'
import type { IssueLevel, Theme } from '../lib/types'
import { Panel } from './ui'

const LEVEL_LABEL: Record<IssueLevel, string> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Info',
}

const LEVEL_COLOR: Record<Theme, Record<IssueLevel, string>> = {
  dark: { error: '#f87171', warning: '#fbbf24', info: '#38bdf8' },
  light: { error: '#b91c1c', warning: '#a16207', info: '#0369a1' },
}

/** Non-blocking report of everything the loader found questionable. */
export function ValidationPanel() {
  const issues = useAppStore((state) => state.issues)
  const color = LEVEL_COLOR[useAppStore((state) => state.theme)]
  const [open, setOpen] = useState(false)

  const counts = useMemo(() => {
    const result: Record<IssueLevel, number> = { error: 0, warning: 0, info: 0 }
    for (const issue of issues) result[issue.level] += 1
    return result
  }, [issues])

  if (issues.length === 0) {
    return (
      <Panel title="Data validation">
        <p className="text-xs text-emerald-400">
          All documents parsed and every consumer entry matches a dependency.
        </p>
      </Panel>
    )
  }

  return (
    <Panel
      title="Data validation"
      action={
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="text-[11px] text-sky-400 hover:text-sky-300"
        >
          {open ? 'Hide' : 'Show'}
        </button>
      }
    >
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {(Object.keys(LEVEL_LABEL) as IssueLevel[])
          .filter((level) => counts[level] > 0)
          .map((level) => (
            <span
              key={level}
              className="rounded px-1.5 py-0.5 tabular-nums"
              style={{ background: `${color[level]}22`, color: color[level] }}
            >
              {counts[level]} {LEVEL_LABEL[level].toLowerCase()}
              {counts[level] === 1 ? '' : 's'}
            </span>
          ))}
      </div>

      {open && (
        <ul className="thin-scroll mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
          {issues.map((issue, index) => (
            <li
              key={`${issue.message}-${index}`}
              className="rounded border-l-2 bg-slate-800/40 px-2 py-1.5 text-[11px] leading-relaxed text-slate-300"
              style={{ borderColor: color[issue.level] }}
            >
              {issue.source && <span className="mr-1 font-mono text-slate-500">{issue.source}</span>}
              {issue.message}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}
