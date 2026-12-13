import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDigitMask, pixelCellColor, palette } from '../theme.ts'

const WIDGET_SPECS = [
  { name: 'small-solo', cols: 15, rows: 9, fontScale: 'md' },
  { name: 'small-dual', cols: 17, rows: 5, fontScale: 'sm' },
  { name: 'medium-solo', cols: 23, rows: 7, fontScale: 'lg' },
  { name: 'medium-two-solo', cols: 15, rows: 7, fontScale: 'md' },
  { name: 'medium-two-dual', cols: 19, rows: 5, fontScale: 'sm' },
  { name: 'large-solo', cols: 21, rows: 11, fontScale: 'xl' },
  { name: 'large-two-solo', cols: 23, rows: 7, fontScale: 'lg' },
  { name: 'large-rows-solo', cols: 29, rows: 5, fontScale: 'sm' },
  { name: 'large-rows-dual', cols: 17, rows: 5, fontScale: 'sm' },
]

test('every circular dot spec renders bold full-height digits with petite % across all edge percentages', () => {
  for (const spec of WIDGET_SPECS) {
    for (const value of [null, 0, 8, 62, 100, 125, 250, 1200]) {
      const mask = buildDigitMask(value, spec.cols, spec.rows, spec.fontScale)
      assert.ok(mask, `${spec.name} must produce a digit mask for ${String(value)}`)
      assert.equal(mask.length, spec.rows)
      assert.equal(mask[0].length, spec.cols)
      const litDigits = mask.flat().filter(Boolean).length
      assert.ok(litDigits >= 6, `${spec.name} should illuminate glyph dots for ${String(value)}`)
    }
  }
})

test('pixelCellColor keeps digits bold and progress tint whisper-soft', () => {
  assert.deepEqual(pixelCellColor(62, 10, 5, 21, 11, true), palette.digitNormal)
  assert.deepEqual(pixelCellColor(71, 10, 5, 21, 11, true), palette.digitWarn)
  assert.deepEqual(pixelCellColor(92, 10, 5, 21, 11, true), palette.digitHigh)
  assert.deepEqual(pixelCellColor(null, 10, 5, 21, 11, true), palette.digitMuted)
  assert.deepEqual(pixelCellColor(null, 0, 0, 21, 11, false), palette.dotUnknown)
  assert.deepEqual(pixelCellColor(62, 0, 10, 21, 11, false), palette.dotFillNormal)
  assert.deepEqual(pixelCellColor(62, 20, 0, 21, 11, false), palette.dotOff)
})
