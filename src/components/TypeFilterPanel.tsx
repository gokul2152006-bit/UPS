import { useAppStore } from '../state/store'
import { styleForType, type Palette } from '../lib/palette'
import { Panel } from './ui'
import { statusStyles } from './statusStyles'

const LEGEND_STATUSES = [
  'down',
  'impact-direct',
  'impact-indirect',
  'change-source',
  'change-direct',
  'change-indirect',
] as const

interface Props {
  palette: Palette
  countsByType: { type: string; count: number }[]
}

/**
 * Legend and filters, both built from the types present in the loaded data.
 * A brand new type needs no code change to appear here.
 */
export function TypeFilterPanel({ palette, countsByType }: Props) {
  const theme = useAppStore((state) => state.theme)
  const styles = statusStyles(theme)
  const hiddenTypes = useAppStore((state) => state.hiddenTypes)
  const toggleType = useAppStore((state) => state.toggleType)
  const showAllTypes = useAppStore((state) => state.showAllTypes)

  return (
    <Panel
      title="Types & legend"
      action={
        hiddenTypes.size > 0 ? (
          <button
            type="button"
            onClick={showAllTypes}
            className="text-[11px] text-sky-400 hover:text-sky-300"
          >
            Show all
          </button>
        ) : undefined
      }
    >
      <ul className="space-y-1">
        {countsByType.map(({ type, count }) => {
          const style = styleForType(palette, type, theme)
          const hidden = hiddenTypes.has(type)
          return (
            <li key={type}>
              <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-xs hover:bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={!hidden}
                  onChange={() => toggleType(type)}
                  className="h-3.5 w-3.5 accent-sky-500"
                />
                <span
                  className="rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wider"
                  style={{ background: style.fill, color: style.color }}
                >
                  {style.badge}
                </span>
                <span className={`flex-1 truncate ${hidden ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
                  {type}
                </span>
                <span className="tabular-nums text-slate-500">{count}</span>
              </label>
            </li>
          )
        })}
        {countsByType.length === 0 && <li className="text-xs text-slate-500">No types yet.</li>}
      </ul>

      <div className="mt-3 border-t border-slate-800 pt-2">
        <div className="mb-1.5 text-[10px] uppercase tracking-wider text-slate-500">
          Analysis colours
        </div>
        <ul className="grid grid-cols-2 gap-x-2 gap-y-1">
          {LEGEND_STATUSES.map((status) => (
            <li key={status} className="flex items-center gap-1.5 text-[10px] text-slate-400">
              <span
                className="h-2 w-2 shrink-0 rounded-sm"
                style={{ background: styles[status].color }}
              />
              <span className="truncate" title={styles[status].description}>
                {styles[status].label}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
          Arrows point the way impact travels: from a dependency to the components that rely on it.
        </p>
      </div>
    </Panel>
  )
}
