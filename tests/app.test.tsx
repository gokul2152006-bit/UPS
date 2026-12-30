// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { installFlowMocks } from './setupDom'

installFlowMocks()

const { default: App } = await import('../src/App')
const { useAppStore } = await import('../src/state/store')
const { defaultDataset } = await import('../src/data')

/** Renders the whole app against the bundled dataset. */
function renderApp() {
  const result = render(<App />)
  return result
}

/** The right-hand analysis column. */
function rightPanel(): HTMLElement {
  const panels = document.querySelectorAll('aside')
  return panels[panels.length - 1] as HTMLElement
}

function store() {
  return useAppStore.getState()
}

beforeAll(() => {
  installFlowMocks()
})

beforeEach(() => {
  cleanup()
  act(() => {
    useAppStore.getState().loadSources(defaultDataset.sources, defaultDataset.name)
  })
})

describe('app shell', () => {
  it('renders the bundled dataset without crashing', () => {
    renderApp()
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    expect(store().graph.nodes.length).toBeGreaterThan(0)
  })

  it('shows a node card for every visible component', () => {
    renderApp()
    const rendered = document.querySelectorAll('.react-flow__node')
    expect(rendered.length).toBe(store().graph.nodes.length)
  })

  it('renders one edge element per dependency', () => {
    renderApp()
    expect(document.querySelectorAll('.react-flow__edge').length).toBe(store().graph.edges.length)
  })

  it('hides a whole type when its filter is switched off', () => {
    renderApp()
    const type = store().graph.nodes[0].type
    const remaining = store().graph.nodes.filter((node) => node.type !== type).length
    act(() => {
      store().toggleType(type)
    })
    expect(document.querySelectorAll('.react-flow__node').length).toBe(remaining)
  })
})

describe('outage simulation', () => {
  it('updates the summary bar live as nodes are switched off', () => {
    renderApp()
    const graph = store().graph
    const target = [...graph.nodes].sort(
      (a, b) => graph.edges.filter((e) => e.target === b.id).length -
        graph.edges.filter((e) => e.target === a.id).length,
    )[0]

    act(() => {
      store().toggleDown(target.id)
    })
    expect(screen.getByText('1 down')).toBeTruthy()

    const impacted = store().graph.nodes.length
    expect(impacted).toBeGreaterThan(0)

    act(() => {
      store().toggleDown(target.id)
    })
    expect(screen.queryByText('1 down')).toBeNull()
  })

  it('lists impacted components with the failure they came from', () => {
    renderApp()
    const graph = store().graph
    // Pick a component that actually has consumers.
    const withConsumers = graph.nodes.find((node) =>
      graph.edges.some((edge) => edge.target === node.id),
    )!
    act(() => {
      store().toggleDown(withConsumers.id)
    })
    const panel = screen.getByText(/Impacted components/)
    expect(panel).toBeTruthy()
    expect(screen.getAllByText(/impacted via/).length).toBeGreaterThan(0)
  })

  it('marks a node as down through its on-canvas switch', async () => {
    renderApp()
    const node = store().graph.nodes[0]
    const button = screen.getByLabelText(`Take ${node.name} down`)
    await act(async () => {
      button.click()
    })
    expect(store().downNodes.has(node.id)).toBe(true)
    expect(screen.getByLabelText(`Bring ${node.name} back up`)).toBeTruthy()
  })
})

describe('change impact', () => {
  it('shows direct and indirect sections for the selected component', () => {
    renderApp()
    const graph = store().graph
    const candidate = graph.nodes.find((node) =>
      graph.edges.some((edge) => edge.target === node.id),
    )!
    act(() => {
      store().select(candidate.id)
      store().setMode('change')
    })
    // Scoped to the analysis panel: the legend also carries impact wording.
    const panel = within(rightPanel())
    expect(panel.getByText(/Direct impact/)).toBeTruthy()
    expect(panel.getByText(/Indirect impact/)).toBeTruthy()
    expect(panel.getByText(/Suggested validation scope/)).toBeTruthy()
  })
})

describe('theme', () => {
  it('defaults to a theme and puts it on the document', () => {
    renderApp()
    expect(document.documentElement.dataset.theme).toBe(store().theme)
  })

  it('switches between light and dark from the header', async () => {
    renderApp()
    const before = store().theme
    const toggle = screen.getByLabelText(/Switch to (light|dark) mode/)
    await act(async () => {
      toggle.click()
    })
    expect(store().theme).not.toBe(before)
    expect(document.documentElement.dataset.theme).toBe(store().theme)
    // The canvas re-renders with the new palette rather than going blank.
    expect(document.querySelectorAll('.react-flow__node').length).toBe(store().graph.nodes.length)
  })
})

describe('dataset swap', () => {
  it('re-renders completely for a different dataset with unseen types', () => {
    // Built here rather than bundled: the point is that no code, and no file in
    // the repo, knows these names or types.
    const alternative = [
      {
        name: 'alternative.yaml',
        text: [
          'service: Edge Collector',
          'type: Message Queue',
          'dependencies: []',
          'consumers: [Stream Processor]',
          '---',
          'service: Stream Processor',
          'type: Lambda',
          'dependencies: [Edge Collector]',
          'consumers: []',
        ].join('\n'),
      },
    ]
    renderApp()
    act(() => {
      store().loadSources(alternative, 'Alternative dataset')
    })
    expect(document.querySelectorAll('.react-flow__node').length).toBe(store().graph.nodes.length)
    const sidebar = screen.getByText('Types & legend').closest('section')!
    expect(within(sidebar).getByText('Message Queue')).toBeTruthy()
    expect(within(sidebar).getByText('Lambda')).toBeTruthy()
    expect(store().graph.nodes.map((node) => node.id).sort()).toEqual([
      'Edge Collector',
      'Stream Processor',
    ])
  })

  it('surfaces a parse error without blanking the app', () => {
    renderApp()
    act(() => {
      store().loadSources([{ name: 'broken.yaml', text: 'service: [\n bad: :\n' }], 'Broken')
    })
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByText(/parse errors/)).toBeTruthy()
    expect(screen.getByText(/No components loaded/)).toBeTruthy()
  })
})
