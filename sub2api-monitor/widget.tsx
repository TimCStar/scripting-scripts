import { Widget, VStack, HStack, Text, Spacer, Button, Image, Link, Script, fetch } from 'scripting'
import { makeDemo, selectWidgetIDs, widgetLayout, type AccountView, type Window, type Config, type Layout } from './model'
import { displayName, windowDollars, visibleWindows, countdown, updateFooter, todayUsage, todayCompact, snapshotNote, oldestSuccessfulRead, shortTime } from './display'
import { ProviderIcon, preloadProviderIcons, type ProviderImages } from './provider-icons'
import { refreshMonitor } from './refresh'
import { readConfig, readCache, freshHandoff, identity } from './state'
import { RefreshMonitorIntent } from './app_intents'
import { palette, buildDigitMask, pixelCellColor } from './theme'

const WIDGET_DEADLINE_MS = 9000

type GridSpec = { cols: number; rows: number; dotSize: number; gapX: number; gapY: number; fontScale: 'sm' | 'md' | 'lg' | 'xl' }
type MeterType = {
  label: number
  detail: number
  clock: number
  gap: number
  note: number
  grid: GridSpec
  inlineDollars?: boolean
  hideDollars?: boolean
}

/**
 * Dynamically solves circular dot size, column count, and horizontal spacing from the
 * real iOS Widget.displaySize so the dot matrix fills 100% edge-to-edge on every iPhone
 * (SE / Mini / Standard / Pro Max) without ever overflowing or leaving side margins.
 */
export function solveDotGrid(
  availW: number,
  availH: number,
  rows: number,
  minCols: number,
  fontScale: 'sm' | 'md' | 'lg' | 'xl',
  gapRatio = 0.36,
): GridSpec {
  const safeW = Math.max(80, availW - 2)
  const safeH = Math.max(22, availH)
  const maxDotFromH = safeH / (rows + (rows - 1) * gapRatio)
  const maxDotFromW = safeW / (minCols + (minCols - 1) * gapRatio)
  const dotSize = Math.max(2.6, Math.floor(Math.min(maxDotFromH, maxDotFromW) * 10) / 10)
  const gapY = Math.max(1.2, Math.floor(dotSize * gapRatio * 10) / 10)
  const cols = Math.max(minCols, Math.floor((safeW + gapY) / (dotSize + gapY)))
  const rawGapX = cols > 1 ? (safeW - cols * dotSize) / (cols - 1) : gapY
  const gapX = Math.max(1.2, Math.floor(rawGapX * 10) / 10)
  return { cols, rows, dotSize, gapX, gapY, fontScale }
}

function HDivider() {
  return <VStack frame={{ maxWidth: 'infinity', height: 0.5 }} background={palette.divider} />
}

function VDivider() {
  return <VStack frame={{ width: 0.5, maxHeight: 'infinity' }} background={palette.divider} />
}

function RefreshButton({ accountIDs, configIdentity, parameter, family, size = 11.5 }: {
  accountIDs: number[]
  configIdentity: string
  parameter: string
  family: string
  size?: number
}) {
  return (
    <Button
      buttonStyle="plain"
      intent={RefreshMonitorIntent({ accountIDs, identity: configIdentity, parameter, family })}
    >
      <Image
        systemName="arrow.clockwise"
        font={size}
        foregroundStyle={palette.secondary}
        frame={{ width: 20, height: 20 }}
      />
    </Button>
  )
}

/**
 * High-density circular micro-dot matrix: renders true 1:1 circular LED dots where
 * the illuminated percentage digits take undisputed visual focus over an ultra-subtle
 * translucent progress tint.
 */
export function PixelMatrix({
  percent,
  spec,
  showDigits = true,
}: {
  percent: number | null
  spec: GridSpec
  showDigits?: boolean
}) {
  const rowIndices = Array.from({ length: spec.rows }, (_, r) => r)
  const colIndices = Array.from({ length: spec.cols }, (_, c) => c)
  const mask = showDigits ? buildDigitMask(percent, spec.cols, spec.rows, spec.fontScale) : null
  const radius = spec.dotSize / 2
  return (
    <VStack spacing={spec.gapY} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
      {rowIndices.map((r) => (
        <HStack key={String(r)} spacing={spec.gapX} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
          {colIndices.map((c) => (
            <VStack
              key={String(c)}
              frame={{ width: spec.dotSize, height: spec.dotSize }}
              background={pixelCellColor(percent, c, r, spec.cols, spec.rows, !!mask?.[r]?.[c])}
              clipShape={{ type: 'rect', cornerRadius: radius }}
            />
          ))}
        </HStack>
      ))}
    </VStack>
  )
}

