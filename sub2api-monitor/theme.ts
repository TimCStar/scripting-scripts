/** Modern Apple Native Card palette shared across widget and app views. */
export type AdaptiveColor = { light: string; dark: string }

export const palette = {
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#636366', dark: '#A1A1AA' },
  muted: { light: '#8E8E93', dark: '#7C7F8A' },
  accent: { light: '#007AFF', dark: '#409CFF' },
  accentSoft: { light: '#E8F2FF', dark: '#1B2D47' },
  green: { light: '#10B981', dark: '#34D399' },
  greenSoft: { light: '#E6F7F1', dark: '#133229' },
  amber: { light: '#D97706', dark: '#FBBF24' },
  amberSoft: { light: '#FEF3C7', dark: '#392A12' },
  red: { light: '#DC2626', dark: '#FF6961' },
  redSoft: { light: '#FEE2E2', dark: '#3D1B1F' },
  card: { light: '#FFFFFF', dark: '#1F222C' },
  surface: { light: '#F2F4F8', dark: '#282C38' },
  iconTile: { light: '#F3F5F9', dark: '#2B303D' },
  chip: { light: '#E9EEF5', dark: '#2A2E3B' },
  background: {
    light: {
      gradient: [
        { color: '#F7F9FC', location: 0 },
        { color: '#EDF1F8', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
    dark: {
      gradient: [
        { color: '#161820', location: 0 },
        { color: '#0E1016', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
  },
} as const

export function meterTone(percent: number | null): AdaptiveColor {
  if (percent === null) return palette.muted
  if (percent >= 85) return palette.red
  if (percent >= 65) return palette.amber
  return palette.green
}

export function statusColors(level: 'ok' | 'warn' | 'error' | 'info'): { fg: AdaptiveColor; bg: AdaptiveColor } {
  if (level === 'error') return { fg: palette.red, bg: palette.redSoft }
  if (level === 'warn') return { fg: palette.amber, bg: palette.amberSoft }
  if (level === 'ok') return { fg: palette.green, bg: palette.greenSoft }
  return { fg: palette.accent, bg: palette.accentSoft }
}
