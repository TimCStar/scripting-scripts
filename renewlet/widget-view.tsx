import { VStack, HStack, Text, Image, Spacer, Link, Button, Script } from 'scripting'
import { displayCategory, displayPaymentMethod } from './display-data'
import {
  upcoming,
  dueFor,
  dueTypes,
  totals,
  cycleLabel,
  type Snapshot,
  type Config,
  type Family,
} from './model'
import {
  palette,
  HDivider,
  SubscriptionRow,
  WidgetIcon,
  SubscriptionPrice,
  Note,
  tone,
} from './ui'
import { RefreshRenewletIntent } from './app_intents'

export function widgetLimit(family: Family, height: number) {
  return family === 'systemSmall'
    ? 1
    : family === 'systemLarge'
      ? Math.max(1, Math.min(4, Math.floor((height - 116) / 52)))
      : 3
}

function RefreshButton() {
  return (
    <Button buttonStyle="plain" intent={RefreshRenewletIntent()}>
      <Image
        systemName="arrow.clockwise"
        font={11}
        foregroundStyle={palette.secondary}
        frame={{ width: 20, height: 20 }}
      />
    </Button>
  )
}

export function WidgetView({
  snapshot,
  config,
  family,
  date,
  width,
  height,
}: {
  snapshot: Snapshot
  config: Config
  family: Family
  date: string
  width: number
  height: number
}) {
  const small = family === 'systemSmall',
    large = family === 'systemLarge'
  const all = upcoming(snapshot.subscriptions, date, config.days)
  const rows = all.slice(0, widgetLimit(family, height)),
    next = rows[0]
  const mediumRowHeight = Math.max(
    24,
    Math.floor(
      (height - 68 - 4 * (rows.length - 1)) / Math.max(1, rows.length),
    ),
  )
  const home = Script.createRunURLScheme(Script.name)
  const overdue = snapshot.subscriptions.filter(
    (s) => (dueFor(s, date)?.days ?? 0) < 0,
  ).length

  return (
    <VStack
      frame={{ width, height }}
      widgetBackground={palette.surface}
      widgetURL={small ? home : undefined}
    >
      <VStack
        alignment="leading"
        spacing={small ? 8 : large ? 9 : 4}
        padding={{ horizontal: small ? 14 : 15, vertical: large ? 14 : small ? 12 : 10 }}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        {!small ? (
          <VStack alignment="leading" spacing={4} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
            <HStack spacing={6}>
              <Link url={home} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
                <HStack spacing={6} alignment="firstTextBaseline">
                  <Text
                    font={large ? 14 : 12}
                    fontWeight="bold"
                    foregroundStyle={palette.accent}
                  >
                    即将到期
                  </Text>
                  <Text font={10.5} foregroundStyle={palette.secondary}>
                    {config.days} 天内 · {all.length} 笔
                  </Text>
                  <Spacer />
                </HStack>
              </Link>
              <RefreshButton />
            </HStack>
            {!large ? <HDivider /> : null}
          </VStack>
        ) : null}

        {!next ? (
          <VStack
            spacing={6}
            frame={{
              maxWidth: 'infinity',
              maxHeight: 'infinity',
              alignment: 'center',
            }}
          >
            <Spacer />
            <Image
              systemName={snapshot.cached ? 'wifi.exclamationmark' : 'calendar'}
              font={22}
              foregroundStyle={snapshot.cached ? palette.amber : palette.accent}
            />
            <Text
              font={small ? 14 : 15}
              fontWeight="semibold"
              foregroundStyle={palette.ink}
            >
              {snapshot.cached ? '同步未完成' : '暂无即将到期订阅'}
            </Text>
            <Text font={10.5} foregroundStyle={palette.secondary} lineLimit={2}>
              {snapshot.notice || `未来 ${config.days} 天内无到期项目`}
            </Text>
            <Spacer />
          </VStack>
        ) : small ? (
          <VStack
            alignment="leading"
            spacing={6}
            frame={{
              maxWidth: 'infinity',
              maxHeight: 'infinity',
              alignment: 'topLeading',
            }}
          >
            <HStack spacing={8}>
              <WidgetIcon s={next.subscription} size={30} />
              <VStack
                alignment="leading"
                spacing={1.5}
                frame={{ maxWidth: 'infinity', alignment: 'leading' }}
              >
                <Text
                  font={14}
                  fontWeight="semibold"
                  foregroundStyle={palette.ink}
                  lineLimit={1}
                  minScaleFactor={0.75}
                >
                  {next.subscription.name}
                </Text>
                <Text font={9.5} foregroundStyle={palette.secondary} lineLimit={1}>
                  {displayCategory(config, next.subscription.category)} ·{' '}
                  {cycleLabel(next.subscription)}
                </Text>
              </VStack>
            </HStack>

            <Spacer />

            <HStack alignment="firstTextBaseline" spacing={4}>
              <HStack alignment="firstTextBaseline" spacing={2}>
                <Text
                  font={next.days === 0 ? 28 : 36}
                  fontWeight="bold"
                  foregroundStyle={tone(next)}
                  monospacedDigit
                >
                  {next.days === 0 ? '今天' : String(next.days)}
                </Text>
                {next.days > 0 ? (
                  <Text font={11} fontWeight="medium" foregroundStyle={palette.secondary}>
                    天
                  </Text>
                ) : null}
              </HStack>
              <Spacer />
              <VStack alignment="trailing" spacing={2}>
                <Text
                  font={12.5}
                  fontWeight="semibold"
                  foregroundStyle={palette.ink}
                  monospacedDigit
                >
                  {next.date.slice(5).replace('-', '/')}
                </Text>
                <Text font={9.5} foregroundStyle={palette.secondary} lineLimit={1}>
                  {next.subscription.paymentMethod
                    ? `${dueTypes[next.type]} · ${displayPaymentMethod(config, next.subscription.paymentMethod)}`
                    : dueTypes[next.type]}
                </Text>
              </VStack>
            </HStack>

            <HDivider />

            <SubscriptionPrice s={next.subscription} font={13} compact inline />
          </VStack>
        ) : (
          <VStack
            alignment="leading"
            spacing={large ? 9 : 4}
            frame={{
              maxWidth: 'infinity',
              maxHeight: 'infinity',
              alignment: 'topLeading',
            }}
          >
            {large ? (
              <VStack alignment="leading" spacing={9} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
                <HStack alignment="firstTextBaseline" spacing={8}>
                  <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
                    <Text font={10} foregroundStyle={palette.secondary}>
                      未来 7 天 · 标价合计（分摊前）
                    </Text>
                    <Text
                      font={16}
                      fontWeight="bold"
                      foregroundStyle={palette.ink}
                      lineLimit={1}
                      minScaleFactor={0.65}
                      monospacedDigit
                    >
                      {totals(upcoming(snapshot.subscriptions, date, 7)).join(
                        ' · ',
                      ) || '暂无'}
                    </Text>
                  </VStack>
                  {overdue ? (
                    <Link url={home}>
                      <Text font={10.5} fontWeight="semibold" foregroundStyle={palette.red}>
                        {overdue} 笔逾期
                      </Text>
                    </Link>
                  ) : null}
                </HStack>
                <HDivider />
              </VStack>
            ) : null}

            {rows.map((d, index) => (
              <VStack
                key={d.subscription.id}
                alignment="leading"
                spacing={large ? 9 : 4}
                frame={{ maxWidth: 'infinity', alignment: 'leading' }}
              >
                {index > 0 ? <HDivider /> : null}
                <Link
                  url={Script.createRunURLScheme(Script.name, {
                    subscription: d.subscription.id,
                  })}
                  frame={{ maxWidth: 'infinity', alignment: 'leading' }}
                >
                  <VStack
                    alignment="leading"
                    frame={{
                      maxWidth: 'infinity',
                      minHeight: large ? 42 : mediumRowHeight,
                      maxHeight: large ? 46 : mediumRowHeight,
                      alignment: 'leading',
                    }}
                  >
                    <SubscriptionRow
                      s={d.subscription}
                      date={date}
                      dense
                      widget
                      metadata={large}
                      iconSize={large ? 30 : Math.min(24, mediumRowHeight)}
                    />
                  </VStack>
                </Link>
              </VStack>
            ))}
            {large ? <Spacer /> : null}
          </VStack>
        )}

        <HStack spacing={4}>
          <Note snapshot={snapshot} demo={config.mode === 'demo'} />
          <Spacer />
          {small ? (
            <Text font={9.5} foregroundStyle={palette.muted} monospacedDigit>
              共 {all.length} 笔
            </Text>
          ) : (
            <Link url={home}>
              <Text font={10} fontWeight="medium" foregroundStyle={palette.accent}>
                全部 {snapshot.subscriptions.length} ›
              </Text>
            </Link>
          )}
        </HStack>
      </VStack>
    </VStack>
  )
}
