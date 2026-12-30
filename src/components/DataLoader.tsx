import { useRef, useState } from 'react'
import { useAppStore } from '../state/store'
import { defaultDataset, exampleDatasets } from '../data'
import type { YamlSource } from '../lib/yamlLoader'
import { Panel } from './ui'

async function readFiles(files: FileList | File[]): Promise<YamlSource[]> {
  return Promise.all(
    [...files].map(async (file) => ({ name: file.name, text: await file.text() })),
  )
}

const YAML_PATTERN = /\.ya?ml$/i

export function DataLoader() {
  const loadSources = useAppStore((state) => state.loadSources)
  const datasetName = useAppStore((state) => state.datasetName)
  const fileCount = useAppStore((state) => state.fileCount)
  const documentCount = useAppStore((state) => state.documentCount)

  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasted, setPasted] = useState('')

  const loadFiles = async (files: FileList | File[]) => {
    const accepted = [...files].filter((file) => YAML_PATTERN.test(file.name) || file.type === '')
    const chosen = accepted.length > 0 ? accepted : [...files]
    if (chosen.length === 0) return
    const sources = await readFiles(chosen)
    const name =
      chosen.length === 1 ? chosen[0].name : `${chosen.length} uploaded files`
    loadSources(sources, name)
  }

  return (
    <Panel title="Dataset">
      <div className="space-y-2.5">
        <div className="rounded-xl border border-slate-700/70 bg-slate-800/40 px-3 py-2.5 text-xs">
          <div className="truncate font-medium text-slate-200" title={datasetName}>
            {datasetName || 'Nothing loaded'}
          </div>
          <div className="text-[11px] text-slate-500">
            {fileCount} file{fileCount === 1 ? '' : 's'} · {documentCount} component document
            {documentCount === 1 ? '' : 's'}
          </div>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void loadFiles(event.dataTransfer.files)
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border border-dashed px-3 py-5 text-center text-xs transition-colors ${
            dragging
              ? 'border-sky-400 bg-sky-500/10 text-sky-200'
              : 'border-slate-700 bg-slate-950/30 text-slate-400 hover:border-sky-500/60 hover:bg-sky-500/5 hover:text-slate-300'
          }`}
        >
          <div className="font-semibold text-slate-200">Drop YAML files here</div>
          <div className="mt-0.5 text-[11px]">or click to choose — one file per component or a multi-document file</div>
          <input
            ref={inputRef}
            type="file"
            accept=".yaml,.yml"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target.files) void loadFiles(event.target.files)
              event.target.value = ''
            }}
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
            onClick={() => loadSources(defaultDataset.sources, defaultDataset.name)}
          >
            Reload bundled
          </button>
          {exampleDatasets.map((example) => (
            <button
              key={example.fileName}
              type="button"
              className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
              onClick={() => loadSources(example.sources, example.name)}
              title={`Load ${example.fileName}`}
            >
              {example.name}
            </button>
          ))}
          <button
            type="button"
            className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
            onClick={() => setPasteOpen((open) => !open)}
          >
            {pasteOpen ? 'Hide paste' : 'Paste YAML'}
          </button>
        </div>

        {pasteOpen && (
          <div className="space-y-1.5">
            <textarea
              value={pasted}
              onChange={(event) => setPasted(event.target.value)}
              spellCheck={false}
              placeholder={'service: My Component\ntype: API\ndependencies: []\nconsumers: []'}
              className="thin-scroll h-32 w-full resize-y rounded border border-slate-700 bg-slate-950/70 p-2 font-mono text-[11px] text-slate-200 outline-none focus:border-sky-500"
            />
            <button
              type="button"
              disabled={pasted.trim() === ''}
              className="w-full rounded bg-sky-600 px-2 py-1 text-[11px] font-medium text-white disabled:opacity-40"
              onClick={() => loadSources([{ name: 'pasted.yaml', text: pasted }], 'Pasted YAML')}
            >
              Load pasted YAML
            </button>
          </div>
        )}
      </div>
    </Panel>
  )
}
