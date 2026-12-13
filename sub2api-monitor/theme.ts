/**
 * Seamless Apple native HIG palette + bold circular dot-matrix percentage engine.
 * Renders commanding full-height dot-matrix digits with a petite baseline-aligned %
 * on chunky tactile circular dots, backed by a whisper-soft translucent progress tint.
 */
export type AdaptiveColor = { light: string; dark: string }

export const palette = {
  surface: { light: '#FFFFFF', dark: '#1C1C1E' },
  divider: { light: '#E5E5EA', dark: '#2C2C2E' },
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#6E6E73', dark: '#98989D' },
  muted: { light: '#AEAEB2', dark: '#636366' },
  accent: { light: '#007AFF', dark: '#0A84FF' },
  green: { light: '#10B981', dark: '#30D158' },
  amber: { light: '#D97706', dark: '#FF9F0A' },
  red: { light: '#DC2626', dark: '#FF453A' },
  // Quiet circular dot field
  dotOff: { light: '#ECEEF2', dark: '#27272B' },
  dotUnknown: { light: '#F1F2F6', dark: '#232327' },
  // Whisper-soft translucent progress tints (never overpower the digits)
  dotFillNormal: { light: '#D4EDE2', dark: '#20362D' },
  dotFillWarn: { light: '#F6E6C9', dark: '#392E1C' },
  dotFillHigh: { light: '#F8D7D7', dark: '#3E2225' },
  // High-contrast hero percentage digit dots
  digitNormal: { light: '#16181D', dark: '#F5F5F7' },
  digitWarn: { light: '#D97706', dark: '#FF9F0A' },
  digitHigh: { light: '#DC2626', dark: '#FF453A' },
  digitMuted: { light: '#A1A1AA', dark: '#636366' },
} as const

// Petite 4×4 % glyph (bottom-aligned to the digit baseline so digits dominate visually).
const SMALL_PERCENT = ['#..#', '..#.', '.#..', '#..#']
// Ultra-compact 3×4 % fallback only for 3-wide-digit values like 250% inside 15-col grids.
const TINY_PERCENT = ['#.#', '..#', '.#.', '#.#']

