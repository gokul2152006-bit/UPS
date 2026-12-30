/**
 * Full CRUD YAML management UI, backed by the Go REST API instead of
 * local file state. Visually matches DataLoader/Panel conventions
 * already used elsewhere (same Panel shell, same text sizes and border
 * colors) so it drops into the existing sidebar without a redesign.
 *
 * After every successful Add / Edit / Delete this calls `refreshGraph()`
 * -- the same store action used on initial load -- so the canvas,
 * metrics, and every analysis panel update automatically. No other
 * frontend code needs to change when documents are mutated.
 */
import { useEffect, useState } from 'react'
import { useAppStore } from '../state/store'
import {
  ApiError,
  createYamlDocument,
  deleteYamlDocument,
  listYamlDocumentVersions,
  listYamlDocuments,
  updateYamlDocument,
  type YamlDocument,
  type YamlDocumentVersion,
} from '../lib/apiClient'
import type { LoadIssue } from '../lib/types'
import { Panel, Empty } from './ui'

type Mode = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; doc: YamlDocument }

function IssueList({ issues }: { issues: LoadIssue[] }) {
  if (issues.length === 0) return null
  return (
    <ul className="mt-2 space-y-1 text-[11px]">
      {issues.map((issue, index) => (
        <li
          key={index}
          className={
            issue.level === 'error'
              ? 'text-red-400'
              : issue.level === 'warning'
                ? 'text-amber-400'
                : 'text-slate-500'
          }
        >
          {issue.message}
        </li>
      ))}
    </ul>
  )
}

export function YamlManagerPanel() {
  const refreshGraph = useAppStore((state) => state.refreshGraph)
  const [documents, setDocuments] = useState<YamlDocument[]>([])
  const [loading, setLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>({ kind: 'list' })

  const [filename, setFilename] = useState('')
  const [content, setContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveIssues, setSaveIssues] = useState<LoadIssue[]>([])
  const [saveError, setSaveError] = useState<string | null>(null)

  const [versionsFor, setVersionsFor] = useState<string | null>(null)
  const [versions, setVersions] = useState<YamlDocumentVersion[]>([])

  const loadDocuments = async () => {
    setLoading(true)
    setListError(null)
    try {
      const result = await listYamlDocuments()
      setDocuments(result.documents ?? [])
    } catch (error) {
      setListError(error instanceof ApiError ? error.message : 'Failed to load YAML documents')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadDocuments()
  }, [])

  const startCreate = () => {
    setFilename('')
    setContent('service: My Component\ntype: API\ndependencies: []\nconsumers: []\n')
    setSaveIssues([])
    setSaveError(null)
    setMode({ kind: 'create' })
  }

  const startEdit = (doc: YamlDocument) => {
    setFilename(doc.filename)
    setContent(doc.content)
    setSaveIssues([])
    setSaveError(null)
    setMode({ kind: 'edit', doc })
  }

  const cancel = () => {
    setMode({ kind: 'list' })
    setSaveIssues([])
    setSaveError(null)
  }

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    setSaveIssues([])
    try {
      if (mode.kind === 'create') {
        const result = await createYamlDocument(filename.trim(), content)
        setSaveIssues(result.issues ?? [])
      } else if (mode.kind === 'edit') {
        const result = await updateYamlDocument(mode.doc.id, filename.trim(), content)
        setSaveIssues(result.issues ?? [])
      }
      await loadDocuments()
      await refreshGraph()
      setMode({ kind: 'list' })
    } catch (error) {
      if (error instanceof ApiError) {
        setSaveError(error.message)
        setSaveIssues(error.issues ?? [])
      } else {
        setSaveError('Failed to save the document')
      }
    } finally {
      setSaving(false)
    }
  }

  const remove = async (doc: YamlDocument) => {
    if (!window.confirm(`Delete "${doc.filename}"? This removes it from the graph.`)) return
    try {
      await deleteYamlDocument(doc.id)
      await loadDocuments()
      await refreshGraph()
    } catch (error) {
      setListError(error instanceof ApiError ? error.message : 'Failed to delete the document')
    }
  }

  const showVersions = async (doc: YamlDocument) => {
    if (versionsFor === doc.id) {
      setVersionsFor(null)
      return
    }
    setVersionsFor(doc.id)
    try {
      const result = await listYamlDocumentVersions(doc.id)
      setVersions(result.versions ?? [])
    } catch {
      setVersions([])
    }
  }

  if (mode.kind === 'create' || mode.kind === 'edit') {
    return (
      <Panel title={mode.kind === 'create' ? 'Add YAML document' : `Edit ${mode.doc.filename}`}>
        <div className="space-y-2">
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">Filename</label>
            <input
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              placeholder="my-service.yaml"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs text-slate-200 outline-none transition-colors focus:border-sky-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-500">YAML content</label>
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
              className="thin-scroll h-40 w-full resize-y rounded-xl border border-slate-700 bg-slate-950/70 p-3 font-mono text-[11px] text-slate-200 outline-none transition-colors focus:border-sky-500"
            />
          </div>

          {saveError && <p className="text-[11px] text-red-400">{saveError}</p>}
          <IssueList issues={saveIssues} />

          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={saving || filename.trim() === '' || content.trim() === ''}
              onClick={() => void save()}
              className="flex-1 rounded-xl bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm shadow-sky-950/30 transition-colors hover:bg-sky-500 disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-slate-100"
            >
              Cancel
            </button>
          </div>
        </div>
      </Panel>
    )
  }

  return (
    <Panel
      title="YAML documents"
      action={
        <button
          type="button"
          onClick={startCreate}
          className="rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/20"
        >
          + Add
        </button>
      }
    >
      {loading && <Empty>Loading…</Empty>}
      {listError && <p className="text-[11px] text-red-400">{listError}</p>}
      {!loading && !listError && documents.length === 0 && (
        <Empty>No YAML documents in Supabase yet. Click "+ Add" to create one.</Empty>
      )}

      <ul className="space-y-1.5">
        {documents.map((doc) => (
          <li key={doc.id} className="rounded-xl border border-slate-700/60 bg-slate-950/30 p-3 text-xs transition-colors hover:border-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-slate-200" title={doc.filename}>
                {doc.filename}
              </span>
              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                v{doc.version}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => startEdit(doc)}
                className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => void remove(doc)}
                className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-red-300 hover:border-red-500 hover:text-red-200"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => void showVersions(doc)}
                className="rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
              >
                {versionsFor === doc.id ? 'Hide history' : 'History'}
              </button>
            </div>

            {versionsFor === doc.id && (
              <ul className="mt-1.5 space-y-1 border-t border-slate-800 pt-1.5">
                {versions.length === 0 && <Empty>No history yet.</Empty>}
                {versions.map((v) => (
                  <li key={v.id} className="flex justify-between text-[10px] text-slate-500">
                    <span>
                      v{v.version} · {v.change_type}
                    </span>
                    <span>{new Date(v.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
