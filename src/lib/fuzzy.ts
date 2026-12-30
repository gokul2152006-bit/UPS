/** Tiny subsequence fuzzy matcher — enough for a search box, no dependency. */

export interface FuzzyMatch<T> {
  item: T
  score: number
}

/** Higher is better; null when the query is not a subsequence of the text. */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase()
  if (q === '') return 0
  const t = text.toLowerCase()

  let score = 0
  let cursor = 0
  let previousIndex = -1
  for (const char of q) {
    const index = t.indexOf(char, cursor)
    if (index === -1) return null
    if (index === previousIndex + 1) score += 6 // consecutive characters
    if (index === 0 || /[\s\-_/.]/.test(t[index - 1])) score += 4 // start of a word
    score += Math.max(0, 3 - index * 0.05)
    previousIndex = index
    cursor = index + 1
  }
  // Prefer shorter names and exact prefixes.
  if (t.startsWith(q)) score += 12
  score -= text.length * 0.05
  return score
}

export function fuzzySearch<T>(
  items: T[],
  query: string,
  key: (item: T) => string,
  limit = 8,
): T[] {
  const matches: FuzzyMatch<T>[] = []
  for (const item of items) {
    const score = fuzzyScore(query, key(item))
    if (score !== null) matches.push({ item, score })
  }
  return matches
    .sort((a, b) => b.score - a.score || key(a.item).localeCompare(key(b.item)))
    .slice(0, limit)
    .map((match) => match.item)
}