function WindowReading({ window: w, config: c, type: t, account, now }: {
  window: Window
  config: Config
  type: MeterType
  account: AccountView
  now: number
}) {
  const note = snapshotNote(account, w, now)
  const showDollars = !t.hideDollars && w.label === '7d'

  return (
    <VStack alignment="leading" spacing={t.gap} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack alignment="firstTextBaseline" spacing={4}>
        <Text font={t.label} fontWeight="semibold" foregroundStyle={palette.secondary} lineLimit={1}>
          {w.label}
        </Text>
        {showDollars && t.inlineDollars ? (
          <Text font={t.detail} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.72}>
            {windowDollars(w, c, now)}
          </Text>
        ) : null}
        {note ? (
          <Text font={t.note} fontWeight="medium" foregroundStyle={palette.amber} lineLimit={1}>
            {note}
          </Text>
        ) : null}
        <Spacer />
        <HStack spacing={2}>
          <Image systemName="clock" font={t.clock} foregroundStyle={palette.muted} />
          <Text font={t.detail} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.78}>
            {countdown(w.resetsAt, now)}
          </Text>
        </HStack>
      </HStack>

      <PixelMatrix percent={w.percent} spec={t.grid} />

      {showDollars && !t.inlineDollars ? (
        <HStack spacing={4}>
          <Text font={t.detail} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.72}>
            {windowDollars(w, c, now)}
          </Text>
          <Spacer />
        </HStack>
      ) : null}
    </VStack>
  )
}

function SingleWindow({ window, config, mode, account, now, area }: {
  window: Window
  config: Config
  mode: Layout
  account: AccountView
  now: number
  area: { width: number; height: number }
}) {
  const type: MeterType =
    mode === 'largeOne'
      ? {
          label: 13.5, detail: 12, clock: 10.5, gap: 6, note: 11, inlineDollars: true,
          grid: solveDotGrid(area.width, area.height - 24, 11, 19, 'xl'),
        }
      : mode === 'largeTwo'
        ? {
            label: 11.5, detail: 10, clock: 9, gap: 4, note: 9.5, inlineDollars: true,
            grid: solveDotGrid(area.width, area.height - 20, 7, 17, 'lg'),
          }
        : mode === 'largeRows'
          ? {
              label: 10, detail: 8.5, clock: 7.5, gap: 2.5, note: 8.5, inlineDollars: true,
              grid: solveDotGrid(area.width, area.height - 13, 5, 17, 'sm'),
            }
          : mode === 'mediumOne'
            ? {
                label: 11.5, detail: 10, clock: 9, gap: 4, note: 9.5, inlineDollars: true,
                grid: solveDotGrid(area.width, area.height - 20, 7, 17, 'lg'),
              }
            : mode === 'mediumTwo'
              ? {
                  label: 10, detail: 8.5, clock: 7.5, gap: 3, note: 8.5, inlineDollars: true,
                  grid: solveDotGrid(area.width, area.height - 18, 7, 15, 'md'),
                }
              : {
                  label: 10, detail: 8.5, clock: 7.5, gap: 3.5, note: 8.5, inlineDollars: true,
                  grid: solveDotGrid(area.width, area.height - 18, 9, 15, 'md'),
                }
  return (
    <VStack alignment="leading" spacing={0} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <WindowReading account={account} window={window} config={config} type={type} now={now} />
    </VStack>
  )
}

