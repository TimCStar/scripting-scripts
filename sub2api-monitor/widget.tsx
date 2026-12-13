import { Widget, VStack, HStack, Text, Spacer, Button, Image, Link, Script, fetch } from 'scripting'
import { makeDemo, selectWidgetIDs, widgetLayout, type AccountView, type Window, type Config, type Layout } from './model'
import { displayName, windowDollars, visibleWindows, countdown, updateFooter, todayUsage, todayCompact, snapshotNote, oldestSuccessfulRead, shortTime } from './display'
import { ProviderIcon, preloadProviderIcons, type ProviderImages } from './provider-icons'
import { refreshMonitor } from './refresh'
import { readConfig, readCache, freshHandoff, identity } from './state'
import { RefreshMonitorIntent } from './app_intents'
import { palette, buildDigitMask, pixelCellColor } from './theme'

const WIDGET_DEADLINE_MS = 9000

type GridSpec = { cols: number; rows: number; dotSize: number; gap: number; fontScale: 'sm' | 'md' | 'lg' | 'xl' }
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
    <VStack spacing={spec.gap} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
      {rowIndices.map((r) => (
        <HStack key={String(r)} spacing={spec.gap} frame={{ maxWidth: 'infinity', alignment: 'center' }}>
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

function SingleWindow({ window, config, mode, account, now }: { window: Window; config: Config; mode: Layout; account: AccountView; now: number }) {
  const type: MeterType =
    mode === 'largeOne'
      ? { label: 13.5, detail: 12, clock: 10.5, gap: 10, note: 11, inlineDollars: true, grid: { cols: 21, rows: 11, dotSize: 9.8, gap: 4.4, fontScale: 'xl' } }
      : mode === 'largeTwo'
        ? { label: 12, detail: 10.5, clock: 9.5, gap: 5.5, note: 9.5, inlineDollars: true, grid: { cols: 23, rows: 7, dotSize: 7.6, gap: 3.6, fontScale: 'lg' } }
        : mode === 'largeRows'
          ? { label: 10.5, detail: 9, clock: 8, gap: 3, note: 8.5, inlineDollars: true, grid: { cols: 29, rows: 5, dotSize: 5.2, gap: 3.0, fontScale: 'sm' } }
          : mode === 'mediumOne'
            ? { label: 12, detail: 10.5, clock: 9.5, gap: 5, note: 9.5, inlineDollars: true, grid: { cols: 23, rows: 7, dotSize: 8.2, gap: 3.8, fontScale: 'lg' } }
            : mode === 'mediumTwo'
              ? { label: 10.5, detail: 9, clock: 8, gap: 3.5, note: 8.5, grid: { cols: 15, rows: 7, dotSize: 6.4, gap: 3.0, fontScale: 'md' } }
              : { label: 10.5, detail: 9, clock: 8, gap: 4.5, note: 8.5, inlineDollars: true, grid: { cols: 15, rows: 9, dotSize: 5.6, gap: 2.8, fontScale: 'md' } }
  return (
    <VStack alignment="leading" spacing={0} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <WindowReading account={account} window={window} config={config} type={type} now={now} />
    </VStack>
  )
}

function DualWindows({ windows, config, mode, account, now }: { windows: Window[]; config: Config; mode: Layout; account: AccountView; now: number }) {
  const compact = mode === 'small' || mode === 'mediumTwo'
  const dense = mode === 'largeRows'
  const type: MeterType =
    mode === 'largeOne'
      ? { label: 12.5, detail: 11.5, clock: 10, gap: 6, note: 10, inlineDollars: true, grid: { cols: 23, rows: 7, dotSize: 8.2, gap: 3.8, fontScale: 'lg' } }
      : compact
        ? { label: 9.5, detail: 8.5, clock: 7.5, gap: 2, note: 8, hideDollars: true, grid: { cols: mode === 'small' ? 17 : 19, rows: 5, dotSize: mode === 'small' ? 4.8 : 4.5, gap: mode === 'small' ? 2.2 : 2.1, fontScale: 'sm' } }
        : dense
          ? { label: 10, detail: 8.5, clock: 7.5, gap: 2.5, note: 8, inlineDollars: true, grid: { cols: 17, rows: 5, dotSize: 4.8, gap: 2.3, fontScale: 'sm' } }
          : mode === 'mediumOne'
            ? { label: 11, detail: 9.5, clock: 8.5, gap: 4, note: 9, inlineDollars: true, grid: { cols: 15, rows: 7, dotSize: 6.4, gap: 3.0, fontScale: 'md' } }
            : { label: 11, detail: 9.5, clock: 8.5, gap: 4, note: 9, inlineDollars: true, grid: { cols: 15, rows: 7, dotSize: 6.2, gap: 2.9, fontScale: 'md' } }

  if (mode === 'largeOne') {
    return (
      <VStack spacing={12} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
        {windows.map((w, i) => (
          <VStack key={String(i)} alignment="leading" spacing={12} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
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
    <HStack alignment="top" spacing={dense ? 10 : 12} frame={{ maxWidth: 'infinity' }}>
      {windows.map((w, i) => (
        <WindowReading account={account} key={String(i)} window={w} config={config} type={type} now={now} />
      ))}
    </HStack>
  )
}

function AccountSection({ account: a, config: c, mode, images, now, trailingInset = 0 }: {
  account: AccountView
  config: Config
  mode: Layout
  images: ProviderImages
  now: number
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

  const resetLink = showReset ? (
    <Link url={Script.createRunSingleURLScheme(Script.name, { action: 'reset', accountID: String(a.id) })}>
      <Text font={big ? 12.5 : 11} fontWeight="medium" foregroundStyle={palette.accent}>
        重置 ›
      </Text>
    </Link>
  ) : null

  const meters = solo ? (
    <SingleWindow account={a} window={windows[0]} config={c} mode={mode} now={now} />
  ) : windows.length ? (
    <DualWindows account={a} windows={windows} config={c} mode={mode} now={now} />
  ) : (
    <Text font={big ? 14 : 11} foregroundStyle={palette.muted} lineLimit={2}>
      {a.error ? '暂时无法读取额度' : '暂无额度快照'}
    </Text>
  )

  return (
    <VStack
      alignment="leading"
      spacing={big ? 12 : dense ? 3.5 : mode === 'largeTwo' ? 6 : 5}
      frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
    >
      <HStack spacing={big ? 9 : dense ? 6 : 7} padding={{ trailing: trailingInset }}>
        <ProviderIcon images={images} provider={a.provider} size={big ? 26 : dense ? 15 : mode === 'largeTwo' ? 20 : mode === 'mediumOne' ? 20 : 17} />
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <HStack spacing={5}>
            <Text
              font={big ? 18 : dense ? 12.5 : mode === 'largeTwo' ? 15 : mode === 'mediumOne' ? 15 : 13}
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

      <VStack alignment="leading" frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}>
        {meters}
      </VStack>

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
        <VStack alignment="leading" spacing={9} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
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
        padding={{ horizontal: small ? 12 : large ? 15 : 14, vertical: large ? 13 : 10 }}
        frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
      >
        <VStack
          overlay={!showTopBar && refreshControl ? { alignment: 'topTrailing', content: refreshControl } : undefined}
          alignment="leading"
          spacing={large ? 8 : 4}
          frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
        >
          {showTopBar ? (
            <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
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
            <AccountSection images={images} account={accounts[0]} config={config} mode="mediumOne" now={now} trailingInset={24} />
          ) : layout === 'small' ? (
            <AccountSection images={images} account={accounts[0]} config={config} mode="small" now={now} trailingInset={20} />
          ) : layout === 'mediumTwo' ? (
            <HStack alignment="top" spacing={11} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              <AccountSection images={images} account={accounts[0]} config={config} mode="mediumTwo" now={now} />
              <VDivider />
              <AccountSection images={images} account={accounts[1]} config={config} mode="mediumTwo" now={now} trailingInset={20} />
            </HStack>
          ) : layout === 'largeOne' ? (
            <AccountSection images={images} account={accounts[0]} config={config} mode="largeOne" now={now} trailingInset={24} />
          ) : (
            <VStack spacing={layout === 'largeRows' ? 6 : 10} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              {accounts.map((a, index) => (
                <VStack
                  key={String(a.id)}
                  alignment="leading"
                  spacing={layout === 'largeRows' ? 6 : 10}
                  frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
                >
                  {index > 0 ? <HDivider /> : null}
                  <AccountSection images={images} account={a} config={config} mode={layout} now={now} />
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
