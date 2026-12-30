/**
 * Bundled datasets.
 *
 * Everything here is data, not logic: the app reads whatever YAML files sit in
 * these folders. Dropping in a different set of files (or uploading one at
 * runtime) needs no code change.
 */

import type { YamlSource } from '../lib/yamlLoader'

const bundled = import.meta.glob('./services/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const examples = import.meta.glob('./examples/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

function fileName(path: string): string {
  return path.split('/').pop() ?? path
}

function titleFromFileName(name: string): string {
  return name
    .replace(/\.ya?ml$/i, '')
    .split(/[-_]/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ')
}

function toSources(modules: Record<string, string>): YamlSource[] {
  return Object.entries(modules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, text]) => ({ name: fileName(path), text }))
}

/** The default dataset, one file per component. */
export const defaultDataset = {
  name: 'Bundled dataset',
  sources: toSources(bundled),
}

/** Single-file datasets offered as one-click alternatives in the UI. */
export const exampleDatasets = toSources(examples).map((source) => ({
  name: titleFromFileName(source.name),
  fileName: source.name,
  sources: [source],
  text: source.text,
}))
