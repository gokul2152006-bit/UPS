import { describe, expect, it } from 'vitest'
import { adjustForTheme, badgeFor, buildPalette, styleForType, withAlpha } from '../src/lib/palette'
import { statusStyle, statusStyles } from '../src/components/statusStyles'

/** WCAG relative luminance / contrast, used to keep light mode readable. */
function luminance(color: string): number {
  const [r, g, b] = toRgb(color).map((channel) => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function toRgb(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const value = Number.parseInt(color.slice(1), 16)
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
  }
  const match = /^hsl\(\s*([\d.]+)\s+([\d.]+)%\s+([\d.]+)%\s*\)$/.exec(color)
  if (!match) throw new Error(`unsupported colour: ${color}`)
  const h = Number(match[1])
  const s = Number(match[2]) / 100
  const l = Number(match[3]) / 100
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))))
  }
  return [channel(0), channel(8), channel(4)]
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const MANY_TYPES = Array.from({ length: 20 }, (_, index) => `Type ${index}`)

describe('palette', () => {
  it('assigns a colour to every type present', () => {
    const palette = buildPalette(['API', 'Database'])
    expect(palette.size).toBe(2)
    expect(palette.get('API')!.color).not.toBe(palette.get('Database')!.color)
  })

  it('is stable regardless of the order types arrive in', () => {
    const a = buildPalette(['B', 'A', 'C'])
    const b = buildPalette(['C', 'A', 'B'])
    for (const type of ['A', 'B', 'C']) expect(a.get(type)!.color).toBe(b.get(type)!.color)
  })

  it('keeps assigning colours beyond the curated list', () => {
    const palette = buildPalette(MANY_TYPES)
    expect(palette.size).toBe(MANY_TYPES.length)
    expect([...palette.values()].every((style) => style.color.length > 0)).toBe(true)
  })

  it('falls back for a type it was never given', () => {
    expect(styleForType(buildPalette(['API']), 'Surprise').badge).toBe('SUR')
  })

  it('derives a badge from the type name', () => {
    expect(badgeFor('Message Queue')).toBe('MQ')
    expect(badgeFor('Widget')).toBe('WID')
    expect(badgeFor('')).toBe('?')
  })

  it('adds alpha to hex and hsl colours alike', () => {
    expect(withAlpha('#38bdf8', 0.5)).toBe('#38bdf880')
    expect(withAlpha('hsl(200 70% 62%)', 0.5)).toBe('hsla(200 70% 62% / 0.5)')
  })
})

describe('light mode legibility', () => {
  it('leaves colours untouched in dark mode', () => {
    expect(adjustForTheme('#38bdf8', 'dark')).toBe('#38bdf8')
  })

  it('darkens every curated type colour enough to read on white', () => {
    for (const style of buildPalette(MANY_TYPES, 'light').values()) {
      expect(contrast(style.color, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('keeps type colours distinct after darkening', () => {
    const colors = [...buildPalette(MANY_TYPES, 'light').values()].map((style) => style.color)
    expect(new Set(colors).size).toBe(colors.length)
  })

  it('keeps each status colour readable on white and on its own fill', () => {
    const styles = statusStyles('light')
    for (const [status, style] of Object.entries(styles)) {
      if (status === 'normal' || status === 'dimmed') continue
      expect(contrast(style.color, '#ffffff')).toBeGreaterThanOrEqual(4.5)
      expect(contrast(style.color, style.fill)).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('gives dark mode its own status values', () => {
    expect(statusStyle('down', 'light').color).not.toBe(statusStyle('down', 'dark').color)
    expect(statusStyle('down', 'light').label).toBe(statusStyle('down', 'dark').label)
  })
})
