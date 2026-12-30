import type { NodeStatus } from '../lib/view'
import type { Theme } from '../lib/types'

export interface StatusStyle {
  label: string
  color: string
  /** Used for node fills and edge strokes. */
  fill: string
  description: string
}

const LABELS: Record<NodeStatus, { label: string; description: string }> = {
  normal: { label: 'Healthy', description: 'Operating normally' },
  down: { label: 'Down', description: 'Switched off by you' },
  'impact-direct': {
    label: 'Direct impact',
    description: 'Depends straight on something that is down',
  },
  'impact-indirect': {
    label: 'Indirect impact',
    description: 'Affected further down the chain',
  },
  'change-source': { label: 'Being changed', description: 'The component under change' },
  'change-direct': {
    label: 'Direct consumer',
    description: 'Calls the changed component directly',
  },
  'change-indirect': {
    label: 'Indirect consumer',
    description: 'Reached through other components',
  },
  dimmed: { label: 'Unaffected', description: 'Outside the current analysis' },
}

/**
 * Semantic colours for analysis state, kept apart from the type palette so a
 * node always shows both what it is (type stripe) and how it is doing (status).
 * Each theme gets its own values: a fill that reads as "warning" on a dark
 * canvas is not the same colour that reads as "warning" on a white one.
 */
const COLORS: Record<Theme, Record<NodeStatus, { color: string; fill: string }>> = {
  dark: {
    normal: { color: '#475569', fill: 'rgba(30, 41, 59, 0.9)' },
    down: { color: '#ef4444', fill: 'rgba(127, 29, 29, 0.55)' },
    'impact-direct': { color: '#fb923c', fill: 'rgba(124, 45, 18, 0.45)' },
    'impact-indirect': { color: '#facc15', fill: 'rgba(113, 63, 18, 0.4)' },
    'change-source': { color: '#a855f7', fill: 'rgba(88, 28, 135, 0.5)' },
    'change-direct': { color: '#60a5fa', fill: 'rgba(30, 58, 138, 0.45)' },
    'change-indirect': { color: '#2dd4bf', fill: 'rgba(19, 78, 74, 0.45)' },
    dimmed: { color: '#334155', fill: 'rgba(15, 23, 42, 0.85)' },
  },
  // Shades picked so each colour clears 4.5:1 against both white and its own
  // fill, since the same value is used for borders, dots and small labels.
  light: {
    normal: { color: '#cbd5e1', fill: '#ffffff' },
    down: { color: '#b91c1c', fill: '#fee2e2' },
    'impact-direct': { color: '#c2410c', fill: '#ffedd5' },
    'impact-indirect': { color: '#a16207', fill: '#fef9c3' },
    'change-source': { color: '#7e22ce', fill: '#f3e8ff' },
    'change-direct': { color: '#1d4ed8', fill: '#dbeafe' },
    'change-indirect': { color: '#0f766e', fill: '#ccfbf1' },
    dimmed: { color: '#e2e8f0', fill: '#f8fafc' },
  },
}

export function statusStyles(theme: Theme): Record<NodeStatus, StatusStyle> {
  const entries = Object.entries(LABELS) as [NodeStatus, (typeof LABELS)[NodeStatus]][]
  return Object.fromEntries(
    entries.map(([status, meta]) => [status, { ...meta, ...COLORS[theme][status] }]),
  ) as Record<NodeStatus, StatusStyle>
}

export function statusStyle(status: NodeStatus | undefined, theme: Theme): StatusStyle {
  const key = status ?? 'normal'
  return { ...LABELS[key], ...COLORS[theme][key] }
}
