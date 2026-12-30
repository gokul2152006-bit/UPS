import { describe, expect, it } from 'vitest'
import { buildGraph, loadGraphFromSources, parseYamlSource } from '../src/lib/yamlLoader'

const source = (text: string, name = 'test.yaml') => ({ name, text })

describe('parseYamlSource', () => {
  it('parses a single document', () => {
    const { documents, issues } = parseYamlSource(
      source('service: Alpha\ntype: API\ndependencies: [Beta]\nconsumers: []\n'),
    )
    expect(issues).toEqual([])
    expect(documents).toHaveLength(1)
    expect(documents[0]).toMatchObject({
      service: 'Alpha',
      type: 'API',
      dependencies: ['Beta'],
      consumers: [],
    })
  })

  it('parses a multi-document file', () => {
    const { documents } = parseYamlSource(
      source('service: Alpha\ntype: API\n---\nservice: Beta\ntype: Database\n'),
    )
    expect(documents.map((doc) => doc.service)).toEqual(['Alpha', 'Beta'])
  })

  it('parses a file holding an array of components', () => {
    const { documents } = parseYamlSource(
      source('- service: Alpha\n  type: API\n- service: Beta\n  type: Database\n'),
    )
    expect(documents.map((doc) => doc.service)).toEqual(['Alpha', 'Beta'])
  })

  it('defaults missing type and lists', () => {
    const { documents } = parseYamlSource(source('service: Alpha\n'))
    expect(documents[0]).toMatchObject({ type: 'Unknown', dependencies: [], consumers: [] })
  })

  it('accepts a bare string where a list is expected', () => {
    const { documents } = parseYamlSource(source('service: Alpha\ndependencies: Beta\n'))
    expect(documents[0].dependencies).toEqual(['Beta'])
  })

  it('reports a syntax error without throwing', () => {
    const { documents, issues } = parseYamlSource(source('service: [Alpha\n  bad: :\n', 'broken.yaml'))
    expect(documents).toEqual([])
    expect(issues[0].level).toBe('error')
    expect(issues[0].source).toBe('broken.yaml')
  })

  it('skips a document with no service name but keeps the rest', () => {
    const { documents, issues } = parseYamlSource(source('type: API\n---\nservice: Beta\n'))
    expect(documents.map((doc) => doc.service)).toEqual(['Beta'])
    expect(issues.some((issue) => issue.level === 'error')).toBe(true)
  })

  it('trims names and dedupes repeated references', () => {
    const { documents } = parseYamlSource(
      source('service: "  Alpha  "\ndependencies: [Beta, Beta]\n'),
    )
    expect(documents[0].service).toBe('Alpha')
    expect(documents[0].dependencies).toEqual(['Beta'])
  })

  it('warns on an empty file rather than failing', () => {
    const { documents, issues } = parseYamlSource(source('# just a comment\n'))
    expect(documents).toEqual([])
    expect(issues[0].level).toBe('warning')
  })

  it('skips a scalar document', () => {
    const { issues } = parseYamlSource(source('just a string\n'))
    expect(issues[0].level).toBe('error')
  })
})