function DualWindows({ windows, config, mode, account, now, area }: {
  windows: Window[]
  config: Config
  mode: Layout
  account: AccountView
  now: number
  area: { width: number; height: number }
}) {
  const compact = mode === 'small' || mode === 'mediumTwo'
  const dense = mode === 'largeRows'
  const sideGap = dense ? 10 : 12
  const halfW = (area.width - sideGap) / 2
  const type: MeterType =
    mode === 'largeOne'
      ? {
          label: 12.5, detail: 11, clock: 9.5, gap: 5, note: 10, inlineDollars: true,
          grid: solveDotGrid(area.width, (area.height - 22) / 2 - 22, 7, 17, 'lg'),
        }
      : compact
        ? {
            label: 9.5, detail: 8, clock: 7, gap: 2, note: 8, hideDollars: true,
            grid: solveDotGrid(area.width, (area.height - 4) / 2 - 12, 5, 15, 'sm', 0.34),
          }
        : dense
          ? {
              label: 9.5, detail: 8, clock: 7.5, gap: 2, note: 8, inlineDollars: true,
              grid: solveDotGrid(halfW, area.height - 13, 5, 15, 'sm', 0.34),
            }
          : mode === 'mediumOne'
            ? {
                label: 10.5, detail: 9, clock: 8, gap: 3.5, note: 9, inlineDollars: true,
                grid: solveDotGrid(halfW, area.height - 18, 7, 15, 'md'),
              }
            : {
                label: 10.5, detail: 9, clock: 8, gap: 3.5, note: 9, inlineDollars: true,
                grid: solveDotGrid(halfW, area.height - 18, 7, 15, 'md'),
              }

  if (mode === 'largeOne') {
    return (
      <VStack spacing={10} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
        {windows.map((w, i) => (
          <VStack key={String(i)} alignment="leading" spacing={10} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
            {i > 0 ? <HDivider /> : null}
            <WindowReading account={account} window={w} config={config} type={type} now={now} />
          </VStack>
        ))}
      </VStack>
    )
  }

  if (compact) {
    return (
      <VStack spacing={mode === 'small' ? 5 : 4} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
        {windows.map((w, i) => (
          <WindowReading account={account} key={String(i)} window={w} config={config} type={type} now={now} />
        ))}
      </VStack>
    )
  }

  return (
    <HStack alignment="top" spacing={sideGap} frame={{ maxWidth: 'infinity' }}>
      {windows.map((w, i) => (
        <WindowReading account={account} key={String(i)} window={w} config={config} type={type} now={now} />
      ))}
    </HStack>
  )
}

