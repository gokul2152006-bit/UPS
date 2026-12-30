/**
 * Dynamic type -> colour assignment.
 *
 * Types are never enumerated in code. Colours are handed out by position in the
 * sorted list of types actually present in the data, so a dataset that invents
 * a new type gets a colour, a legend entry and a filter row for free. Beyond the
 * curated palette, colours are derived from a hash of the type name so even a
 * very wide dataset stays readable and stable between renders.
 *
 * The curated hues are picked to read on a dark surface; in light mode the same
 * hue is darkened so a type keeps its identity while staying legible on white.
 */

import type { Theme } from './types'

const PALETTE = [
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#34d399', // emerald
  '#fbbf24', // amber
  '#f472b6', // pink
  '#22d3ee', // cyan
  '#a3e635', // lime
  '#fb923c', // orange
  '#818cf8', // indigo
  '#2dd4bf', // teal
  '#e879f9', // fuchsia
  '#f87171', // rose
] as const

/**
 * Lightness ceiling for accents drawn on a light surface. Chosen so the whole
 * curated palette clears a 4.5:1 contrast ratio against white, since these
 * colours carry the small type badges as well as the node stripes.
 */
const LIGHT_MODE_LIGHTNESS = 0.28
const LIGHT_MODE_SATURATION_BOOST = 1.05

export interface TypeStyle {
  type: string
  /** Solid accent colour. */
  color: string
  /** Translucent fill derived from the accent. */
  fill: string
  /** Short badge derived from the type name itself. */
  badge: string
}

interface Hsl {
  h: number
  s: number
  l: number
}

function hashString(value: string): number {
  let hash = 0
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

function hexToHsl(hex: string): Hsl | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!match) return null
  const value = Number.parseInt(match[1], 16)
  const r = ((value >> 16) & 255) / 255
  const g = ((value >> 8) & 255) / 255
  const b = (value & 255) / 255

  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }

  const delta = max - min
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min)
  let h: number
  if (max === r) h = ((g - b) / delta + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / delta + 2) / 6
  else h = ((r - g) / delta + 4) / 6
  return { h: h * 360, s, l }
}

function parseHsl(color: string): Hsl | null {
  const match = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/.exec(color)
  if (!match) return null
  return { h: Number(match[1]), s: Number(match[2]) / 100, l: Number(match[3]) / 100 }
}

function formatHsl({ h, s, l }: Hsl): string {
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`
}

/** Darkens an accent for light mode; leaves it untouched in dark mode. */
export function adjustForTheme(color: string, theme: Theme): string {
  if (theme === 'dark') return color
  const hsl = hexToHsl(color) ?? parseHsl(color)
  if (!hsl) return color
  return formatHsl({
    h: hsl.h,
    s: Math.min(hsl.s * LIGHT_MODE_SATURATION_BOOST, 0.95),
    l: Math.min(hsl.l, LIGHT_MODE_LIGHTNESS),
  })
}

/** Generated colour for types beyond the curated palette. */
function generatedColor(type: string): string {
  const hue = hashString(type) % 360
  return `hsl(${hue} 70% 62%)`
}

/** "Message Bus" -> "MB", "Widget" -> "WID" — derived from the type name itself. */
export function badgeFor(type: string): string {
  const words = type.split(/[\s_\-/]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase()
  return words
    .slice(0, 3)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

export type Palette = Map<string, TypeStyle>

export function buildPalette(types: string[], theme: Theme = 'dark'): Palette {
  const ordered = [...new Set(types)].sort((a, b) => a.localeCompare(b))
  const palette: Palette = new Map()
  ordered.forEach((type, position) => {
    const base = position < PALETTE.length ? PALETTE[position] : generatedColor(type)
    const color = adjustForTheme(base, theme)
    palette.set(type, {
      type,
      color,
      fill: withAlpha(color, theme === 'light' ? 0.13 : 0.16),
      badge: badgeFor(type),
    })
  })
  return palette
}

/** Works for `#rrggbb` and `hsl(...)` values alike. */
export function withAlpha(color: string, alpha: number): string {
  if (color.startsWith('#') && color.length === 7) {
    const hex = Math.round(alpha * 255)
      .toString(16)
      .padStart(2, '0')
    return `${color}${hex}`
  }
  if (color.startsWith('hsl(')) return color.replace('hsl(', 'hsla(').replace(')', ` / ${alpha})`)
  return color
}

export function styleForType(palette: Palette, type: string, theme: Theme = 'dark'): TypeStyle {
  const known = palette.get(type)
  if (known) return known
  const color = adjustForTheme('#94a3b8', theme)
  return { type, color, fill: withAlpha(color, 0.16), badge: badgeFor(type) }
}