// Compact 3×5 font for tight 3-digit fallback (e.g. 100%+ on Small).
const FONT_3X5: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'],
  '1': ['.#', '##', '.#', '.#', '.#'],
  '2': ['###', '..#', '###', '#..', '###'],
  '3': ['###', '..#', '###', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'],
  '5': ['###', '#..', '###', '..#', '###'],
  '6': ['###', '#..', '###', '#.#', '###'],
  '7': ['###', '..#', '..#', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'],
  '9': ['###', '#.#', '###', '..#', '###'],
  '%': SMALL_PERCENT,
  '-': ['...', '...', '###', '...', '...'],
  '+': ['...', '.#.', '###', '.#.', '...'],
}

// Sculptural 4×5 rounded dot-matrix font for 5-row dual cards.
const FONT_4X5: Record<string, string[]> = {
  '0': ['.##.', '#..#', '#..#', '#..#', '.##.'],
  '1': ['.#.', '##.', '.#.', '.#.', '###'],
  '2': ['###.', '...#', '.##.', '#...', '####'],
  '3': ['###.', '...#', '.##.', '...#', '###.'],
  '4': ['#..#', '#..#', '####', '...#', '...#'],
  '5': ['####', '#...', '###.', '...#', '###.'],
  '6': ['.##.', '#...', '###.', '#..#', '.##.'],
  '7': ['####', '...#', '..#.', '.#..', '.#..'],
  '8': ['.##.', '#..#', '.##.', '#..#', '.##.'],
  '9': ['.##.', '#..#', '.###', '...#', '.##.'],
  '%': SMALL_PERCENT,
  '-': ['....', '....', '####', '....', '....'],
  '+': ['...', '.#.', '###', '.#.', '...'],
}

// Bold 4×7 architectural font for Small & half-width cards.
const FONT_4X7: Record<string, string[]> = {
  '0': ['.##.', '#..#', '#..#', '#..#', '#..#', '#..#', '.##.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.##.', '#..#', '...#', '..#.', '.#..', '#...', '####'],
  '3': ['.##.', '#..#', '...#', '.##.', '...#', '#..#', '.##.'],
  '4': ['#..#', '#..#', '#..#', '####', '...#', '...#', '...#'],
  '5': ['####', '#...', '###.', '...#', '...#', '#..#', '.##.'],
  '6': ['.##.', '#...', '#...', '###.', '#..#', '#..#', '.##.'],
  '7': ['####', '...#', '..#.', '..#.', '.#..', '.#..', '.#..'],
  '8': ['.##.', '#..#', '#..#', '.##.', '#..#', '#..#', '.##.'],
  '9': ['.##.', '#..#', '#..#', '.###', '...#', '#..#', '.##.'],
  '%': SMALL_PERCENT,
  '-': ['....', '....', '....', '####', '....', '....', '....'],
  '+': ['...', '...', '.#.', '###', '.#.', '...', '...'],
}

// Commanding 5×7 bold font for Medium 1 & Large 2 solo cards.
const FONT_5X7: Record<string, string[]> = {
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  '4': ['#...#', '#...#', '#...#', '#####', '....#', '....#', '....#'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '..#..', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '#...#', '.###.'],
  '%': SMALL_PERCENT,
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '+': ['...', '...', '.#.', '###', '.#.', '...', '...'],
}

// Monumental 5×9 bold font for Large 1 centerpiece (9 of 11 rows!).
const FONT_5X9: Record<string, string[]> = {
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  '1': ['.#.', '##.', '.#.', '.#.', '.#.', '.#.', '.#.', '.#.', '###'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#....', '#....', '#####'],
  '3': ['.###.', '#...#', '....#', '...#.', '..##.', '....#', '....#', '#...#', '.###.'],
  '4': ['#...#', '#...#', '#...#', '#...#', '#####', '....#', '....#', '....#', '....#'],
  '5': ['#####', '#....', '#....', '####.', '....#', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '#....', '####.', '#...#', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '....#', '...#.', '..#..', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '#...#', '.###.', '#...#', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '#...#', '.####', '....#', '....#', '#...#', '.###.'],
  '%': SMALL_PERCENT,
  '-': ['.....', '.....', '.....', '.....', '#####', '.....', '.....', '.....', '.....'],
  '+': ['...', '...', '...', '.#.', '###', '.#.', '...', '...', '...'],
}

export function formatMatrixLabel(percent: number | null): string {
  if (percent === null) return '--'
  const rounded = Math.max(0, Math.round(percent))
  if (rounded > 999) return '999+'
  return `${rounded}%`
}

export function digitTone(percent: number | null): AdaptiveColor {
  if (percent === null) return palette.digitMuted
  if (percent >= 85) return palette.digitHigh
  if (percent >= 65) return palette.digitWarn
  return palette.digitNormal
}

export function whisperFillTone(percent: number): AdaptiveColor {
  if (percent >= 85) return palette.dotFillHigh
  if (percent >= 65) return palette.dotFillWarn
  return palette.dotFillNormal
}

/**
 * Builds a centered 2D boolean bitmap mask where the digits fill the matrix heroically
 * and the petite 4×4 % symbol aligns cleanly to the bottom baseline.
 */
export function buildDigitMask(
  percent: number | null,
  cols: number,
  rows: number,
  fontScale: 'sm' | 'md' | 'lg' | 'xl' = 'sm',
): boolean[][] | null {
  if (rows < 5 || cols < 13) return null
  const text = formatMatrixLabel(percent)

  const candidates: Record<string, string[]>[] =
    fontScale === 'xl'
      ? [FONT_5X9, FONT_5X7, FONT_4X7, FONT_4X5, FONT_3X5, { ...FONT_3X5, '%': TINY_PERCENT }]
      : fontScale === 'lg'
        ? [FONT_5X7, FONT_4X7, FONT_4X5, FONT_3X5, { ...FONT_3X5, '%': TINY_PERCENT }]
        : fontScale === 'md'
          ? [FONT_4X7, FONT_4X5, FONT_3X5, { ...FONT_3X5, '%': TINY_PERCENT }]
          : [FONT_4X5, FONT_3X5, { ...FONT_3X5, '%': TINY_PERCENT }]

  let chosen: Record<string, string[]> | null = null
  let totalWidth = 0
  let fontHeight = 0

  for (const font of candidates) {
    const glyphs = Array.from(text, (ch) => font[ch] || font['-'])
    const h = Math.max(...glyphs.map((g) => g.length))
    const w = glyphs.reduce((sum, g) => sum + g[0].length, 0) + Math.max(0, glyphs.length - 1)
    if (h <= rows && w <= cols) {
      chosen = font
      totalWidth = w
      fontHeight = h
      break
    }
  }
  if (!chosen) return null

  const mask: boolean[][] = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false))
  const startRow = Math.floor((rows - fontHeight) / 2)
  let cursorCol = Math.floor((cols - totalWidth) / 2)

  for (const ch of text) {
    const glyph = chosen[ch] || chosen['-']
    const gw = glyph[0].length
    // Align shorter glyphs (like petite 4×4 %) to the bottom baseline of the tall digits.
    const rowOffset = startRow + (fontHeight - glyph.length)
    for (let gr = 0; gr < glyph.length; gr++) {
      for (let gc = 0; gc < gw; gc++) {
        if (glyph[gr][gc] === '#') {
          mask[rowOffset + gr][cursorCol + gc] = true
        }
      }
    }
    cursorCol += gw + 1
  }
  return mask
}

/**
 * Computes the adaptive color for a dot in the circular dot-matrix:
 * - Digit dots stand out boldly as the clear visual focal point
 * - Non-digit dots hold only an ultra-subtle translucent progress tint
 */
export function pixelCellColor(
  percent: number | null,
  col: number,
  row: number,
  cols: number,
  rows: number,
  isDigit = false,
  vivid = false,
): AdaptiveColor {
  if (percent === null) {
    return isDigit ? palette.digitMuted : palette.dotUnknown
  }
  if (isDigit) return digitTone(percent)

  const total = cols * rows
  const clamped = Math.max(0, Math.min(100, percent))
  const filled =
    clamped === 0
      ? 0
      : Math.min(total, Math.max(1, Math.round((clamped / 100) * total)))
  const index = col * rows + (rows - 1 - row)
  if (index >= filled) return palette.dotOff

  if (vivid) return meterTone(percent)
  return whisperFillTone(percent)
}

export function meterTone(percent: number | null): AdaptiveColor {
  if (percent === null) return palette.muted
  if (percent >= 85) return palette.red
  if (percent >= 65) return palette.amber
  return palette.green
}

export function valueTone(percent: number | null): AdaptiveColor {
  if (percent === null) return palette.muted
  if (percent >= 85) return palette.red
  if (percent >= 65) return palette.amber
  return palette.ink
}