function AccountSection({ account: a, config: c, mode, images, now, area, trailingInset = 0 }: {
  account: AccountView
  config: Config
  mode: Layout
  images: ProviderImages
  now: number
  area: { width: number; height: number }
  trailingInset?: number
}) {
  const windows = visibleWindows(a, c)
  const solo = windows.length === 1
  const big = mode === 'largeOne'
  const dense = mode === 'largeRows'
  const compact = mode === 'small' || mode === 'mediumTwo'
  const roomy = big || mode === 'largeTwo' || mode === 'mediumOne'
  const status = a.error ? '连接异常' : a.requestErrors?.length ? '部分失败' : a.status !== 'active' && a.status !== '未知' ? '账号异常' : ''
  const statusColor = a.error || (a.status !== 'active' && a.status !== '未知') ? palette.red : palette.amber
  const credits = a.resetCredits
  const showReset = roomy && a.provider === 'openai' && !!credits

  // Reserve real iOS PingFang SC chrome height inside this section so meters fill the exact remaining box.
  const headerH = big ? (credits && credits.available !== null ? 40 : 27) : dense ? 16 : mode === 'largeTwo' ? 21 : mode === 'mediumOne' ? 21 : 18
  const footerH = big ? 26 : mode === 'largeTwo' ? 16 : mode === 'mediumTwo' ? 13 : 0
  const gapsH = big ? 20 : dense ? 3 : mode === 'largeTwo' ? 8 : mode === 'mediumTwo' ? 7 : 5
  const meterArea = { width: area.width, height: Math.max(30, area.height - headerH - footerH - gapsH) }

  const resetLink = showReset ? (
    <Link url={Script.createRunSingleURLScheme(Script.name, { action: 'reset', accountID: String(a.id) })}>
      <Text font={big ? 12.5 : 11} fontWeight="medium" foregroundStyle={palette.accent}>
        重置 ›
      </Text>
    </Link>
  ) : null

  const meters = solo ? (
    <SingleWindow account={a} window={windows[0]} config={c} mode={mode} now={now} area={meterArea} />
  ) : windows.length ? (
    <DualWindows account={a} windows={windows} config={c} mode={mode} now={now} area={meterArea} />
  ) : (
    <Text font={big ? 14 : 11} foregroundStyle={palette.muted} lineLimit={2}>
      {a.error ? '暂时无法读取额度' : '暂无额度快照'}
    </Text>
  )

  return (
    <VStack
      alignment="leading"
      spacing={big ? 7 : dense ? 2.5 : mode === 'largeTwo' ? 4 : 3.5}
      frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
    >
      <HStack spacing={big ? 9 : dense ? 6 : 7} padding={{ trailing: trailingInset }}>
        <ProviderIcon images={images} provider={a.provider} size={big ? 25 : dense ? 15 : mode === 'largeTwo' ? 19 : mode === 'mediumOne' ? 19 : 16} />
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <HStack spacing={5}>
            <Text
              font={big ? 17.5 : dense ? 12 : mode === 'largeTwo' ? 14.5 : mode === 'mediumOne' ? 14.5 : 12.5}
              fontWeight="semibold"
              foregroundStyle={palette.ink}
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {displayName(a, c.displayNames)}
            </Text>
            {status ? (
              <Text font={compact || dense ? 9 : 10} fontWeight="medium" foregroundStyle={statusColor} lineLimit={1}>
                {compact || dense ? '异常' : status}
              </Text>
            ) : null}
            <Spacer />
            {dense ? (
              <Text font={9.5} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                {todayCompact(a, now)}
              </Text>
            ) : resetLink}
          </HStack>
          {big && credits && credits.available !== null ? (
            <Text font={11} foregroundStyle={palette.secondary} lineLimit={1}>
              重置券 {credits.available} 次 · 缓存
            </Text>
          ) : null}
        </VStack>
      </HStack>

      {big ? <HDivider /> : null}

      <VStack alignment="leading" frame={{ maxWidth: 'infinity', alignment: 'topLeading' }}>
        {meters}
      </VStack>

      <Spacer />

      {mode === 'mediumTwo' ? (
        <Text font={9} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
          {todayCompact(a, now)}
        </Text>
      ) : mode === 'largeTwo' ? (
        <HStack spacing={6}>
          <Text font={10.5} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {todayUsage(a, c, now)}
          </Text>
          <Spacer />
          {credits && credits.available !== null ? (
            <Text font={10} foregroundStyle={palette.muted} lineLimit={1}>
              重置券 {credits.available} 次
            </Text>
          ) : null}
        </HStack>
      ) : big ? (
        <VStack alignment="leading" spacing={7} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <HDivider />
          <HStack spacing={8}>
            <Text font={12} fontWeight="medium" foregroundStyle={palette.ink} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
              {todayUsage(a, c, now)}
            </Text>
            <Spacer />
          </HStack>
        </VStack>
      ) : null}
    </VStack>
  )
}

