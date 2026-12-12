import { Widget, VStack, HStack, Text, Spacer, ProgressView, Button, Image, Link, Script, fetch } from 'scripting'
import { barPercent, makeDemo, selectWidgetIDs, widgetLayout, type AccountView, type Window, type Config, type Layout } from './model'
import { displayName, windowDollars, visibleWindows, countdown, updateFooter, todayUsage, todayCompact, snapshotNote, oldestSuccessfulRead, shortTime } from './display'
import { ProviderIcon, preloadProviderIcons, type ProviderImages } from './provider-icons'
import { refreshMonitor } from './refresh'
import { readConfig, readCache, freshHandoff, identity } from './state'
import { RefreshMonitorIntent } from './app_intents'
import { palette, meterTone, statusColors, type AdaptiveColor } from './theme'

const WIDGET_DEADLINE_MS = 9000

type MeterType = { label: number; value: number; detail: number; clock: number; gap: number; note: number }

function Pill({ text, fg, bg, font = 9 }: { text: string; fg: AdaptiveColor; bg: AdaptiveColor; font?: number }) {
  return (
    <Text
      font={font}
      fontWeight="semibold"
      foregroundStyle={fg}
      padding={{ horizontal: 5, vertical: 1.5 }}
      background={bg}
      clipShape={{ type: 'rect', cornerRadius: 5 }}
      lineLimit={1}
      minScaleFactor={0.8}
    >
      {text}
    </Text>
  )
}

function LogoBadge({ images, provider, size }: { images: ProviderImages; provider: AccountView['provider']; size: number }) {
  const tile = size + 6
  return (
    <VStack
      frame={{ width: tile, height: tile, alignment: 'center' }}
      background={palette.iconTile}
      clipShape={{ type: 'rect', cornerRadius: Math.round(tile * 0.28) }}
    >
      <ProviderIcon images={images} provider={provider} size={size} />
    </VStack>
  )
}

function RefreshButton({ accountIDs, configIdentity, parameter, family }: { accountIDs: number[]; configIdentity: string; parameter: string; family: string }) {
  return (
    <Button
      buttonStyle="plain"
      intent={RefreshMonitorIntent({ accountIDs, identity: configIdentity, parameter, family })}
    >
      <VStack
        frame={{ width: 22, height: 22, alignment: 'center' }}
        background={palette.chip}
        clipShape={{ type: 'rect', cornerRadius: 11 }}
      >
        <Image systemName="arrow.clockwise" font={10.5} foregroundStyle={palette.secondary} />
      </VStack>
    </Button>
  )
}

function WindowReading({ window: w, config: c, type: t, account, now }: { window: Window; config: Config; type: MeterType; account: AccountView; now: number }) {
  const note = snapshotNote(account, w, now)
  const tone = meterTone(w.percent)
  return (
    <VStack alignment="leading" spacing={t.gap} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      <HStack alignment="firstTextBaseline" spacing={4}>
        <Text font={t.label} fontWeight="bold" foregroundStyle={palette.ink} lineLimit={1} minScaleFactor={0.8}>
          {w.label}
        </Text>
        {note ? <Pill text={note} fg={palette.amber} bg={palette.amberSoft} font={t.note} /> : null}
        <Spacer />
        <Text font={t.value} fontWeight="bold" monospacedDigit foregroundStyle={w.percent === null ? palette.muted : tone} lineLimit={1} minScaleFactor={0.8}>
          {w.percent === null ? '未知' : `${Math.round(w.percent)}%`}
        </Text>
      </HStack>
      {w.percent !== null ? (
        <ProgressView value={(barPercent(w.percent) ?? 0) / 100} total={1} progressViewStyle="linear" tint={tone} />
      ) : null}
      <HStack spacing={4}>
        {w.label === '7d' ? (
          <Text font={t.detail} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {windowDollars(w, c, now)}
          </Text>
        ) : null}
        <Spacer />
        <HStack spacing={2}>
          <Image systemName="clock" font={t.clock} foregroundStyle={palette.muted} />
          <Text font={t.detail} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
            {countdown(w.resetsAt, now)}
          </Text>
        </HStack>
      </HStack>
    </VStack>
  )
}

