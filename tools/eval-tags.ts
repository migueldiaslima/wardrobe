import { readFile, readdir } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import type { Pattern, Season, Slot } from '../src/types'
import type { Tags } from '../src/vision/tag'

export interface ExpectedAnswer {
  file?: string
  slot?: Slot
  pattern?: Pattern
  seasons?: Season[]
  color?: string
  formality?: number
  price?: number
}

export interface EvalRow {
  file: string
  expected: ExpectedAnswer
  actual?: Tags
  error?: string
  slotOk?: boolean
  patternOk?: boolean
  seasonsOk?: boolean
  colorDeltaE?: number
  colorOk?: boolean
  priceOk?: boolean
}

export const COLOR_THRESHOLD = 18

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.avif': 'image/avif',
}

export function parseAnswers(raw: unknown): Record<string, ExpectedAnswer> {
  if (Array.isArray(raw)) {
    const out: Record<string, ExpectedAnswer> = {}
    for (const item of raw) {
      if (item && typeof item === 'object' && typeof (item as ExpectedAnswer).file === 'string') {
        const entry = item as ExpectedAnswer
        out[entry.file!] = entry
      }
    }
    return out
  }
  if (raw && typeof raw === 'object') return raw as Record<string, ExpectedAnswer>
  throw new Error('Answer file must be a JSON object keyed by filename or an array with "file" fields.')
}

export function seasonsMatch(expected: Season[], actual: Season[]): boolean {
  const a = [...new Set(expected)].sort()
  const b = [...new Set(actual)].sort()
  return a.length === b.length && a.every((v, i) => v === b[i])
}

export function evaluateRow(
  file: string,
  expected: ExpectedAnswer,
  actual: Tags,
  deltaEFn: (a: string, b: string) => number,
): EvalRow {
  const row: EvalRow = { file, expected, actual }
  if (expected.slot) row.slotOk = actual.slot === expected.slot
  if (expected.pattern) row.patternOk = actual.pattern === expected.pattern
  if (expected.seasons?.length) row.seasonsOk = seasonsMatch(expected.seasons, actual.seasons)
  if (expected.color) {
    const d = Math.round(deltaEFn(expected.color, actual.color) * 10) / 10
    row.colorDeltaE = d
    row.colorOk = d <= COLOR_THRESHOLD
  }
  if (expected.price !== undefined) {
    row.priceOk = actual.price !== undefined && Math.abs(actual.price - expected.price) <= 0.01
  }
  return row
}

function mark(ok: boolean | undefined): string {
  if (ok === undefined) return '-'
  return ok ? 'OK' : 'MISS'
}

function pct(rows: EvalRow[], pick: (r: EvalRow) => boolean | undefined): string {
  const graded = rows.filter(r => pick(r) !== undefined)
  if (!graded.length) return 'n/a'
  const hits = graded.filter(r => pick(r) === true).length
  return `${hits}/${graded.length} (${Math.round((hits / graded.length) * 100)}%)`
}

export function formatTable(rows: EvalRow[]): string {
  const lines = [
    '| File | Name | Slot | Pattern | Seasons | Colour | Price |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const r of rows) {
    if (r.error || !r.actual) {
      lines.push(`| ${r.file} | ERROR: ${r.error ?? 'failed'} | - | - | - | - | - |`)
      continue
    }
    const a = r.actual
    const slot = r.expected.slot ? `${a.slot} (${mark(r.slotOk)}, exp ${r.expected.slot})` : a.slot
    const pattern = r.expected.pattern ? `${a.pattern} (${mark(r.patternOk)}, exp ${r.expected.pattern})` : a.pattern
    const seasons = r.expected.seasons
      ? `${a.seasons.join('+')} (${mark(r.seasonsOk)}, exp ${r.expected.seasons.join('+')})`
      : a.seasons.join('+')
    const color = r.expected.color
      ? `${a.color} (${mark(r.colorOk)}, dE ${r.colorDeltaE}, exp ${r.expected.color})`
      : a.color
    const price = r.expected.price !== undefined
      ? `${a.price ?? 'none'} (${mark(r.priceOk)}, exp ${r.expected.price})`
      : String(a.price ?? '-')
    lines.push(`| ${r.file} | ${a.name} | ${slot} | ${pattern} | ${seasons} | ${color} | ${price} |`)
  }
  lines.push('')
  lines.push(
    `Summary: slot ${pct(rows, r => r.slotOk)}, pattern ${pct(rows, r => r.patternOk)}, seasons ${pct(rows, r => r.seasonsOk)}, colour (dE <= ${COLOR_THRESHOLD}) ${pct(rows, r => r.colorOk)}`,
  )
  return lines.join('\n')
}

function usage(): string {
  return [
    'Usage: GEMINI_API_KEY=... node tools/eval-tags.ts <photos-dir> [answers.json] [--delay 1500]',
    '',
    'Runs src/vision/tag.ts over every image in <photos-dir> and prints a Markdown table',
    'comparing predictions against [answers.json] (defaults to <photos-dir>/answers.json).',
    'Never commits photos or writes the API key to disk.',
  ].join('\n')
}

async function sleep(ms: number) {
  if (ms > 0) await new Promise(r => setTimeout(r, ms))
}

async function main() {
  const args = process.argv.slice(2)
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    console.log(usage())
    process.exit(0)
  }

  let delayMs = 1500
  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--delay' && args[i + 1]) {
      delayMs = Math.max(0, Number(args[++i]) || 0)
    } else {
      positional.push(args[i])
    }
  }

  const photosDir = resolve(positional[0])
  const answersPath = resolve(positional[1] ?? join(photosDir, 'answers.json'))
  const key = process.env.GEMINI_API_KEY?.trim() ?? ''
  if (!key) {
    console.error('GEMINI_API_KEY is not set. Export a free-tier key from a project without billing.')
    process.exit(1)
  }

  const answers = parseAnswers(JSON.parse(await readFile(answersPath, 'utf8')))
  const files = (await readdir(photosDir))
    .filter(f => MIME[extname(f).toLowerCase()])
    .sort()

  if (!files.length) {
    console.error(`No image files found in ${photosDir}`)
    process.exit(1)
  }

  const vite = await createServer({
    root: resolve(import.meta.dirname, '..'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'error',
  })

  try {
    const { tagGarment } = (await vite.ssrLoadModule('/src/vision/tag.ts')) as {
      tagGarment: (photo: Blob, key: string) => Promise<Tags>
    }
    const { deltaE } = (await vite.ssrLoadModule('/src/engine/color.ts')) as {
      deltaE: (a: string, b: string) => number
    }

    const rows: EvalRow[] = []
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      const expected = answers[file] ?? {}
      const buf = await readFile(join(photosDir, file))
      const blob = new Blob([buf], { type: MIME[extname(file).toLowerCase()] })
      try {
        const actual = await tagGarment(blob, key)
        rows.push(evaluateRow(file, expected, actual, deltaE))
      } catch (err) {
        rows.push({ file, expected, error: (err as Error).message })
      }
      if (i + 1 < files.length) await sleep(delayMs)
    }

    console.log(formatTable(rows))
  } finally {
    await vite.close()
  }
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isEntry) {
  main().catch(err => {
    console.error((err as Error).message)
    process.exit(1)
  })
}