export function WidgetView({
  accounts,
  config,
  rootIdentity,
  notice,
  family,
  displaySize,
  parameter,
  images,
  now,
}: {
  accounts: AccountView[]
  config: Config
  rootIdentity: string
  notice: string
  family: string
  displaySize: { width: number; height: number }
  parameter: string
  images: ProviderImages
  now: number
}) {
  const small = family === 'systemSmall'
  const large = family === 'systemLarge'
  const layout = widgetLayout(family, accounts.length)
  const showTopBar = (layout === 'largeTwo' || layout === 'largeRows') && accounts.length > 0
  const isWarning = !!notice && !config.demo
  const padX = small ? 12 : large ? 15 : 14
  const padY = large ? 12 : 10
  const rootGap = large ? 6 : 4
  const innerW = Math.max(110, displaySize.width - padX * 2)
  const innerH = Math.max(110, displaySize.height - padY * 2)
  const topBarH = showTopBar ? 26 : 0
  const globalFooterH = accounts.length > 0 ? 15 : 0
  const stackGaps = (showTopBar ? rootGap : 0) + (accounts.length > 0 ? rootGap : 0)
  const bodyH = Math.max(80, innerH - topBarH - globalFooterH - stackGaps)
  const mediumHalfW = Math.max(96, (innerW - 23) / 2)
  const largeRowGap = layout === 'largeRows' ? 4 : 7
  const multiRowH = accounts.length > 0 ? (bodyH - (accounts.length - 1) * (largeRowGap * 2 + 1)) / accounts.length : bodyH

  const refreshControl = accounts.length ? (
    <RefreshButton
      accountIDs={config.accountIDs}
      configIdentity={rootIdentity}
      parameter={parameter}
      family={family}
      size={small ? 11 : 11.5}
    />
  ) : null

  return (
    <VStack spacing={0} frame={displaySize} widgetBackground={palette.surface}>
      <VStack
        padding={{ horizontal: padX, vertical: padY }}
        frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
      >
        <VStack
          overlay={!showTopBar && refreshControl ? { alignment: 'topTrailing', content: refreshControl } : undefined}
          alignment="leading"
          spacing={rootGap}
          frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
        >
          {showTopBar ? (
            <VStack alignment="leading" spacing={5} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
              <HStack spacing={6}>
                <Text font={11.5} fontWeight="semibold" foregroundStyle={palette.secondary} lineLimit={1}>
                  Sub2API
                </Text>
                {isWarning ? (
                  <Text font={10} foregroundStyle={palette.amber} lineLimit={1} minScaleFactor={0.8}>
                    · {notice}
                  </Text>
                ) : null}
                <Spacer />
                {refreshControl}
              </HStack>
              <HDivider />
            </VStack>
          ) : null}

          {accounts.length === 0 ? (
            <VStack
              alignment="leading"
              spacing={6}
              frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}
            >
              <Text font={16} fontWeight="semibold" foregroundStyle={palette.ink}>
                连接你的用量
              </Text>
              <Text font={12} foregroundStyle={palette.secondary} lineLimit={3}>
                {notice || '打开脚本，配置服务器与账号。'}
              </Text>
            </VStack>
          ) : layout === 'mediumOne' ? (
            <AccountSection images={images} account={accounts[0]} config={config} mode="mediumOne" now={now} area={{ width: innerW, height: bodyH }} trailingInset={24} />
          ) : layout === 'small' ? (
            <AccountSection images={images} account={accounts[0]} config={config} mode="small" now={now} area={{ width: innerW, height: bodyH }} trailingInset={20} />
          ) : layout === 'mediumTwo' ? (
            <HStack alignment="top" spacing={11} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              <AccountSection images={images} account={accounts[0]} config={config} mode="mediumTwo" now={now} area={{ width: mediumHalfW, height: bodyH }} />
              <VDivider />
              <AccountSection images={images} account={accounts[1]} config={config} mode="mediumTwo" now={now} area={{ width: mediumHalfW, height: bodyH }} trailingInset={20} />
            </HStack>
          ) : layout === 'largeOne' ? (
            <AccountSection images={images} account={accounts[0]} config={config} mode="largeOne" now={now} area={{ width: innerW, height: bodyH }} trailingInset={24} />
          ) : (
            <VStack spacing={largeRowGap} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              {accounts.map((a, index) => (
                <VStack
                  key={String(a.id)}
                  alignment="leading"
                  spacing={largeRowGap}
                  frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
                >
                  {index > 0 ? <HDivider /> : null}
                  <AccountSection images={images} account={a} config={config} mode={layout} now={now} area={{ width: innerW, height: multiRowH }} />
                </VStack>
              ))}
            </VStack>
          )}

          {accounts.length > 0 ? (
            <HStack spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
              {layout === 'small' ? (
                <>
                  <Text
                    font={9}
                    foregroundStyle={isWarning ? palette.amber : palette.secondary}
                    monospacedDigit
                    lineLimit={1}
                    minScaleFactor={0.7}
                  >
                    {isWarning ? notice : todayCompact(accounts[0], now)}
                  </Text>
                  <Spacer />
                  <Text font={9} foregroundStyle={palette.muted} monospacedDigit lineLimit={1}>
                    {config.demo ? '演示' : shortTime(oldestSuccessfulRead(accounts))}
                  </Text>
                </>
              ) : layout === 'mediumOne' ? (
                <>
                  <Text font={10} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                    {todayUsage(accounts[0], config, now)}
                  </Text>
                  <Spacer />
                  {isWarning ? (
                    <Text font={9.5} foregroundStyle={palette.amber} lineLimit={1} minScaleFactor={0.75}>
                      {notice}
                    </Text>
                  ) : null}
                  <Text font={9.5} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
                    {config.demo ? `演示 · ${shortTime(oldestSuccessfulRead(accounts))}` : updateFooter(accounts)}
                  </Text>
                </>
              ) : (
                <>
                  <Text font={9.5} foregroundStyle={isWarning ? palette.amber : palette.muted} lineLimit={1} minScaleFactor={0.75}>
                    {isWarning ? notice : config.demo ? '演示数据' : `共 ${accounts.length} 个账号`}
                  </Text>
                  <Spacer />
                  <Text font={9.5} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
                    {updateFooter(accounts)}
                  </Text>
                </>
              )}
            </HStack>
          ) : null}
        </VStack>
      </VStack>
    </VStack>
  )
}

