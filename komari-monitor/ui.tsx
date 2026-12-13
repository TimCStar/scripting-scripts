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

/** Seamless Apple native HIG palette — matches first-party iOS Stocks/Activity widgets. */
export const palette = {
  surface: { light: '#FFFFFF', dark: '#1C1C1E' },
  divider: { light: '#E5E5EA', dark: '#2C2C2E' },
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#6E6E73', dark: '#98989D' },
  muted: { light: '#AEAEB2', dark: '#636366' },
  teal: { light: '#28A745', dark: '#30D158' },
  blue: { light: '#007AFF', dark: '#0A84FF' },
  amber: { light: '#D97706', dark: '#FF9F0A' },
  red: { light: '#DC2626', dark: '#FF453A' },
  canvas: { light: '#F2F2F7', dark: '#000000' },
  card: { light: '#FFFFFF', dark: '#1C1C1E' },
  line: { light: '#E5E5EA', dark: '#2C2C2E' },
  wash: { light: '#F2F2F7', dark: '#2C2C2E' },
  gradient: { light: '#FFFFFF', dark: '#1C1C1E' },
} as const

export function HDivider() {
  return <VStack frame={{ maxWidth: 'infinity', height: 0.5 }} background={palette.divider} />
}

export function VDivider() {
  return <VStack frame={{ width: 0.5, maxHeight: 'infinity' }} background={palette.divider} />
}

export function loadTone(
  value: number | null | undefined,
  normal: AdaptiveColor = palette.ink,
): AdaptiveColor {
  if (value === null || value === undefined) return palette.muted
  if (value >= 90) return palette.red
  if (value >= 75) return palette.amber
  return normal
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
          font={size + 0.5}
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
      spacing={6}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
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
  const font = fontSize ?? (compact ? 9.5 : 12)
  const barColor =
    value !== null && value >= 90
      ? palette.red
      : value !== null && value >= 75
        ? palette.amber
        : palette.blue
  return (
    <VStack
      alignment="leading"
      spacing={compact ? 2.5 : 5}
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
        foregroundStyle={palette.secondary}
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
      spacing={compact ? 0 : 4}
      frame={{ maxWidth: 'infinity' }}
    >
      {!compact ? (
        <Text font={10.5} foregroundStyle={palette.muted} lineLimit={1}>
          {p.name} · 一小时汇总
        </Text>
      ) : null}
      <HStack spacing={4}>
        <Text
          font={fontSize ?? (compact ? 9.5 : 12)}
          fontWeight="medium"
          monospacedDigit
          foregroundStyle={palette.secondary}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          延迟 {latency(p.avg)}
        </Text>
        <Spacer />
        <Text
          font={fontSize ?? (compact ? 9.5 : 12)}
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
  labeled = false,
}: {
  node: Node
  cached?: boolean
  compact?: boolean
  labeled?: boolean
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
  if (labeled) {
    return (
      <HStack spacing={4}>
        <Image
          systemName="circle.fill"
          font={compact ? 6 : 7}
          foregroundStyle={color}
        />
        <Text font={compact ? 10 : 12} fontWeight="medium" foregroundStyle={color} lineLimit={1}>
          {stateLabel[s]}
        </Text>
      </HStack>
    )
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
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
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
          <Text font={10} foregroundStyle={palette.secondary}>
            {label}
          </Text>
          <Text
            font={17}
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
        <Text font={9.5} foregroundStyle={palette.muted}>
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
    <HStack spacing={large ? 16 : 12}>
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
        <StatusBadge node={node} cached={cached} compact={dense} labeled={!dense} />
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
}: {
  title: string
  value: string
  accent?: boolean
  tone?: AdaptiveColor
}) {
  return (
    <VStack
      alignment="leading"
      spacing={3}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
    >
      <Text font={11} foregroundStyle={palette.secondary} lineLimit={1}>
        {title}
      </Text>
      <Text
        font={23}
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
