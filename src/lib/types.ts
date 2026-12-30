/**
 * Framework-agnostic data model.
 *
 * Edge orientation follows the YAML source of truth: an edge `A -> B` means
 * "A depends on B" (B appears in A's `dependencies` list). Everything else --
 * traversal, layout, rendering -- derives from that single convention.
 */

export interface GraphNode {
  /** Unique id, equal to the `service` name in the YAML. */
  id: string
  name: string
  /** Free-form type string taken verbatim from the data. Never enum-locked. */
  type: string
  /** False when the node was only referenced by others and never declared itself. */
  declared: boolean
  /** Files/documents this node was seen in, for provenance in the UI. */
  sources: string[]
}

export interface GraphEdge {
  /** `${source}->${target}` */
  id: string
  /** The dependent component. */
  source: string
  /** The component being depended upon. */
  target: string
}

export interface Graph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export type IssueLevel = 'error' | 'warning' | 'info'

export interface LoadIssue {
  level: IssueLevel
  message: string
  /** File name / document label the issue came from, when known. */
  source?: string
}

export const UNKNOWN_TYPE = 'Unknown'

export type Theme = 'dark' | 'light'