function SingleWindow({ window, config, mode, account, now }: { window: Window; config: Config; mode: Layout; account: AccountView; now: number }) {
  const type: MeterType =
    mode === 'largeOne' ? { label: 22, value: 28, detail: 14, clock: 12, gap: 8, note: 10 }
      : mode === 'largeTwo' ? { label: 18, value: 21, detail: 12, clock: 11, gap: 5, note: 9 }
        : mode === 'largeRows' ? { label: 13, value: 14, detail: 9.5, clock: 8.5, gap: 2, note: 8 }
          : mode === 'mediumOne' ? { label: 18, value: 22, detail: 12, clock: 11, gap: 4, note: 9 }
            : mode === 'mediumTwo' ? { label: 15, value: 17, detail: 10, clock: 9, gap: 3, note: 8 }
              : { label: 16, value: 20, detail: 10, clock: 9, gap: 4, note: 8.5 }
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
    mode === 'largeOne' ? { label: 19, value: 22, detail: 13, clock: 11, gap: 6, note: 9.5 }
      : compact ? { label: 11.5, value: 12.5, detail: 8.5, clock: 8, gap: 1.5, note: 8 }
        : dense ? { label: 12, value: 12.5, detail: 9, clock: 8, gap: 1.5, note: 8 }
          : mode === 'mediumOne' ? { label: 15, value: 16, detail: 10.5, clock: 9.5, gap: 3, note: 8.5 }
            : { label: 16, value: 17, detail: 11, clock: 10, gap: 4, note: 9 }
  if (mode === 'largeOne') {
    return (
      <VStack spacing={10} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
        {windows.map((w, i) => (
          <VStack
            key={String(i)}
            alignment="leading"
            padding={{ horizontal: 14, vertical: 11 }}
            frame={{ maxWidth: 'infinity', alignment: 'leading' }}
            background={palette.card}
            clipShape={{ type: 'rect', cornerRadius: 15 }}
          >
            <WindowReading account={account} window={w} config={config} type={type} now={now} />
          </VStack>
        ))}
      </VStack>
    )
  }
  const readings = windows.map((w, i) => (
    <WindowReading account={account} key={String(i)} window={w} config={config} type={type} now={now} />
  ))
  return compact ? (
    <VStack spacing={mode === 'small' ? 5 : 4} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
      {readings}
    </VStack>
  ) : (
    <HStack alignment="top" spacing={dense ? 10 : 14} frame={{ maxWidth: 'infinity' }}>
      {readings}
    </HStack>
  )
}

