/**
 * Thin REST client for the Go/Gin backend. No Supabase credentials ever
 * live here or anywhere else in the frontend -- the browser only ever
 * talks to this backend's own /api routes, which is the only thing that
 * holds the Supabase connection string.
 *
 * Every function returns already-parsed JSON or throws an `ApiError`
 * carrying the backend's structured error body (including validation
 * `issues[]` from the YAML validator), so callers can show the exact
 * reason a save was rejected.
 */

import type { Graph, LoadIssue } from './types'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export interface YamlDocument {
  id: string
  filename: string
  content: string
  version: number
  created_at: string
  updated_at: string
}

export interface YamlDocumentVersion {
  id: string
  document_id: string
  filename: string
  version: number
  content: string
  change_type: 'created' | 'updated' | 'deleted'
  created_at: string
}

export interface GraphResponse {
  graph: Graph
  issues: LoadIssue[]
  documentCount: number
  sourceNames: string[]
  datasetName: string
  fileCount: number
}

export class ApiError extends Error {
  status: number
  issues?: LoadIssue[]

  constructor(status: number, message: string, issues?: LoadIssue[]) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.issues = issues
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()
  const body = text ? JSON.parse(text) : null

  if (!response.ok) {
    const message =
      (body && typeof body === 'object' && 'error' in body && String(body.error)) ||
      `Request failed with status ${response.status}`
    throw new ApiError(response.status, message, body?.issues)
  }

  return body as T
}

export function fetchGraph(): Promise<GraphResponse> {
  return request<GraphResponse>('/graph')
}

export function listYamlDocuments(): Promise<{ documents: YamlDocument[] }> {
  return request('/yaml-documents')
}

export function getYamlDocument(id: string): Promise<YamlDocument> {
  return request(`/yaml-documents/${encodeURIComponent(id)}`)
}

export function createYamlDocument(
  filename: string,
  content: string,
): Promise<{ document: YamlDocument; issues: LoadIssue[] }> {
  return request('/yaml-documents', {
    method: 'POST',
    body: JSON.stringify({ filename, content }),
  })
}

export function updateYamlDocument(
  id: string,
  filename: string,
  content: string,
): Promise<{ document: YamlDocument; issues: LoadIssue[] }> {
  return request(`/yaml-documents/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify({ filename, content }),
  })
}

export function deleteYamlDocument(id: string): Promise<void> {
  return request(`/yaml-documents/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function listYamlDocumentVersions(
  id: string,
): Promise<{ versions: YamlDocumentVersion[] }> {
  return request(`/yaml-documents/${encodeURIComponent(id)}/versions`)
}
