import {
  VStack,
  HStack,
  Text,
  Image,
  Spacer,
  ProgressView,
  Chart,
  LineChart,
  Button,
} from 'scripting'
import {
  state,
  stateLabel,
  percent,
  speed,
  timeLabel,
  traffic,
  bytes,
  ratio,
  probe,
  latency,
  lossLabel,
  type Snapshot,
  type Node,
  type Sample,
} from './model'

export type AdaptiveColor = { light: string; dark: string }

export const palette = {
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#636366', dark: '#A1A1AA' },
  muted: { light: '#8E8E93', dark: '#7C808E' },
  teal: { light: '#10B981', dark: '#34D399' },
  tealSoft: { light: '#E6F7F1', dark: '#143329' },
  blue: { light: '#007AFF', dark: '#409CFF' },
  blueSoft: { light: '#E8F2FF', dark: '#1B2D47' },
  amber: { light: '#D97706', dark: '#FBBF24' },
  amberSoft: { light: '#FEF3C7', dark: '#3A2B13' },
  red: { light: '#DC2626', dark: '#FF6961' },
  redSoft: { light: '#FEE2E2', dark: '#3D1B20' },
  canvas: { light: '#F2F4F8', dark: '#0E1016' },
  card: { light: '#FFFFFF', dark: '#1E212B' },
  line: { light: '#E5E8F0', dark: '#2A2E3B' },
  wash: { light: '#F2F4F8', dark: '#262A36' },
  chip: { light: '#E8ECF4', dark: '#2B303E' },
  gradient: {
    light: {
      gradient: [
        { color: '#F6F8FC', location: 0 },
        { color: '#ECEFF6', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
    dark: {
      gradient: [
        { color: '#151821', location: 0 },
        { color: '#0D0F16', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
  },
} as const

export function loadTone(
  value: number | null | undefined,
  normal: AdaptiveColor = palette.ink,
): AdaptiveColor {
  if (value === null || value === undefined) return palette.muted
  if (value >= 90) return palette.red
  if (value >= 75) return palette.amber
  return normal
}

export function StatusPill({
  label,
  fg,
  bg,
  font = 9.5,
}: {
  label: string
  fg: AdaptiveColor
  bg: AdaptiveColor
  font?: number
}) {
  return (
    <Text
      font={font}
      fontWeight="semibold"
      foregroundStyle={fg}
      padding={{ horizontal: 6, vertical: 2 }}
      background={bg}
      clipShape={{ type: 'rect', cornerRadius: 6 }}
      lineLimit={1}
      minScaleFactor={0.8}
    >
      {label}
    </Text>
  )
}

export function SiteBrand({
  snapshot,
  size = 12,
}: {
  snapshot: Snapshot
  size?: number
}) {
  const icon = snapshot.site?.icon
    ? UIImage.fromBase64String(snapshot.site.icon)
    : null
  return (
    <HStack spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      {icon ? (
        <Image
          image={icon}
          resizable
          scaleToFit
          frame={{ width: size + 4, height: size + 4 }}
        />
      ) : (
        <Image
          systemName="server.rack"
          font={size + 1}
          foregroundStyle={palette.blue}
        />
      )}
      <Text
        font={size}
        fontWeight="semibold"
        foregroundStyle={palette.ink}
        lineLimit={1}
        minScaleFactor={0.75}
      >
        {snapshot.site?.title || 'Komari 夜航'}
      </Text>
    </HStack>
  )
}

export function ConnectionIssue({
  message,
  busy,
  retry,
}: {
  message: string
  busy: boolean
  retry: () => Promise<void>
}) {
  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={10}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={palette.redSoft}
      clipShape={{ type: 'rect', cornerRadius: 12 }}
    >
      <Text font={13} fontWeight="medium" foregroundStyle={palette.red}>
        {message}
      </Text>
      <Button title={busy ? '重试中…' : '立即重试'} action={retry} />
    </VStack>
  )
}

export function TrafficMeter({
  node,
  compact = false,
  fontSize,
}: {
  node: Node
  compact?: boolean
  fontSize?: number
}) {
  const amount = traffic(node),
    limit =
      node.trafficLimit && node.trafficLimit > 0 ? node.trafficLimit : null,
    value = ratio(amount, limit)
  const font = fontSize ?? (compact ? 9 : 12)
  const barColor =
    value !== null && value >= 90
      ? palette.red
      : value !== null && value >= 75
        ? palette.amber
        : palette.blue
  return (
    <VStack
      alignment="leading"
      spacing={compact ? 2 : 5}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
    >
      <HStack spacing={4}>
        <Text font={font} foregroundStyle={palette.secondary}>
          流量
        </Text>
        <Spacer />
        <Text
          font={font}
          fontWeight="semibold"
          monospacedDigit
          foregroundStyle={
            value !== null && value >= 90
              ? palette.red
              : value !== null && value >= 75
                ? palette.amber
                : palette.ink
          }
          lineLimit={1}
        >
          {limit === null
            ? '0.0%'
            : value === null
              ? '—'
              : `${value.toFixed(1)}%`}
        </Text>
      </HStack>
      <ProgressView
        value={value === null ? 0 : Math.min(value, 100)}
        total={100}
        progressViewStyle="linear"
        tint={barColor}
      />
      <Text
        font={font}
        monospacedDigit
        foregroundStyle={palette.muted}
        lineLimit={1}
        minScaleFactor={0.7}
      >
        {bytes(amount)} / {limit === null ? '∞' : bytes(limit)}
      </Text>
      {!compact ? (
        <Text font={10.5} foregroundStyle={palette.muted} lineLimit={1}>
          {limit
            ? `${node.trafficType} 计量 · 余量 ${bytes(amount === null ? null : Math.max(0, limit - amount))}`
            : '累计上报流量 · 无额度限制'}
        </Text>
      ) : null}
    </VStack>
  )
}

export function ProbeReading({
  node,
  compact = false,
  fontSize,
}: {
  node: Node
  compact?: boolean
  fontSize?: number
}) {
  const p = probe(node)
  return (
    <VStack
      alignment="leading"
      spacing={compact ? 0 : 5}
      frame={{ maxWidth: 'infinity' }}
    >
      {!compact ? (
        <Text font={10.5} foregroundStyle={palette.muted} lineLimit={1}>
          {p.name} · 一小时汇总
        </Text>
      ) : null}
      <HStack spacing={4}>
        <Text
          font={fontSize ?? (compact ? 9 : 12)}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={palette.blue}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          延迟 {latency(p.avg)}
        </Text>
        <Spacer />
        <Text
          font={fontSize ?? (compact ? 9 : 12)}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={
            (p.loss ?? 0) >= 5
              ? palette.red
              : (p.loss ?? 0) > 0
                ? palette.amber
                : palette.teal
          }
          lineLimit={1}
        >
          丢包 {lossLabel(p.loss)}
        </Text>
      </HStack>
    </VStack>
  )
}

export function StatusBadge({
  node,
  cached = false,
  compact = false,
  pill = false,
}: {
  node: Node
  cached?: boolean
  compact?: boolean
  pill?: boolean
}) {
  const s = state(node, cached)
  const color =
    s === 'online'
      ? palette.teal
      : s === 'offline'
        ? palette.red
        : s === 'stale' || s === 'recent'
          ? palette.amber
          : palette.muted
  const soft =
    s === 'online'
      ? palette.tealSoft
      : s === 'offline'
        ? palette.redSoft
        : s === 'stale' || s === 'recent'
          ? palette.amberSoft
          : palette.wash
  if (pill) {
    return <StatusPill label={stateLabel[s]} fg={color} bg={soft} font={compact ? 8.5 : 10} />
  }
  return (
    <HStack spacing={0} frame={{ width: compact ? 8 : 10 }}>
      <Image
        systemName="circle.fill"
        font={compact ? 6.5 : 8}
        foregroundStyle={color}
      />
    </HStack>
  )
}

export function Resource({
  label,
  value,
  detail,
  large = false,
  color = palette.blue,
}: {
  label: string
  value: number | null
  detail?: string
  large?: boolean
  color?: AdaptiveColor
}) {
  const activeColor = loadTone(value, color)
  return (
    <VStack
      alignment="leading"
      spacing={large ? 6 : 3}
      padding={large ? 0 : { horizontal: 9, vertical: 7 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={large ? undefined : palette.wash}
      clipShape={large ? undefined : { type: 'rect', cornerRadius: 10 }}
    >
      {large ? (
        <HStack alignment="firstTextBaseline" spacing={4}>
          <Text font={13} fontWeight="medium" foregroundStyle={palette.secondary}>
            {label}
          </Text>
          <Spacer />
          <Text
            font={22}
            fontWeight="bold"
            monospacedDigit
            foregroundStyle={loadTone(value, palette.ink)}
          >
            {percent(value)}
          </Text>
        </HStack>
      ) : (
        <VStack alignment="leading" spacing={2}>
          <Text font={9.5} foregroundStyle={palette.secondary}>
            {label}
          </Text>
          <Text
            font={16}
            fontWeight="bold"
            monospacedDigit
            foregroundStyle={loadTone(value, palette.ink)}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {percent(value)}
          </Text>
        </VStack>
      )}
      {value === null ? (
        <Text font={9} foregroundStyle={palette.muted}>
          暂无读数
        </Text>
      ) : (
        <ProgressView
          value={Math.min(100, value)}
          total={100}
          progressViewStyle="linear"
          tint={activeColor}
        />
      )}
      {detail ? (
        <Text
          font={10.5}
          foregroundStyle={palette.muted}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {detail}
        </Text>
      ) : null}
    </VStack>
  )
}

export function Resources({
  node,
  large = false,
}: {
  node: Node
  large?: boolean
}) {
  const s = node.status
  return (
    <HStack spacing={large ? 14 : 8}>
      <Resource label="CPU" value={s?.cpu ?? null} large={large} color={palette.blue} />
      <Resource label="内存" value={s?.memory ?? null} large={large} color={palette.teal} />
      <Resource label="磁盘" value={s?.disk ?? null} large={large} color={palette.blue} />
    </HStack>
  )
}

export function Trend({
  history,
  metric = 'cpu',
  height = 32,
  muted = false,
  ceiling = 100,
}: {
  history: Sample[]
  metric?: 'cpu' | 'memory' | 'disk' | 'up' | 'down'
  height?: number
  muted?: boolean
  ceiling?: number
}) {
  // Preserve true timestamps; missing readings split the chart into separate segments.
  const segments: Sample[][] = []
  for (const s of history) {
    if (s[metric] === null) {
      if (segments.at(-1)?.length) segments.push([])
    } else {
      if (!segments.length) segments.push([])
      segments.at(-1)!.push(s)
    }
  }
  const lines = segments.filter((s) => s.length >= 2)
  if (!lines.length) {
    return (
      <Text font={10} foregroundStyle={palette.muted} frame={{ height }}>
        趋势暂无数据
      </Text>
    )
  }
  return (
    <Chart
      chartXAxis="hidden"
      chartYAxis="hidden"
      chartLegend="hidden"
      chartYScale={{
        domain: {
          from: 0,
          to: Math.max(ceiling, ...history.map((s) => s[metric] ?? 0)),
        },
        type: 'linear',
      }}
      frame={{ height }}
    >
      {lines.map((segment, i) => (
        <LineChart
          key={String(i)}
          marks={segment.map((s) => ({
            label: new Date(s.time),
            value: s[metric]!,
            foregroundStyle: muted
              ? palette.muted
              : metric === 'memory' || metric === 'up'
                ? palette.teal
                : palette.blue,
          }))}
        />
      ))}
    </Chart>
  )
}

export function NodeCard({
  node,
  cached = false,
  dense = false,
  trend = true,
}: {
  node: Node
  cached?: boolean
  dense?: boolean
  trend?: boolean
}) {
  const s = node.status
  return (
    <VStack
      alignment="leading"
      spacing={dense ? 5 : 9}
      frame={{ maxWidth: 'infinity' }}
    >
      <HStack spacing={6}>
        <Text
          font={dense ? 13 : 16.5}
          fontWeight="semibold"
          foregroundStyle={palette.ink}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {node.name}
        </Text>
        <Spacer />
        <StatusBadge node={node} cached={cached} compact={dense} pill={!dense} />
      </HStack>
      {!dense ? (
        <Text
          font={11.5}
          foregroundStyle={palette.secondary}
          lineLimit={1}
        >{`${node.region} / ${node.group} · ${node.cores ?? '—'} vCPU`}</Text>
      ) : null}
      {dense ? (
        <Text
          font={9.5}
          foregroundStyle={palette.secondary}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          CPU {percent(s?.cpu ?? null)} · 内存 {percent(s?.memory ?? null)} ·
          磁盘 {percent(s?.disk ?? null)}
        </Text>
      ) : (
        <Resources node={node} />
      )}
      <VStack
        alignment="leading"
        spacing={dense ? 4 : 7}
        frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      >
        <TrafficMeter node={node} compact={dense} />
        <ProbeReading node={node} compact={dense} />
      </VStack>
      {trend ? (
        <Trend
          history={node.history}
          height={dense ? 16 : 24}
          muted={cached || state(node) === 'offline'}
        />
      ) : null}
      <HStack spacing={5}>
        <Image
          systemName="arrow.down"
          font={9.5}
          foregroundStyle={palette.blue}
        />
        <Text
          font={dense ? 9.5 : 11.5}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={palette.ink}
          lineLimit={1}
          minScaleFactor={0.65}
        >
          {speed(s?.down ?? null)}
        </Text>
        <Spacer />
        <Image systemName="arrow.up" font={9.5} foregroundStyle={palette.teal} />
        <Text
          font={dense ? 9.5 : 11.5}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={palette.ink}
          lineLimit={1}
          minScaleFactor={0.65}
        >
          {speed(s?.up ?? null)}
        </Text>
      </HStack>
    </VStack>
  )
}

export function Reading({
  title,
  value,
  accent = false,
  tone,
  card = false,
}: {
  title: string
  value: string
  accent?: boolean
  tone?: AdaptiveColor
  card?: boolean
}) {
  return (
    <VStack
      alignment="leading"
      spacing={4}
      padding={card ? { horizontal: 11, vertical: 9 } : 0}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={card ? palette.wash : undefined}
      clipShape={card ? { type: 'rect', cornerRadius: 12 } : undefined}
    >
      <Text font={11} foregroundStyle={palette.secondary} lineLimit={1}>
        {title}
      </Text>
      <Text
        font={22}
        fontWeight="bold"
        monospacedDigit
        foregroundStyle={tone || (accent ? palette.teal : palette.ink)}
        lineLimit={1}
        minScaleFactor={0.65}
      >
        {value}
      </Text>
    </VStack>
  )
}

export function UpdateNote({
  time,
  cached = false,
  demo = false,
}: {
  time: string
  cached?: boolean
  demo?: boolean
}) {
  return (
    <Text
      font={9.5}
      foregroundStyle={cached && !demo ? palette.amber : palette.muted}
      monospacedDigit
      lineLimit={1}
    >{`${demo ? '演示 · ' : cached ? '旧快照 · ' : ''}${timeLabel(time)} · 采样`}</Text>
  )
}
