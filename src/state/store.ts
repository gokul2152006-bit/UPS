import { create } from 'zustand'
import type { Graph, LoadIssue, Theme } from '../lib/types'
import type { YamlSource } from '../lib/yamlLoader'
import { loadGraphFromSources } from '../lib/yamlLoader'
import type { AnalysisMode } from '../lib/view'
import type { LayoutDirection } from '../lib/layout'
import { ApiError, fetchGraph } from '../lib/apiClient'

const THEME_KEY = 'adv:theme'

/** Stored choice first, then the OS preference, then dark. */
function initialTheme(): Theme {
  if (typeof window === 'undefined') return 'dark'
  const stored = window.localStorage?.getItem(THEME_KEY)
  if (stored === 'light' || stored === 'dark') return stored
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export interface FocusRequest {
  id: string
  /** Changes on every request so repeated focus on the same node still fires. */
  nonce: number
}

interface AppState {
  graph: Graph
  issues: LoadIssue[]
  datasetName: string
  documentCount: number
  fileCount: number

  selectedId: string | null
  /** Nodes the user has switched off. Impact recomputes whenever this changes. */
  downNodes: Set<string>
  hiddenTypes: Set<string>
  mode: AnalysisMode
  layoutDirection: LayoutDirection
  focusRequest: FocusRequest | null
  theme: Theme

  /** True while /api/graph is being (re)fetched. */
  isGraphLoading: boolean
  /** Set when the last /api/graph fetch failed; cleared on success. */
  graphError: string | null

  loadSources: (sources: YamlSource[], datasetName: string) => void
  /**
   * Fetches the current graph from the Go backend (which reads every
   * YAML document out of Supabase and rebuilds the graph) and replaces
   * the store's graph with it. This is the API-backed equivalent of
   * `loadSources` and is what the app now calls on mount, and again
   * after any Add/Edit/Delete in the YAML manager -- so the graph,
   * canvas, metrics, and every analysis panel refresh automatically
   * with no other frontend change required.
   */
  refreshGraph: () => Promise<void>
  select: (id: string | null) => void
  focus: (id: string) => void
  toggleDown: (id: string) => void
  setDown: (ids: string[]) => void
  clearDown: () => void
  setMode: (mode: AnalysisMode) => void
  toggleType: (type: string) => void
  showAllTypes: () => void
  setLayoutDirection: (direction: LayoutDirection) => void
  setTheme: (theme: Theme) => void
  toggleTheme: () => void
  resetAnalysis: () => void
}

const emptyGraph: Graph = { nodes: [], edges: [] }

export const useAppStore = create<AppState>((set) => ({
  graph: emptyGraph,
  issues: [],
  datasetName: '',
  documentCount: 0,
  fileCount: 0,

  selectedId: null,
  downNodes: new Set(),
  hiddenTypes: new Set(),
  mode: 'outage',
  layoutDirection: 'LR',
  focusRequest: null,
  theme: initialTheme(),

  isGraphLoading: false,
  graphError: null,

  refreshGraph: async () => {
    set({ isGraphLoading: true, graphError: null })
    try {
      const result = await fetchGraph()
      // A refreshed graph invalidates selections made against the old one,
      // exactly like loadSources does for locally-loaded datasets.
      set({
        graph: result.graph,
        issues: result.issues,
        datasetName: result.datasetName,
        documentCount: result.documentCount,
        fileCount: result.fileCount,
        selectedId: null,
        downNodes: new Set(),
        hiddenTypes: new Set(),
        focusRequest: null,
        isGraphLoading: false,
      })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Failed to load graph from API'
      set({ isGraphLoading: false, graphError: message })
    }
  },

  loadSources: (sources, datasetName) => {
    const result = loadGraphFromSources(sources)
    // A new dataset invalidates every selection made against the old one.
    set({
      graph: result.graph,
      issues: result.issues,
      datasetName,
      documentCount: result.documentCount,
      fileCount: sources.length,
      selectedId: null,
      downNodes: new Set(),
      hiddenTypes: new Set(),
      mode: 'outage',
      focusRequest: null,
    })
  },

  select: (id) => set({ selectedId: id }),

  focus: (id) =>
    set((state) => ({
      selectedId: id,
      focusRequest: { id, nonce: (state.focusRequest?.nonce ?? 0) + 1 },
    })),

  toggleDown: (id) =>
    set((state) => {
      const next = new Set(state.downNodes)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { downNodes: next }
    }),

  setDown: (ids) => set({ downNodes: new Set(ids) }),

  clearDown: () => set({ downNodes: new Set() }),

  setMode: (mode) => set({ mode }),

  toggleType: (type) =>
    set((state) => {
      const next = new Set(state.hiddenTypes)
      if (next.has(type)) next.delete(type)
      else next.add(type)
      return { hiddenTypes: next }
    }),

  showAllTypes: () => set({ hiddenTypes: new Set() }),

  setLayoutDirection: (direction) => set({ layoutDirection: direction }),

  setTheme: (theme) => {
    if (typeof window !== 'undefined') window.localStorage?.setItem(THEME_KEY, theme)
    set({ theme })
  },

  toggleTheme: () =>
    set((state) => {
      const theme: Theme = state.theme === 'dark' ? 'light' : 'dark'
      if (typeof window !== 'undefined') window.localStorage?.setItem(THEME_KEY, theme)
      return { theme }
    }),

  resetAnalysis: () => set({ downNodes: new Set(), mode: 'outage', selectedId: null }),
}))