async function run() {
  const artwork = preloadProviderIcons()
  const rootConfig = readConfig()
  let config = rootConfig, notice = '', accounts: AccountView[] = [], syncFailed = false
  let now = Date.now()

  // Parameter IDs determine both selection and adaptive density, never credentials.
  try {
    config = { ...rootConfig, accountIDs: selectWidgetIDs(rootConfig, Widget.parameter, Widget.family) }
  } catch (e) {
    notice = e instanceof Error ? e.message : '参数无效'
  }

  if (config.demo && !notice) {
    const demo = makeDemo(now)
    accounts = config.accountIDs.map((id) => demo.find((a) => a.id === id)).filter((a): a is AccountView => !!a)
    notice = '演示 · 虚构数据'
  } else if (!notice) {
    const cache = readCache(rootConfig)
    const cachedAccounts = config.accountIDs.map((id) => cache?.accounts.find((x) => x.id === id)).filter((a): a is AccountView => !!a)
    accounts = cachedAccounts

    // Skip redundant double-fetch right after an App Intent or Settings Save completed a clean read.
    const handoff = freshHandoff(cache, config.accountIDs, now, 10_000)
    if (handoff) {
      accounts = handoff
    } else {
      const controller = typeof AbortController === 'function' ? new AbortController() : undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const outcome = await Promise.race([
          refreshMonitor(
            { accountIDs: config.accountIDs, identity: identity(rootConfig) },
            fetch,
            { source: 'widget', timeoutSeconds: 7, retryTransient: true, signal: controller?.signal },
          ),
          new Promise<{ status: 'timeout'; notice: string }>((resolve) => {
            timer = setTimeout(() => {
              controller?.abort()
              resolve({ status: 'timeout', notice: cachedAccounts.some((a) => !!a.fetchedAt) ? '同步超时 · 旧快照' : '同步超时 · 暂无可用数据' })
            }, WIDGET_DEADLINE_MS)
          }),
        ])
        if (outcome.status === 'timeout') {
          syncFailed = true
          notice = outcome.notice
        } else if (outcome.status === 'discarded' || outcome.status === 'ignored') {
          accounts = []
          notice = outcome.notice
        } else {
          if (outcome.accounts) accounts = outcome.accounts
          notice = outcome.notice
          if (outcome.status !== 'ok') syncFailed = true
          if (accounts.some((a) => a.error)) notice = notice || '部分数据未更新'
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer)
      }
    }
  }

  now = Date.now()
  const nextMinutes = syncFailed ? Math.min(config.refreshMinutes, 5) : config.refreshMinutes
  Widget.present(
    <WidgetView
      accounts={accounts}
      config={config}
      rootIdentity={identity(rootConfig)}
      notice={notice}
      family={Widget.family}
      displaySize={Widget.displaySize}
      parameter={Widget.parameter || ''}
      images={artwork.images}
      now={now}
    />,
    { policy: 'after', date: new Date(now + nextMinutes * 60_000) },
  )
}
run()