describe('buildGraph', () => {
  const docs = (...entries: { service: string; type?: string; dependencies?: string[]; consumers?: string[] }[]) =>
    entries.map((entry) => ({
      service: entry.service,
      type: entry.type ?? 'Unknown',
      dependencies: entry.dependencies ?? [],
      consumers: entry.consumers ?? [],
      source: 'test.yaml',
    }))

  it('builds edges from dependencies only', () => {
    const { graph } = buildGraph(
      docs(
        { service: 'Alpha', dependencies: ['Beta'], consumers: ['Gamma'] },
        { service: 'Beta', consumers: ['Alpha'] },
        { service: 'Gamma', dependencies: ['Alpha'] },
      ),
    )
    expect(graph.edges.map((edge) => edge.id).sort()).toEqual(['Alpha->Beta', 'Gamma->Alpha'])
  })

  it('warns when a consumer entry has no matching dependency, without inventing an edge', () => {
    const { graph, issues } = buildGraph(
      docs({ service: 'Alpha', consumers: ['Ghost'] }, { service: 'Ghost' }),
    )
    expect(graph.edges).toEqual([])
    expect(issues.some((issue) => issue.level === 'warning' && issue.message.includes('Ghost'))).toBe(true)
  })

  it('warns when a dependency is not mirrored in the target consumers, but keeps the edge', () => {
    const { graph, issues } = buildGraph(
      docs({ service: 'Alpha', dependencies: ['Beta'] }, { service: 'Beta' }),
    )
    expect(graph.edges).toHaveLength(1)
    expect(issues.some((issue) => issue.message.includes('does not list'))).toBe(true)
  })

  it('infers a node for a referenced but undeclared component', () => {
    const { graph, issues } = buildGraph(docs({ service: 'Alpha', dependencies: ['Outside'] }))
    const inferred = graph.nodes.find((node) => node.id === 'Outside')!
    expect(inferred.declared).toBe(false)
    expect(inferred.type).toBe('Unknown')
    expect(issues.some((issue) => issue.level === 'info')).toBe(true)
  })

  it('dedupes a component declared in more than one file and merges its lists', () => {
    const { graph } = buildGraph([
      { service: 'Alpha', type: 'API', dependencies: ['Beta'], consumers: [], source: 'a.yaml' },
      { service: 'Alpha', type: 'API', dependencies: ['Gamma'], consumers: [], source: 'b.yaml' },
    ])
    expect(graph.nodes.filter((node) => node.id === 'Alpha')).toHaveLength(1)
    expect(graph.nodes.find((node) => node.id === 'Alpha')!.sources).toEqual(['a.yaml', 'b.yaml'])
    expect(graph.edges.map((edge) => edge.id).sort()).toEqual(['Alpha->Beta', 'Alpha->Gamma'])
  })

  it('warns about conflicting types for the same component', () => {
    const { issues } = buildGraph([
      { service: 'Alpha', type: 'API', dependencies: [], consumers: [], source: 'a.yaml' },
      { service: 'Alpha', type: 'Database', dependencies: [], consumers: [], source: 'b.yaml' },
    ])
    expect(issues.some((issue) => issue.message.includes('different types'))).toBe(true)
  })

  it('drops a self-dependency and says so', () => {
    const { graph, issues } = buildGraph(docs({ service: 'Alpha', dependencies: ['Alpha'] }))
    expect(graph.edges).toEqual([])
    expect(issues.some((issue) => issue.message.includes('itself'))).toBe(true)
  })

  it('keeps whatever type strings the data uses', () => {
    const { graph } = buildGraph(docs({ service: 'Bus', type: 'Message Queue' }))
    expect(graph.nodes[0].type).toBe('Message Queue')
  })
})

describe('loadGraphFromSources', () => {
  it('merges several files into one graph', () => {
    const result = loadGraphFromSources([
      source('service: Alpha\ntype: API\ndependencies: [Beta]\nconsumers: []\n', 'alpha.yaml'),
      source('service: Beta\ntype: Database\ndependencies: []\nconsumers: [Alpha]\n', 'beta.yaml'),
    ])
    expect(result.documentCount).toBe(2)
    expect(result.graph.nodes.map((node) => node.id)).toEqual(['Alpha', 'Beta'])
    expect(result.graph.edges).toHaveLength(1)
    expect(result.issues.filter((issue) => issue.level !== 'info')).toEqual([])
  })

  it('keeps good files when one of them is broken', () => {
    const result = loadGraphFromSources([
      source('service: Alpha\ntype: API\n', 'alpha.yaml'),
      source('service: [\n bad: :\n', 'broken.yaml'),
    ])
    expect(result.graph.nodes.map((node) => node.id)).toEqual(['Alpha'])
    expect(result.issues.some((issue) => issue.level === 'error')).toBe(true)
  })

  it('produces an empty graph, not a crash, for no input', () => {
    const result = loadGraphFromSources([])
    expect(result.graph).toEqual({ nodes: [], edges: [] })
  })
})
