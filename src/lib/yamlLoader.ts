/**
 * YAML -> Graph. Pure and framework-agnostic; no React, no fetch.
 *
 * Supports one document per file and multi-document / array files, merges
 * everything into a single deduped graph, infers nodes for names that are only
 * ever referenced, and reports problems as non-blocking issues instead of
 * throwing.
 */

import { loadAll } from 'js-yaml'
import type { Graph, GraphEdge, GraphNode, LoadIssue } from './types'
import { UNKNOWN_TYPE } from './types'
import { edgeId } from './graph'

export interface RawDocument {
  service: string
  type: string
  dependencies: string[]
  consumers: string[]
  source: string
}

export interface YamlSource {
  /** File name or label shown in error messages. */
  name: string
  text: string
}

export interface LoadResult {
  graph: Graph
  issues: LoadIssue[]
  /** Number of component documents successfully parsed. */
  documentCount: number
  sourceNames: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Accepts a list, a single string, or nothing; anything else is reported. */
function toNameList(
  value: unknown,
  field: string,
  service: string,
  source: string,
  issues: LoadIssue[],
): string[] {
  if (value === undefined || value === null) return []
  const raw = Array.isArray(value) ? value : [value]
  const names: string[] = []
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.trim() !== '') {
      names.push(entry.trim())
    } else if (typeof entry === 'number' || typeof entry === 'boolean') {
      names.push(String(entry))
    } else {
      issues.push({
        level: 'warning',
        source,
        message: `"${service}": ignored a non-text entry in \`${field}\`.`,
      })
    }
  }
  return [...new Set(names)]
}

/** Parses one YAML text into component documents, collecting issues. */
export function parseYamlSource(source: YamlSource): {
  documents: RawDocument[]
  issues: LoadIssue[]
} {
  const issues: LoadIssue[] = []
  const documents: RawDocument[] = []

  let parsed: unknown[]
  try {
    parsed = loadAll(source.text)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    issues.push({
      level: 'error',
      source: source.name,
      message: `YAML could not be parsed: ${message.split('\n')[0]}`,
    })
    return { documents, issues }
  }

  // Flatten: a document may itself be an array of components.
  const candidates: unknown[] = []
  for (const doc of parsed) {
    if (Array.isArray(doc)) candidates.push(...doc)
    else candidates.push(doc)
  }

  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined) continue
    if (!isRecord(candidate)) {
      issues.push({
        level: 'error',
        source: source.name,
        message: 'Skipped a document that is not a key/value mapping.',
      })
      continue
    }
    const rawName = candidate.service ?? candidate.name ?? candidate.id
    if (typeof rawName !== 'string' || rawName.trim() === '') {
      issues.push({
        level: 'error',
        source: source.name,
        message: 'Skipped a document with no `service` name.',
      })
      continue
    }
    const service = rawName.trim()
    const rawType = candidate.type
    const type =
      typeof rawType === 'string' && rawType.trim() !== '' ? rawType.trim() : UNKNOWN_TYPE
    if (rawType !== undefined && typeof rawType !== 'string') {
      issues.push({
        level: 'warning',
        source: source.name,
        message: `"${service}": \`type\` is not text, defaulted to ${UNKNOWN_TYPE}.`,
      })
    }

    documents.push({
      service,
      type,
      dependencies: toNameList(
        candidate.dependencies,
        'dependencies',
        service,
        source.name,
        issues,
      ),
      consumers: toNameList(candidate.consumers, 'consumers', service, source.name, issues),
      source: source.name,
    })
  }

  if (documents.length === 0 && issues.length === 0) {
    issues.push({
      level: 'warning',
      source: source.name,
      message: 'No components found in this file.',
    })
  }

  return { documents, issues }
}

/**
 * Merges documents into a graph.
 *
 * `dependencies` is the source of truth for edges. `consumers` is only
 * cross-checked and reported on, never used to invent edges -- otherwise a
 * one-sided declaration would silently change the topology.
 */
