import { memo } from 'react'
import { Handle, Position, type NodeProps, type Node } from '@xyflow/react'
import type { NodeStatus } from '../lib/view'
import type { TypeStyle } from '../lib/palette'
import type { StatusStyle } from './statusStyles'

export interface ServiceNodeData extends Record<string, unknown> {
  label: string
  type: string
  typeStyle: TypeStyle
  status: NodeStatus
  statusStyle: StatusStyle
  isDown: boolean
  isIsolated: boolean
  /** Pre-resolved "down" colours, so the node needs no theme lookup of its own. */
  downStyle: StatusStyle
  isSelected: boolean
  isInferred: boolean
  blastRadius: number
  horizontal: boolean
  onToggleDown: (id: string) => void
}

export type ServiceFlowNode = Node<ServiceNodeData, 'service'>

function ServiceNodeComponent({ id, data }: NodeProps<ServiceFlowNode>) {
  const status = data.statusStyle
  const dimmed = data.status === 'dimmed'
  const targetPosition = data.horizontal ? Position.Left : Position.Top
  const sourcePosition = data.horizontal ? Position.Right : Position.Bottom

  return (
    <div
      className="group relative flex h-[68px] w-[220px] items-stretch overflow-hidden rounded-xl border shadow-lg transition-[opacity,transform,box-shadow] duration-200 hover:-translate-y-0.5"
      style={{
        borderColor: data.isSelected ? '#38bdf8' : status.color,
        background: status.fill,
        opacity: dimmed ? 0.35 : 1,
        boxShadow: data.isSelected
          ? '0 0 0 2px rgba(56, 189, 248, 0.42), 0 14px 28px -15px rgba(0, 0, 0, 0.75)'
          : data.status === 'normal' || dimmed
            ? '0 12px 26px -20px rgba(0, 0, 0, 0.75)'
            : `0 0 0 1px ${status.color}55, 0 6px 16px -8px ${status.color}`,
      }}
      title={`${data.label} — ${data.type}`}
    >
      <Handle type="target" position={targetPosition} />
      <Handle type="source" position={sourcePosition} />

      {/* Type stripe: identity stays readable whatever the analysis state is. */}
      <div className="w-1.5 shrink-0" style={{ background: data.typeStyle.color }} />

      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <span
            className="shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider"
            style={{ background: data.typeStyle.fill, color: data.typeStyle.color }}
          >
            {data.typeStyle.badge}
          </span>
          <span className="truncate text-[13px] font-bold tracking-tight text-slate-100">{data.label}</span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
          <span className="truncate">{data.type}</span>
          {data.isInferred && (
            <span className="rounded bg-slate-700/70 px-1 text-[9px] text-slate-300">inferred</span>
          )}
          <span className="ml-auto shrink-0 tabular-nums" title="Blast radius">
            ⌁ {data.blastRadius}
          </span>
        </div>
      </div>

      <div className="flex flex-col items-center justify-center gap-1 pr-2">
        {data.isIsolated && (
          <span
            className="rounded px-1 text-[8px] font-bold uppercase tracking-wide"
            style={{ background: data.downStyle.fill, color: data.downStyle.color }}
            title="Every dependency path into this component is down"
          >
            cut off
          </span>
        )}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            data.onToggleDown(id)
          }}
          className="nodrag flex h-7 w-7 items-center justify-center rounded-lg border text-[11px] transition-colors hover:scale-105"
          style={{
            borderColor: data.isDown ? data.downStyle.color : 'var(--color-slate-600)',
            background: data.isDown ? data.downStyle.fill : 'var(--color-slate-800)',
            color: data.isDown ? data.downStyle.color : 'var(--color-slate-400)',
          }}
          title={data.isDown ? 'Bring back up' : 'Take down'}
          aria-label={data.isDown ? `Bring ${data.label} back up` : `Take ${data.label} down`}
        >
          ⏻
        </button>
      </div>
    </div>
  )
}

export const ServiceNode = memo(ServiceNodeComponent)
