import type { ReactNode } from 'react'
import { useAppStore } from '../state/store'
import { styleForType, type Palette } from '../lib/palette'

export function Panel({
  title,
  action,
  children,
  className = '',
}: {
  title?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={`overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-[0_12px_30px_-25px_rgba(0,0,0,0.75)] ${className}`}>
      {title && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <h2 className="text-xs font-bold tracking-tight text-slate-200">
            {title}
          </h2>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Stat({
  label,
  value,
  hint,
  accent,
}: {
  label: string
  value: ReactNode
  hint?: string
  accent?: string
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 px-3.5 py-3 shadow-[0_12px_30px_-25px_rgba(0,0,0,0.75)]">
      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">{label}</div>
      <div
        className="mt-1 truncate text-xl font-bold tracking-tight tabular-nums text-slate-100"
        style={accent ? { color: accent } : undefined}
        title={typeof value === 'string' ? value : undefined}
      >
        {value}
      </div>
      {hint && <div className="mt-0.5 truncate text-[10px] text-slate-400">{hint}</div>}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-2 text-xs leading-relaxed text-slate-400">{children}</p>
}

/** A clickable component name: selects the node and pans the canvas to it. */
export function NodeChip({
  id,
  palette,
  type,
  suffix,
}: {
  id: string
  palette: Palette
  type?: string
  suffix?: ReactNode
}) {
  const focus = useAppStore((state) => state.focus)
  const graph = useAppStore((state) => state.graph)
  const downNodes = useAppStore((state) => state.downNodes)
  const theme = useAppStore((state) => state.theme)
  const resolvedType = type ?? graph.nodes.find((node) => node.id === id)?.type ?? 'Unknown'
  const style = styleForType(palette, resolvedType, theme)
  const isDown = downNodes.has(id)

  return (
    <button
      type="button"
      onClick={() => focus(id)}
      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-800/70 px-2.5 py-1.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/50 hover:bg-slate-700/60"
      title={`${id} — ${resolvedType}`}
    >
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: style.color }} />
      <span className="truncate">{id}</span>
      {isDown && <span className="shrink-0 text-[10px] text-red-400">down</span>}
      {suffix}
    </button>
  )
}

export function Chain({ path, palette }: { path: string[]; palette: Palette }) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs">
      {path.map((id, index) => (
        <span key={`${id}-${index}`} className="flex items-center gap-1">
          {index > 0 && <span className="text-slate-600">→</span>}
          <NodeChip id={id} palette={palette} />
        </span>
      ))}
    </div>
  )
}

export function TabButton({
  active,
  onClick,
  children,
  badge,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  badge?: number
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-xs font-semibold transition-colors ${
        active
          ? 'border-sky-400 text-slate-100'
          : 'border-transparent text-slate-400 hover:text-slate-200'
      }`}
    >
      {children}
      {badge !== undefined && badge > 0 && (
        <span className="rounded-full bg-slate-700 px-1.5 text-[10px] tabular-nums text-slate-200">
          {badge}
        </span>
      )}
    </button>
  )
}
