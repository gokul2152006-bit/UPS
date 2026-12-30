import { useEffect, useMemo, useRef, useState } from 'react'
import { ReactFlowProvider } from '@xyflow/react'
import { useAppStore } from './state/store'
import { computeMetrics } from './lib/graph'
import { buildPalette } from './lib/palette'
import { computeViewModel } from './lib/view'
import { GraphCanvas } from './components/GraphCanvas'
import { DataLoader } from './components/DataLoader'
import { YamlManagerPanel } from './components/YamlManagerPanel'
import { TypeFilterPanel } from './components/TypeFilterPanel'
import { ValidationPanel } from './components/ValidationPanel'
import { SearchBox } from './components/SearchBox'
import { NodeDetailPanel } from './components/NodeDetailPanel'
import { OutageSimulationPanel } from './components/OutageSimulationPanel'
import { ChangeImpactPanel } from './components/ChangeImpactPanel'
import { Dashboard } from './components/Dashboard'
import { TabButton } from './components/ui'

type Tab = 'component' | 'outage' | 'change' | 'metrics'

export default function App() {
  const graph = useAppStore((state) => state.graph)
  const datasetName = useAppStore((state) => state.datasetName)
  const issues = useAppStore((state) => state.issues)
  const downNodes = useAppStore((state) => state.downNodes)
  const selectedId = useAppStore((state) => state.selectedId)
  const mode = useAppStore((state) => state.mode)
  const layoutDirection = useAppStore((state) => state.layoutDirection)
  const theme = useAppStore((state) => state.theme)
  const refreshGraph = useAppStore((state) => state.refreshGraph)
  const isGraphLoading = useAppStore((state) => state.isGraphLoading)
  const graphError = useAppStore((state) => state.graphError)
  const setMode = useAppStore((state) => state.setMode)
  const clearDown = useAppStore((state) => state.clearDown)
  const resetAnalysis = useAppStore((state) => state.resetAnalysis)
  const setLayoutDirection = useAppStore((state) => state.setLayoutDirection)
  const toggleTheme = useAppStore((state) => state.toggleTheme)

  const [tab, setTab] = useState<Tab>('component')

  // Bootstrap: load the live graph from the API (Go backend -> Supabase)
  // instead of the bundled dataset. DataLoader/YamlManagerPanel can still
  // trigger loadSources or refreshGraph again later; this effect only
  // covers the very first paint.
  useEffect(() => {
    void refreshGraph()
  }, [refreshGraph])

  // The whole UI is driven off the neutral ramp in styles.css, so switching
  // themes is one attribute plus the accent colours that live in JS.
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const metrics = useMemo(() => computeMetrics(graph), [graph])
  const palette = useMemo(() => buildPalette(metrics.types, theme), [metrics.types, theme])
  const view = useMemo(
    () => computeViewModel({ graph, downIds: [...downNodes], mode, selectedId }),
    [graph, downNodes, mode, selectedId],
  )

  // Follow the user's intent: switching analysis mode or flipping a switch
  // brings the matching panel forward.
  useEffect(() => {
    if (mode === 'change') setTab('change')
  }, [mode])

  const previousDownCount = useRef(0)
  useEffect(() => {
    if (downNodes.size > previousDownCount.current) setTab('outage')
    previousDownCount.current = downNodes.size
  }, [downNodes])

  useEffect(() => {
    if (selectedId && mode === 'outage') setTab((current) => (current === 'metrics' ? current : 'component'))
  }, [selectedId, mode])

  const errorCount = issues.filter((issue) => issue.level === 'error').length

  return (
    <div className="flex min-h-full flex-col bg-slate-950 text-slate-200 lg:h-full">
      <header className="relative z-10 flex shrink-0 flex-wrap items-center gap-4 border-b border-slate-800 bg-slate-900 px-5 py-4 shadow-[0_12px_35px_-25px_rgba(0,0,0,0.8)] lg:px-7">
        <div className="flex min-w-0 items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500 text-sm font-black tracking-tight text-white shadow-lg shadow-sky-500/20" aria-hidden="true">UPS</div>
          <div className="min-w-0">
            <div className="mb-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400">Dependency intelligence</div>
            <h1 className="truncate text-base font-bold tracking-tight text-slate-100 sm:text-lg">
              API Dependency Visualizer
              <span className="ml-2 hidden font-normal text-slate-400 xl:inline">/ Change Impact Analyzer</span>
            </h1>
            <p className="truncate text-[11px] text-slate-400">
            {datasetName || 'No dataset'} · {graph.nodes.length} components ·{' '}
            {graph.edges.length} dependencies
            {errorCount > 0 && <span className="ml-1 text-red-400">· {errorCount} parse errors</span>}
            {isGraphLoading && <span className="ml-1 text-sky-400">· refreshing…</span>}
            {graphError && <span className="ml-1 text-red-400">· {graphError}</span>}
            </p>
          </div>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2.5">
          <SearchBox palette={palette} />

          <div className="flex overflow-hidden rounded-xl border border-slate-700 bg-slate-950/60 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMode('outage')}
              className={`rounded-lg px-3 py-1.5 transition-colors ${mode === 'outage' ? 'bg-red-500/15 text-red-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Outage
            </button>
            <button
              type="button"
              onClick={() => setMode('change')}
              className={`rounded-lg px-3 py-1.5 transition-colors ${mode === 'change' ? 'bg-violet-500/15 text-violet-300 shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Change
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLayoutDirection(layoutDirection === 'LR' ? 'TB' : 'LR')}
            className="rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-slate-100"
            title="Toggle dagre layout direction"
          >
            {layoutDirection === 'LR' ? 'Left → right' : 'Top → bottom'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-slate-100"
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? '☾ Dark' : '☀ Light'}
          </button>

          <button
            type="button"
            onClick={resetAnalysis}
            className="rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/50 hover:text-slate-100"
          >
            Reset
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="thin-scroll w-full shrink-0 space-y-4 overflow-y-auto border-b border-slate-800 bg-slate-950/80 p-4 lg:w-64 lg:border-b-0 lg:border-r lg:p-4 xl:w-[300px] 2xl:w-[340px]">
          <div className="px-1 pb-0.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400">Workspace</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-100">Data sources</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">Manage YAML documents and control what appears in the graph.</p>
          </div>
          <YamlManagerPanel />
          <DataLoader />
          <TypeFilterPanel palette={palette} countsByType={metrics.countsByType} />
          <ValidationPanel />
        </aside>

        <main className="relative min-h-[540px] min-w-0 flex-1 bg-[var(--app-canvas)] lg:min-h-0">
          <div className="pointer-events-none absolute left-5 top-5 z-10 rounded-xl border border-slate-700/70 bg-slate-900/90 px-3.5 py-2 shadow-xl backdrop-blur">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-400">Service map</p>
            <p className="mt-0.5 text-xs text-slate-300">Explore dependencies and impact paths</p>
          </div>
          <ReactFlowProvider>
            <GraphCanvas view={view} palette={palette} />
          </ReactFlowProvider>

          {downNodes.size > 0 && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center p-3">
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-slate-700 bg-slate-900/95 px-4 py-1.5 text-xs shadow-xl">
                <span className="font-medium text-red-400">{downNodes.size} down</span>
                <span className="text-slate-600">|</span>
                <span className="text-orange-300">{view.outage.impactedIds.size} impacted</span>
                <span className="text-slate-600">|</span>
                <span className="text-red-300">{view.outage.isolatedIds.size} cut off</span>
                <button
                  type="button"
                  onClick={clearDown}
                  className="ml-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </main>

        <aside className="thin-scroll flex w-full shrink-0 flex-col overflow-hidden border-t border-slate-800 bg-slate-950/80 lg:w-80 lg:border-l lg:border-t-0 xl:w-96 2xl:w-[410px]">
          <div className="border-b border-slate-800 px-5 pb-3 pt-5">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-sky-400">Insights</p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight text-slate-100">Impact analysis</h2>
          </div>
          <nav className="flex shrink-0 overflow-x-auto border-b border-slate-800 bg-slate-900/60 px-2">
            <TabButton active={tab === 'component'} onClick={() => setTab('component')}>
              Component
            </TabButton>
            <TabButton
              active={tab === 'outage'}
              onClick={() => setTab('outage')}
              badge={downNodes.size}
            >
              Outage
            </TabButton>
            <TabButton active={tab === 'change'} onClick={() => setTab('change')}>
              Change
            </TabButton>
            <TabButton active={tab === 'metrics'} onClick={() => setTab('metrics')}>
              Metrics
            </TabButton>
          </nav>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
            {tab === 'component' && <NodeDetailPanel palette={palette} view={view} />}
            {tab === 'outage' && <OutageSimulationPanel palette={palette} view={view} />}
            {tab === 'change' && <ChangeImpactPanel palette={palette} view={view} />}
            {tab === 'metrics' && <Dashboard metrics={metrics} palette={palette} />}
          </div>
        </aside>
      </div>
    </div>
  )
}