function AccountCard({ account: a, config: c, mode, images, now, trailingInset = 0 }: {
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
  const pillStyle = statusColors(a.error || (a.status !== 'active' && a.status !== '未知') ? 'error' : 'warn')
  const credits = a.resetCredits
  const showReset = roomy && a.provider === 'openai' && !!credits

  const resetLink = showReset ? (
    <Link url={Script.createRunSingleURLScheme(Script.name, { action: 'reset', accountID: String(a.id) })}>
      <Pill text="重置" fg={palette.accent} bg={palette.accentSoft} font={big ? 11 : 10} />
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

  if (big) {
    return (
      <VStack alignment="leading" spacing={10} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}>
        <HStack spacing={9} padding={{ trailing: trailingInset }}>
          <LogoBadge images={images} provider={a.provider} size={28} />
          <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
            <Text font={18} fontWeight="bold" foregroundStyle={palette.ink} lineLimit={1} minScaleFactor={0.75}>
              {displayName(a, c.displayNames)}
            </Text>
            <HStack spacing={5}>
              {status ? <Pill text={status} fg={pillStyle.fg} bg={pillStyle.bg} font={9.5} /> : null}
              {credits && credits.available !== null ? (
                <Text font={11} foregroundStyle={palette.secondary} lineLimit={1}>
                  重置券 {credits.available} 次 · 缓存
                </Text>
              ) : null}
            </HStack>
          </VStack>
          {resetLink}
        </HStack>
        <VStack alignment="leading" spacing={10} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}>
          {solo ? (
            <VStack
              alignment="leading"
              padding={{ horizontal: 14, vertical: 14 }}
              frame={{ maxWidth: 'infinity', alignment: 'leading' }}
              background={palette.card}
              clipShape={{ type: 'rect', cornerRadius: 16 }}
            >
              {meters}
            </VStack>
          ) : (
            meters
          )}
          <HStack
            spacing={8}
            padding={{ horizontal: 12, vertical: 9 }}
            frame={{ maxWidth: 'infinity', alignment: 'leading' }}
            background={palette.card}
            clipShape={{ type: 'rect', cornerRadius: 13 }}
          >
            <Text font={12} fontWeight="medium" foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
              {todayUsage(a, c, now)}
            </Text>
            <Spacer />
          </HStack>
        </VStack>
      </VStack>
    )
  }

  if (mode === 'small') {
    return (
      <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}>
        <HStack spacing={6} padding={{ trailing: trailingInset }}>
          <LogoBadge images={images} provider={a.provider} size={17} />
          <Text font={13.5} fontWeight="semibold" foregroundStyle={palette.ink} lineLimit={1} minScaleFactor={0.75}>
            {displayName(a, c.displayNames)}
          </Text>
          {status ? <Pill text="异常" fg={pillStyle.fg} bg={pillStyle.bg} font={8.5} /> : null}
          <Spacer />
        </HStack>
        <VStack
          alignment="leading"
          padding={{ horizontal: 9, vertical: solo ? 9 : 6 }}
          frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}
          background={palette.card}
          clipShape={{ type: 'rect', cornerRadius: 12 }}
        >
          {meters}
        </VStack>
      </VStack>
    )
  }

  if (mode === 'mediumOne') {
    return (
      <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}>
        <HStack spacing={7} padding={{ trailing: trailingInset }}>
          <LogoBadge images={images} provider={a.provider} size={19} />
          <Text font={15.5} fontWeight="semibold" foregroundStyle={palette.ink} lineLimit={1} minScaleFactor={0.75}>
            {displayName(a, c.displayNames)}
          </Text>
          {status ? <Pill text={status} fg={pillStyle.fg} bg={pillStyle.bg} font={9.5} /> : null}
          {credits && credits.available !== null && !solo ? (
            <Text font={10} foregroundStyle={palette.muted} lineLimit={1}>
              重置券 {credits.available} 次
            </Text>
          ) : null}
          <Spacer />
          {resetLink}
        </HStack>
        <VStack
          alignment="leading"
          padding={{ horizontal: 11, vertical: 8 }}
          frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}
          background={palette.card}
          clipShape={{ type: 'rect', cornerRadius: 13 }}
        >
          {meters}
        </VStack>
      </VStack>
    )
  }

  // Multi-account cards: mediumTwo, largeTwo, largeRows — each account is its own elevated Apple card.
  return (
    <VStack
      alignment="leading"
      spacing={dense ? 3 : mode === 'largeTwo' ? 6 : 4}
      padding={{ horizontal: dense ? 10 : mode === 'largeTwo' ? 12 : 9, vertical: dense ? 6 : mode === 'largeTwo' ? 10 : 7 }}
      frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
      background={palette.card}
      clipShape={{ type: 'rect', cornerRadius: dense ? 12 : 14 }}
    >
      <HStack spacing={dense ? 5 : 6} padding={{ trailing: trailingInset }}>
        <LogoBadge images={images} provider={a.provider} size={dense ? 14 : mode === 'largeTwo' ? 20 : 15} />
        <Text font={dense ? 12.5 : mode === 'largeTwo' ? 15 : 12.5} fontWeight="semibold" foregroundStyle={palette.ink} lineLimit={1} minScaleFactor={0.75}>
          {displayName(a, c.displayNames)}
        </Text>
        {status ? <Pill text={compact || dense ? '异常' : status} fg={pillStyle.fg} bg={pillStyle.bg} font={8.5} /> : null}
        <Spacer />
        {dense ? (
          <Text font={9.5} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {todayCompact(a, now)}
          </Text>
        ) : resetLink}
      </HStack>
      <VStack alignment="leading" frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}>
        {meters}
      </VStack>
      {mode === 'mediumTwo' ? (
        <Text font={9} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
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
  const refreshControl = accounts.length ? (
    <RefreshButton accountIDs={config.accountIDs} configIdentity={rootIdentity} parameter={parameter} family={family} />
  ) : null

  return (
    <VStack spacing={0} frame={displaySize} widgetBackground={palette.background}>
      <VStack
        padding={{ horizontal: small ? 11 : 12, vertical: large ? 11 : 9 }}
        frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
      >
        <VStack
          overlay={!showTopBar && refreshControl ? { alignment: 'topTrailing', content: refreshControl } : undefined}
          alignment="leading"
          spacing={large ? 7 : 5}
          frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'topLeading' }}
        >
          {showTopBar ? (
            <HStack spacing={6}>
              <Text font={12.5} fontWeight="semibold" foregroundStyle={palette.secondary} lineLimit={1}>
                Sub2API 用量看板
              </Text>
              {notice ? <Pill text={notice} fg={palette.amber} bg={palette.amberSoft} font={8.5} /> : null}
              <Spacer />
              {refreshControl}
            </HStack>
          ) : null}

          {accounts.length === 0 ? (
            <VStack
              alignment="leading"
              spacing={6}
              padding={12}
              frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}
              background={palette.card}
              clipShape={{ type: 'rect', cornerRadius: 14 }}
            >
              <Text font={15} fontWeight="semibold" foregroundStyle={palette.ink}>
                连接你的用量
              </Text>
              <Text font={12} foregroundStyle={palette.secondary} lineLimit={3}>
                {notice || '打开脚本，配置服务器与账号。'}
              </Text>
            </VStack>
          ) : layout === 'mediumOne' ? (
            <AccountCard images={images} account={accounts[0]} config={config} mode="mediumOne" now={now} trailingInset={28} />
          ) : layout === 'small' ? (
            <AccountCard images={images} account={accounts[0]} config={config} mode="small" now={now} trailingInset={24} />
          ) : layout === 'mediumTwo' ? (
            <HStack alignment="top" spacing={7} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              {accounts.map((a, index) => (
                <AccountCard
                  images={images}
                  key={String(a.id)}
                  account={a}
                  config={config}
                  mode="mediumTwo"
                  now={now}
                  trailingInset={index === accounts.length - 1 ? 22 : 0}
                />
              ))}
            </HStack>
          ) : (
            <VStack spacing={layout === 'largeRows' ? 6 : 9} frame={{ maxWidth: 'infinity', maxHeight: 'infinity' }}>
              {accounts.map((a) => (
                <AccountCard
                  images={images}
                  key={String(a.id)}
                  account={a}
                  config={config}
                  mode={layout}
                  now={now}
                  trailingInset={layout === 'largeOne' ? 28 : 0}
                />
              ))}
            </VStack>
          )}

          {accounts.length > 0 ? (
            <HStack spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
              {layout === 'small' ? (
                <>
                  <Text font={9.5} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                    {notice || todayCompact(accounts[0], now)}
                  </Text>
                  <Spacer />
                  <Text font={9.5} foregroundStyle={palette.muted} monospacedDigit lineLimit={1}>
                    {shortTime(oldestSuccessfulRead(accounts))}
                  </Text>
                </>
              ) : layout === 'mediumOne' ? (
                <>
                  <Text font={10.5} foregroundStyle={palette.secondary} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                    {todayUsage(accounts[0], config, now)}
                  </Text>
                  <Spacer />
                  {notice ? (
                    <Text font={9.5} foregroundStyle={palette.amber} lineLimit={1} minScaleFactor={0.75}>
                      {notice}
                    </Text>
                  ) : null}
                  <Text font={10} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
                    {updateFooter(accounts)}
                  </Text>
                </>
              ) : (
                <>
                  {!showTopBar && notice ? (
                    <Text font={9.5} foregroundStyle={palette.amber} lineLimit={1} minScaleFactor={0.75}>
                      {notice}
                    </Text>
                  ) : (
                    <Text font={9.5} foregroundStyle={palette.muted} lineLimit={1}>
                      {config.demo ? '演示模式' : `共 ${accounts.length} 个账号`}
                    </Text>
                  )}
                  <Spacer />
                  <Text font={10} foregroundStyle={palette.muted} monospacedDigit lineLimit={1} minScaleFactor={0.75}>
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
