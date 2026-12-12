import { VStack, HStack, Text, Image, SVG, Spacer, useState } from 'scripting'
import {
  readRates,
  displayCategory,
  displayPaymentMethod,
} from './display-data'
import { cnyLabel } from './presentation'
import { readLogo, logoBackground } from './icons'
import { readConfig, loadLogos } from './state'
import {
  dueFor,
  dueLabel,
  dueTypes,
  cycleLabel,
  priceLabel,
  upcoming,
  totals,
  type Subscription,
  type Snapshot,
  type Config,
  type Due,
} from './model'

export type AdaptiveColor = { light: string; dark: string }

export const palette = {
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#636366', dark: '#A1A1AA' },
  muted: { light: '#8E8E93', dark: '#7C808E' },
  accent: { light: '#4F46E5', dark: '#818CF8' },
  accentSoft: { light: '#EEF0FF', dark: '#232645' },
  green: { light: '#10B981', dark: '#34D399' },
  greenSoft: { light: '#E6F7F1', dark: '#143329' },
  amber: { light: '#D97706', dark: '#FBBF24' },
  amberSoft: { light: '#FEF3C7', dark: '#3A2B13' },
  red: { light: '#DC2626', dark: '#FF6961' },
  redSoft: { light: '#FEE2E2', dark: '#3D1B20' },
  wash: { light: '#F2F4F8', dark: '#262A38' },
  chip: { light: '#E8ECF4', dark: '#2B3040' },
  card: { light: '#FFFFFF', dark: '#1F222E' },
  gradient: {
    light: {
      gradient: [
        { color: '#F8F9FC', location: 0 },
        { color: '#EEF1F8', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
    dark: {
      gradient: [
        { color: '#161822', location: 0 },
        { color: '#0E1018', location: 1 },
      ],
      startPoint: { x: 0, y: 0 },
      endPoint: { x: 1, y: 1 },
    },
  },
} as const

export function tone(d: Due | null): AdaptiveColor {
  return d && d.days < 0
    ? palette.red
    : d && d.days <= 3
      ? palette.amber
      : palette.accent
}

export function toneSoft(d: Due | null): AdaptiveColor {
  return d && d.days < 0
    ? palette.redSoft
    : d && d.days <= 3
      ? palette.amberSoft
      : palette.accentSoft
}

export function BadgePill({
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

export function SubscriptionIcon({
  s,
  size = 38,
}: {
  s: Subscription
  size?: number
}) {
  const [, setVersion] = useState(0)
  const config = readConfig(),
    logo = readLogo(config, s)
  async function appear() {
    if (!s.logo || config.mode === 'demo') return
    await loadLogos(config, [s])
    if (readConfig().revision === config.revision) setVersion((v) => v + 1)
  }
  return <IconContent s={s} size={size} logo={logo} onAppear={appear} />
}

export function WidgetIcon({
  s,
  size = 34,
}: {
  s: Subscription
  size?: number
}) {
  return (
    <IconContent s={s} size={size} logo={readLogo(readConfig(), s, true)} />
  )
}

function IconContent({
  s,
  size,
  logo,
  onAppear,
}: {
  s: Subscription
  size: number
  logo: ReturnType<typeof readLogo>
  onAppear?: () => Promise<void>
}) {
  const radius = Math.round(size * 0.27)
  if (logo) {
    return (
      <VStack
        onAppear={onAppear}
        frame={{ width: size, height: size, alignment: 'center' }}
        background={logoBackground(logo)}
        clipShape={{ type: 'rect', cornerRadius: radius }}
      >
        {'svg' in logo ? (
          <SVG
            code={logo.svg}
            resizable
            renderingMode="original"
            widgetAccentedRenderingMode="fullColor"
            scaleToFit
            frame={{ width: size - 6, height: size - 6 }}
          />
        ) : (
          <Image
            image={logo.image}
            resizable
            renderingMode="original"
            widgetAccentedRenderingMode="fullColor"
            scaleToFit
            frame={{ width: size - 6, height: size - 6 }}
          />
        )}
      </VStack>
    )
  }
  return (
    <Text
      onAppear={onAppear}
      font={Math.round(size * 0.44)}
      fontWeight="bold"
      foregroundStyle={palette.accent}
      frame={{ width: size, height: size, alignment: 'center' }}
      background={palette.accentSoft}
      clipShape={{ type: 'rect', cornerRadius: radius }}
    >
      {Array.from(s.name)[0]?.toUpperCase() || 'R'}
    </Text>
  )
}

export function Note({
  snapshot,
  demo = false,
}: {
  snapshot: Snapshot
  demo?: boolean
}) {
  const time = snapshot.fetchedAt
    ? new Date(snapshot.fetchedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : '未同步'
  return (
    <Text
      font={9.5}
      foregroundStyle={snapshot.cached && !demo ? palette.amber : palette.muted}
      monospacedDigit
      lineLimit={1}
      minScaleFactor={0.75}
    >
      {demo ? '演示 · ' : snapshot.cached ? '旧快照 · ' : '已同步 · '}
      {time}
    </Text>
  )
}

export function SubscriptionPrice({
  s,
  font = 14,
  compact = false,
  alignment = 'leading',
  inline = false,
}: {
  s: Subscription
  font?: number
  compact?: boolean
  alignment?: 'leading' | 'trailing'
  inline?: boolean
}) {
  const converted = cnyLabel(s, readRates(readConfig()))
  const price = (
    <Text
      font={font}
      fontWeight="semibold"
      foregroundStyle={palette.ink}
      monospacedDigit
      lineLimit={1}
      minScaleFactor={0.65}
    >
      {priceLabel(s)}
    </Text>
  )
  const reference = converted ? (
    <Text
      font={compact ? 8.5 : 10}
      foregroundStyle={palette.muted}
      monospacedDigit
      lineLimit={1}
      minScaleFactor={0.65}
    >
      {converted}
    </Text>
  ) : null
  return inline ? (
    <HStack
      spacing={4}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      alignment="firstTextBaseline"
    >
      {price}
      {reference ? <Spacer /> : null}
      {reference}
    </HStack>
  ) : (
    <VStack alignment={alignment} spacing={compact ? 1 : 2}>
      {price}
      {reference}
    </VStack>
  )
}

export function SubscriptionRow({
  s,
  date,
  dense = false,
  widget = false,
  iconSize,
  metadata = false,
}: {
  s: Subscription
  date: string
  dense?: boolean
  widget?: boolean
  iconSize?: number
  metadata?: boolean
}) {
  const d = dueFor(s, date)
  const config = readConfig()
  const metaText = [
    dense ? displayCategory(config, s.category) : '',
    displayPaymentMethod(config, s.paymentMethod),
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <HStack
      spacing={dense ? 8 : 12}
      padding={{ vertical: dense ? 0 : 6 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
    >
      {widget ? (
        <WidgetIcon s={s} size={iconSize || 28} />
      ) : (
        <SubscriptionIcon s={s} size={dense ? 30 : 42} />
      )}
      <VStack
        alignment="leading"
        spacing={dense ? 2 : 4}
        frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      >
        <HStack spacing={4}>
          <Text
            font={dense ? 12.5 : 15.5}
            fontWeight="semibold"
            foregroundStyle={palette.ink}
            lineLimit={1}
            minScaleFactor={0.75}
          >
            {s.pinned ? '★ ' : ''}
            {s.name}
          </Text>
        </HStack>
        <HStack spacing={5} alignment="firstTextBaseline">
          <Text
            font={dense ? 9 : 11.5}
            foregroundStyle={palette.secondary}
            lineLimit={1}
            minScaleFactor={0.8}
          >
            {dense
              ? d
                ? `${d.date.slice(5).replace('-', '/')} · ${dueTypes[d.type]}`
                : cycleLabel(s)
              : `${displayCategory(config, s.category)} · ${cycleLabel(s)}${s.autoRenew ? ' · 自动续订' : ''}`}
          </Text>
          {dense && d ? (
            <BadgePill label={dueLabel(d)} fg={tone(d)} bg={toneSoft(d)} font={8.5} />
          ) : null}
        </HStack>
        {((!dense && s.paymentMethod) || (metadata && metaText)) ? (
          <Text
            font={dense ? 8.5 : 11}
            foregroundStyle={palette.muted}
            lineLimit={1}
          >
            {metaText}
          </Text>
        ) : null}
      </VStack>
      <VStack alignment="trailing" spacing={dense ? 1 : 4}>
        <SubscriptionPrice
          s={s}
          font={dense ? 11.5 : 14.5}
          compact={dense}
          alignment="trailing"
        />
        {!dense && d ? (
          <BadgePill label={dueLabel(d)} fg={tone(d)} bg={toneSoft(d)} font={10} />
        ) : null}
      </VStack>
    </HStack>
  )
}

export function Metric({
  title,
  value,
  tint,
}: {
  title: string
  value: string
  tint?: AdaptiveColor
}) {
  return (
    <VStack
      alignment="leading"
      spacing={4}
      padding={{ horizontal: 11, vertical: 10 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      background={palette.wash}
      clipShape={{ type: 'rect', cornerRadius: 12 }}
    >
      <Text
        font={24}
        fontWeight="bold"
        foregroundStyle={tint || palette.ink}
        monospacedDigit
      >
        {value}
      </Text>
      <Text font={11} foregroundStyle={palette.secondary}>
        {title}
      </Text>
    </VStack>
  )
}

export function Overview({
  snapshot,
  config,
  date,
}: {
  snapshot: Snapshot
  config: Config
  date: string
}) {
  const next = upcoming(snapshot.subscriptions, date, 7),
    overdue = snapshot.subscriptions.filter(
      (s) => (dueFor(s, date)?.days ?? 0) < 0,
    ),
    sums = totals(next)
  return (
    <VStack alignment="leading" spacing={12} padding={{ vertical: 6 }}>
      <HStack spacing={6}>
        <Image
          systemName="calendar.badge.clock"
          font={14}
          foregroundStyle={palette.accent}
        />
        <Text font={13} fontWeight="semibold" foregroundStyle={palette.accent}>
          订阅概览
        </Text>
        <Spacer />
        <Note snapshot={snapshot} demo={config.mode === 'demo'} />
      </HStack>
      <HStack spacing={8}>
        <Metric
          title="全部订阅"
          value={String(snapshot.subscriptions.length)}
        />
        <Metric
          title="未来 7 天"
          value={String(next.length)}
          tint={next.length ? palette.accent : undefined}
        />
        <Metric
          title="逾期待确认"
          value={String(overdue.length)}
          tint={overdue.length ? palette.red : undefined}
        />
      </HStack>
      <VStack
        alignment="leading"
        spacing={4}
        padding={12}
        frame={{ maxWidth: 'infinity', alignment: 'leading' }}
        background={palette.accentSoft}
        clipShape={{ type: 'rect', cornerRadius: 14 }}
      >
        <Text font={10.5} fontWeight="semibold" foregroundStyle={palette.accent}>
          未来 7 天 · 标价合计
        </Text>
        <Text
          font={17}
          fontWeight="bold"
          foregroundStyle={palette.ink}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {sums.length ? sums.join('  ·  ') : '暂无即将到期的账单'}
        </Text>
        <Text font={10} foregroundStyle={palette.secondary}>
          分币种 · 分摊前 · 含试用与权益期参考价
        </Text>
      </VStack>
      {snapshot.notice ? (
        <Text
          font={11.5}
          foregroundStyle={snapshot.cached && config.mode !== 'demo' ? palette.amber : palette.secondary}
        >
          {snapshot.notice}
        </Text>
      ) : null}
    </VStack>
  )
}
