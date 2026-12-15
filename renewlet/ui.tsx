import { VStack, HStack, Text, Image, SVG, Spacer, useState } from 'scripting'
import {
  readRates,
  displayCategory,
  displayPaymentMethod,
} from './display-data'
import { cnyLabel } from './presentation'
import { readLogo, logoBackground, renderSVG } from './icons'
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

/** Seamless Apple native HIG palette — matches first-party iOS Calendar/Reminders widgets. */
export const palette = {
  surface: { light: '#FFFFFF', dark: '#1C1C1E' },
  divider: { light: '#E5E5EA', dark: '#2C2C2E' },
  ink: { light: '#1C1C1E', dark: '#F5F5F7' },
  secondary: { light: '#6E6E73', dark: '#98989D' },
  muted: { light: '#AEAEB2', dark: '#636366' },
  accent: { light: '#4F46E5', dark: '#818CF8' },
  accentSoft: { light: '#F3F4FA', dark: '#262730' },
  green: { light: '#28A745', dark: '#30D158' },
  amber: { light: '#D97706', dark: '#FF9F0A' },
  red: { light: '#DC2626', dark: '#FF453A' },
  wash: { light: '#F2F2F7', dark: '#2C2C2E' },
  card: { light: '#FFFFFF', dark: '#1C1C1E' },
  gradient: { light: '#FFFFFF', dark: '#1C1C1E' },
} as const

export function tone(d: Due | null): AdaptiveColor {
  return d && d.days < 0
    ? palette.red
    : d && d.days <= 3
      ? palette.amber
      : palette.accent
}

export function HDivider() {
  return <VStack frame={{ maxWidth: 'infinity', height: 0.5 }} background={palette.divider} />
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
  size = 32,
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
  const radius = Math.round(size * 0.25)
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
            code={renderSVG(logo.svg)}
            resizable
            renderingMode="original"
            widgetAccentedRenderingMode="fullColor"
            scaleToFit
            frame={{ width: size - 4, height: size - 4 }}
          />
        ) : (
          <Image
            image={logo.image}
            resizable
            renderingMode="original"
            widgetAccentedRenderingMode="fullColor"
            scaleToFit
            frame={{ width: size - 4, height: size - 4 }}
          />
        )}
      </VStack>
    )
  }
  return (
    <Text
      onAppear={onAppear}
      font={Math.round(size * 0.44)}
      fontWeight="semibold"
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
      {demo ? '演示 · ' : snapshot.cached ? '旧快照 · ' : ''}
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
      font={compact ? 8.5 : 10.5}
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
      spacing={dense ? 9 : 12}
      padding={{ vertical: dense ? 0 : 6 }}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
    >
      {widget ? (
        <WidgetIcon s={s} size={iconSize || 26} />
      ) : (
        <SubscriptionIcon s={s} size={dense ? 28 : 40} />
      )}
      <VStack
        alignment="leading"
        spacing={dense ? 2 : 3}
        frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      >
        <Text
          font={dense ? 12.5 : 15.5}
          fontWeight="semibold"
          foregroundStyle={palette.ink}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {s.name}
        </Text>
        <HStack spacing={4} alignment="firstTextBaseline">
          <Text
            font={dense ? 9.5 : 11.5}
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
            <Text
              font={9.5}
              fontWeight="semibold"
              foregroundStyle={tone(d)}
              lineLimit={1}
            >
              {dueLabel(d)}
            </Text>
          ) : null}
        </HStack>
        {((!dense && s.paymentMethod) || (metadata && metaText)) ? (
          <Text
            font={dense ? 9 : 11}
            foregroundStyle={palette.muted}
            lineLimit={1}
          >
            {metaText}
          </Text>
        ) : null}
      </VStack>
      <VStack alignment="trailing" spacing={dense ? 1 : 3}>
        <SubscriptionPrice
          s={s}
          font={dense ? 12 : 14.5}
          compact={dense}
          alignment="trailing"
        />
        {!dense && d ? (
          <Text
            font={11.5}
            fontWeight="semibold"
            foregroundStyle={tone(d)}
            lineLimit={1}
          >
            {dueLabel(d)}
          </Text>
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
      spacing={3}
      frame={{ maxWidth: 'infinity', alignment: 'leading' }}
    >
      <Text
        font={28}
        fontWeight="bold"
        foregroundStyle={tint || palette.ink}
        monospacedDigit
      >
        {value}
      </Text>
      <Text font={11.5} foregroundStyle={palette.secondary}>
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
    <VStack alignment="leading" spacing={14} padding={{ vertical: 6 }}>
      <HStack spacing={6}>
        <Image
          systemName="calendar.badge.clock"
          font={13}
          foregroundStyle={palette.accent}
        />
        <Text font={13} fontWeight="semibold" foregroundStyle={palette.accent}>
          订阅概览
        </Text>
        <Spacer />
        <Note snapshot={snapshot} demo={config.mode === 'demo'} />
      </HStack>
      <HStack spacing={16}>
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
      <HDivider />
      <VStack
        alignment="leading"
        spacing={3}
        frame={{ maxWidth: 'infinity', alignment: 'leading' }}
      >
        <Text font={11} foregroundStyle={palette.secondary}>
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
        <Text font={10.5} foregroundStyle={palette.muted}>
          分币种 · 分摊前 · 含试用与权益期参考价
        </Text>
      </VStack>
      {snapshot.notice ? (
        <Text
          font={11.5}
          foregroundStyle={snapshot.cached && config.mode !== 'demo' ? palette.amber : palette.muted}
        >
          {snapshot.notice}
        </Text>
      ) : null}
    </VStack>
  )
}
