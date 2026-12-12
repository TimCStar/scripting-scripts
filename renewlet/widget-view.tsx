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
  SubscriptionRow,
  WidgetIcon,
  SubscriptionPrice,
  BadgePill,
  Note,
  tone,
  toneSoft,
} from './ui'
import { RefreshRenewletIntent } from './app_intents'

export function widgetLimit(family: Family, height: number) {
  return family === 'systemSmall'
    ? 1
    : family === 'systemLarge'
      ? Math.max(1, Math.min(4, Math.floor((height - 120) / 52)))
      : 3
}

function RefreshButton() {
  return (
    <Button buttonStyle="plain" intent={RefreshRenewletIntent()}>
      <VStack
        frame={{ width: 20, height: 20, alignment: 'center' }}
        background={palette.chip}
        clipShape={{ type: 'rect', cornerRadius: 10 }}
      >
        <Image systemName="arrow.clockwise" font={9.5} foregroundStyle={palette.secondary} />
      </VStack>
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
    26,
    Math.floor(
      (height - 64 - 4 * (rows.length - 1)) / Math.max(1, rows.length),
    ),
  )
  const home = Script.createRunURLScheme(Script.name)
  const overdue = snapshot.subscriptions.filter(
    (s) => (dueFor(s, date)?.days ?? 0) < 0,
  ).length

  return (
    <VStack
      frame={{ width, height }}
      widgetBackground={palette.gradient}
      widgetURL={small ? home : undefined}
    >
      <VStack
        alignment="leading"
        spacing={small ? 6 : large ? 7 : 5}
        padding={{ horizontal: small ? 11 : 12, vertical: large ? 11 : 9 }}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        {!small ? (
          <HStack spacing={6}>
            <Link url={home} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
              <HStack spacing={5}>
                <Image
                  systemName="calendar.badge.clock"
                  font={large ? 13 : 11}
                  foregroundStyle={palette.accent}
                />
                <Text
                  font={large ? 13.5 : 11.5}
                  fontWeight="bold"
                  foregroundStyle={palette.ink}
                >
                  即将到期
                </Text>
                <BadgePill
                  label={`${config.days}天 · ${all.length}笔`}
                  fg={palette.accent}
                  bg={palette.accentSoft}
                  font={9}
                />
                <Spacer />
              </HStack>
            </Link>
            <RefreshButton />
          </HStack>
        ) : null}

        {!next ? (
          <VStack
            spacing={6}
            padding={12}
            frame={{
              maxWidth: 'infinity',
              maxHeight: 'infinity',
              alignment: 'center',
            }}
            background={palette.card}
            clipShape={{ type: 'rect', cornerRadius: 14 }}
          >
            <Spacer />
            <Image
              systemName={snapshot.cached ? 'wifi.exclamationmark' : 'calendar'}
              font={22}
              foregroundStyle={snapshot.cached ? palette.amber : palette.accent}
            />
            <Text
              font={small ? 13.5 : 15}
              fontWeight="semibold"
              foregroundStyle={palette.ink}
            >
              {snapshot.cached ? '同步未完成' : '暂无即将到期订阅'}
            </Text>
            <Text font={10} foregroundStyle={palette.secondary} lineLimit={2}>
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
            <HStack spacing={7}>
              <WidgetIcon s={next.subscription} size={32} />
              <VStack
                alignment="leading"
                spacing={2}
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
            <HStack
              spacing={6}
              padding={{ horizontal: 9, vertical: 6 }}
              frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'leading' }}
              background={palette.card}
              clipShape={{ type: 'rect', cornerRadius: 12 }}
            >
              <VStack alignment="leading" spacing={1}>
                <HStack alignment="firstTextBaseline" spacing={2}>
                  <Text
                    font={next.days === 0 ? 20 : 26}
                    fontWeight="bold"
                    foregroundStyle={tone(next)}
                    monospacedDigit
                  >
                    {next.days === 0 ? '今天' : String(next.days)}
                  </Text>
                  {next.days > 0 ? (
                    <Text font={10} fontWeight="medium" foregroundStyle={palette.secondary}>
                      天
                    </Text>
                  ) : null}
                </HStack>
                <Text font={8.5} foregroundStyle={palette.muted} lineLimit={1}>
                  {next.subscription.paymentMethod
                    ? displayPaymentMethod(config, next.subscription.paymentMethod)
                    : dueTypes[next.type]}
                </Text>
              </VStack>
              <Spacer />
              <VStack alignment="trailing" spacing={3}>
                <BadgePill
                  label={dueTypes[next.type]}
                  fg={tone(next)}
                  bg={toneSoft(next)}
                  font={8.5}
                />
                <Text
                  font={11.5}
                  fontWeight="semibold"
                  foregroundStyle={palette.ink}
                  monospacedDigit
                >
                  {next.date.slice(5).replace('-', '/')}
                </Text>
              </VStack>
            </HStack>
            <SubscriptionPrice s={next.subscription} font={12.5} compact inline />
          </VStack>
        ) : (
          <VStack
            alignment="leading"
            spacing={large ? 6 : 4}
            frame={{
              maxWidth: 'infinity',
              maxHeight: 'infinity',
              alignment: 'topLeading',
            }}
          >
            {large ? (
              <HStack
                spacing={8}
                padding={{ horizontal: 11, vertical: 8 }}
                frame={{ maxWidth: 'infinity', alignment: 'leading' }}
                background={palette.accentSoft}
                clipShape={{ type: 'rect', cornerRadius: 13 }}
              >
                <VStack alignment="leading" spacing={2} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
                  <Text font={9.5} fontWeight="semibold" foregroundStyle={palette.accent}>
                    未来 7 天 · 标价合计（分摊前）
                  </Text>
                  <Text
                    font={14.5}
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
                    <BadgePill
                      label={`${overdue} 笔逾期`}
                      fg={palette.red}
                      bg={palette.redSoft}
                      font={9.5}
                    />
                  </Link>
                ) : null}
              </HStack>
            ) : null}
            {rows.map((d) => (
              <Link
                key={d.subscription.id}
                url={Script.createRunURLScheme(Script.name, {
                  subscription: d.subscription.id,
                })}
                frame={{ maxWidth: 'infinity', alignment: 'leading' }}
              >
                <VStack
                  alignment="leading"
                  padding={{ horizontal: large ? 10 : 8, vertical: large ? 6 : 3 }}
                  frame={{
                    maxWidth: 'infinity',
                    minHeight: large ? 46 : mediumRowHeight,
                    maxHeight: large ? 50 : mediumRowHeight,
                    alignment: 'leading',
                  }}
                  background={palette.card}
                  clipShape={{ type: 'rect', cornerRadius: large ? 12 : 10 }}
                >
                  <SubscriptionRow
                    s={d.subscription}
                    date={date}
                    dense
                    widget
                    metadata={large}
                    iconSize={large ? 30 : Math.min(24, mediumRowHeight - 6)}
                  />
                </VStack>
              </Link>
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