export function buildGraph(documents: RawDocument[]): {
  graph: Graph
  issues: LoadIssue[]
} {
  const issues: LoadIssue[] = []
  const merged = new Map<string, RawDocument & { sources: string[] }>()

  for (const doc of documents) {
    const existing = merged.get(doc.service)
    if (!existing) {
      merged.set(doc.service, { ...doc, sources: [doc.source] })
      continue
    }
    if (
      existing.type !== doc.type &&
      doc.type !== UNKNOWN_TYPE &&
      existing.type !== UNKNOWN_TYPE
    ) {
      issues.push({
        level: 'warning',
        source: doc.source,
        message: `"${doc.service}" is declared twice with different types ("${existing.type}" and "${doc.type}"); kept "${existing.type}".`,
      })
    }
    if (existing.type === UNKNOWN_TYPE) existing.type = doc.type
    existing.dependencies = [...new Set([...existing.dependencies, ...doc.dependencies])]
    existing.consumers = [...new Set([...existing.consumers, ...doc.consumers])]
    if (!existing.sources.includes(doc.source)) existing.sources.push(doc.source)
  }

  const nodes = new Map<string, GraphNode>()
  for (const doc of merged.values()) {
    nodes.set(doc.service, {
      id: doc.service,
      name: doc.service,
      type: doc.type,
      declared: true,
      sources: doc.sources,
    })
  }

  // Referenced-but-never-declared components are real parts of the ecosystem
  // (another team's system, say) -- infer a minimal node rather than crash.
  const inferred = new Set<string>()
  const ensureNode = (name: string, from: string) => {
    if (nodes.has(name)) return
    nodes.set(name, {
      id: name,
      name,
      type: UNKNOWN_TYPE,
      declared: false,
      sources: [from],
    })
    inferred.add(name)
  }

  const edges = new Map<string, GraphEdge>()
  for (const doc of merged.values()) {
    for (const dep of doc.dependencies) {
      ensureNode(dep, doc.source)
      if (dep === doc.service) {
        issues.push({
          level: 'warning',
          source: doc.source,
          message: `"${doc.service}" lists itself as a dependency; the self-reference was ignored.`,
        })
        continue
      }
      const id = edgeId(doc.service, dep)
      edges.set(id, { id, source: doc.service, target: dep })
    }
    for (const consumer of doc.consumers) {
      ensureNode(consumer, doc.source)
      if (consumer === doc.service) {
        issues.push({
          level: 'warning',
          source: doc.source,
          message: `"${doc.service}" lists itself as a consumer; the self-reference was ignored.`,
        })
      }
    }
  }

  // Bidirectional cross-check between `consumers` and `dependencies`.
  for (const doc of merged.values()) {
    for (const consumer of doc.consumers) {
      if (consumer === doc.service) continue
      if (!edges.has(edgeId(consumer, doc.service))) {
        issues.push({
          level: 'warning',
          source: doc.source,
          message: `"${doc.service}" lists "${consumer}" as a consumer, but "${consumer}" does not list "${doc.service}" in its dependencies. Edges come from \`dependencies\`, so no edge was created.`,
        })
      }
    }
    for (const dep of doc.dependencies) {
      const target = merged.get(dep)
      if (target && !target.consumers.includes(doc.service)) {
        issues.push({
          level: 'warning',
          source: doc.source,
          message: `"${doc.service}" depends on "${dep}", but "${dep}" does not list "${doc.service}" in its consumers. The edge was still created.`,
        })
      }
    }
  }

  for (const name of inferred) {
    issues.push({
      level: 'info',
      message: `"${name}" is referenced by other components but never declared; added as an inferred ${UNKNOWN_TYPE} component.`,
    })
  }

  return {
    graph: {
      nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
      edges: [...edges.values()].sort((a, b) => a.id.localeCompare(b.id)),
    },
    issues,
  }
}

/** Parse + merge a set of YAML sources into one graph. */
export function loadGraphFromSources(sources: YamlSource[]): LoadResult {
  const issues: LoadIssue[] = []
  const documents: RawDocument[] = []

  for (const source of sources) {
    const parsed = parseYamlSource(source)
    issues.push(...parsed.issues)
    documents.push(...parsed.documents)
  }

  const built = buildGraph(documents)
  issues.push(...built.issues)

  return {
    graph: built.graph,
    issues,
    documentCount: documents.length,
    sourceNames: sources.map((source) => source.name),
  }
}
