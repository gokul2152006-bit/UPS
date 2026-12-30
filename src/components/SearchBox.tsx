import { useMemo, useRef, useState } from 'react'
import { useAppStore } from '../state/store'
import { fuzzySearch } from '../lib/fuzzy'
import { styleForType, type Palette } from '../lib/palette'

/** Fuzzy search that pans, zooms to and selects the matched component. */
export function SearchBox({ palette }: { palette: Palette }) {
  const graph = useAppStore((state) => state.graph)
  const focus = useAppStore((state) => state.focus)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const blurTimer = useRef<number | undefined>(undefined)

  const matches = useMemo(
    () => (query.trim() === '' ? [] : fuzzySearch(graph.nodes, query, (node) => node.name, 8)),
    [graph.nodes, query],
  )

  const choose = (index: number) => {
    const node = matches[index]
    if (!node) return
    focus(node.id)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="relative w-full sm:w-64 xl:w-72">
      <input
        value={query}
        placeholder="Search components..."
        spellCheck={false}
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          blurTimer.current = window.setTimeout(() => setOpen(false), 120)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setHighlight((value) => Math.min(value + 1, matches.length - 1))
          } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setHighlight((value) => Math.max(value - 1, 0))
          } else if (event.key === 'Enter') {
            choose(highlight)
          } else if (event.key === 'Escape') {
            setOpen(false)
          }
        }}
        className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3.5 py-2 text-xs text-slate-200 outline-none transition-colors placeholder:text-slate-500 focus:border-sky-500"
      />
      {open && matches.length > 0 && (
        <ul className="thin-scroll absolute z-20 mt-2 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-2xl">
          {matches.map((node, index) => {
            const style = styleForType(palette, node.type)
            return (
              <li key={node.id}>
                <button
                  type="button"
                  onMouseEnter={() => setHighlight(index)}
                  onMouseDown={() => {
                    window.clearTimeout(blurTimer.current)
                  }}
                  onClick={() => choose(index)}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                    index === highlight ? 'bg-slate-800 text-slate-100' : 'text-slate-300'
                  }`}
                >
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: style.color }} />
                  <span className="flex-1 truncate">{node.name}</span>
                  <span className="shrink-0 text-[10px] text-slate-500">{node.type}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
