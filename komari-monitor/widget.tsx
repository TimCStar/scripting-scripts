import {
  VStack,
  HStack,
  Text,
  Spacer,
  Widget,
  Script,
  Link,
  Image,
  Button,
} from 'scripting'
import {
  selectedIDs,
  percent,
  speed,
  state,
  uptime,
  probe,
  type Family,
  type Node,
  type Snapshot,
} from './model'
import { readConfig, readCache, refresh, freshHandoff } from './state'
import {
  palette,
  loadTone,
  StatusBadge,
  StatusPill,
  Trend,
  UpdateNote,
  SiteBrand,
  TrafficMeter,
  ProbeReading,
} from './ui'
import { RefreshKomariIntent } from './app_intents'

const WIDGET_DEADLINE_MS = 9000

function widgetScale(family: Family) {
  const width = family === 'systemSmall' ? 155 : 329,
    height = family === 'systemLarge' ? 345 : 155
  return Math.max(
    1,
    Math.min(
      1.2,
      Widget.displaySize.width / width,
      Widget.displaySize.height / height,
    ),
  )
}

function WidgetResources({
  node,
  size,
  labelSize = 8.5,
}: {
  node: Node
  size: number
  labelSize?: number
}) {
  const readings: [string, number | null | undefined, typeof palette.ink | typeof palette.blue][] = [
    ['CPU', node.status?.cpu, palette.ink],
    ['内存', node.status?.memory, palette.blue],
    ['磁盘', node.status?.disk, palette.ink],
  ]
  return (
    <HStack spacing={4}>
      {readings.map(([label, value, baseTone], i) => (
        <VStack
          key={String(label)}
          alignment={i === 0 ? 'leading' : i === 1 ? 'center' : 'trailing'}
          spacing={1}
          frame={{
            maxWidth: 'infinity',
            alignment: i === 0 ? 'leading' : i === 1 ? 'center' : 'trailing',
          }}
        >
          <Text font={labelSize} foregroundStyle={palette.secondary}>
            {label}
          </Text>
          <Text
            font={size}
            fontWeight="bold"
            monospacedDigit
            foregroundStyle={loadTone(value, baseTone)}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {percent(value ?? null)}
          </Text>
        </VStack>
      ))}
    </HStack>
  )
}

function WidgetSpeeds({
  node,
  size = 9.5,
  vertical = false,
}: {
  node: Node
  size?: number
  vertical?: boolean
}) {
  const down = (
      <Text
        font={size}
        fontWeight="medium"
        monospacedDigit
        foregroundStyle={palette.blue}
        lineLimit={1}
        minScaleFactor={0.7}
      >
        ↓ {speed(node.status?.down ?? null)}
      </Text>
    ),
    up = (
      <Text
        font={size}
        fontWeight="medium"
        monospacedDigit
        foregroundStyle={palette.teal}
        lineLimit={1}
        minScaleFactor={0.7}
      >
        ↑ {speed(node.status?.up ?? null)}
      </Text>
    )
  return vertical ? (
    <VStack alignment="leading" spacing={4}>
      {down}
      {up}
    </VStack>
  ) : (
    <HStack spacing={3}>
      {down}
      <Spacer />
      {up}
    </HStack>
  )
}

function WidgetNode({
  node,
  cached,
  family,
  wide = false,
  solo = false,
  availableHeight,
}: {
  node: Node
  cached?: boolean
  family: Family
  wide?: boolean
  solo?: boolean
  availableHeight?: number
}) {
  const large = family === 'systemLarge',
    small = family === 'systemSmall',
    scale = widgetScale(family),
    typeScale =
      scale *
      (!large && availableHeight !== undefined && availableHeight < 100 * scale
        ? 0.88
        : 1),
    size = (solo ? 26 : large ? (wide ? 19 : 15) : 13.5) * typeScale,
    flow = (solo ? 12 : large ? (wide ? 10.5 : 9) : 8.5) * typeScale

  return (
    <VStack
      alignment="leading"
      spacing={solo ? 7 : large ? (wide ? 4 : 2.5) : 1.5}
      padding={{
        horizontal: solo ? 13 : large ? (wide ? 11 : 8.5) : 8,
        vertical: solo ? 11 : large ? (wide ? 8 : 6) : 5,
      }}
      frame={{
        maxWidth: 'infinity',
        maxHeight: 'infinity',
        alignment: 'topLeading',
      }}
      background={palette.card}
      clipShape={{ type: 'rect', cornerRadius: solo ? 15 : 12 }}
    >
      <HStack spacing={4}>
        <Text
          font={(solo ? 20 : wide ? 16.5 : 13.5) * typeScale}
          fontWeight="semibold"
          foregroundStyle={palette.ink}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {node.name}
        </Text>
        <Spacer />
        <StatusBadge node={node} cached={cached} compact pill={solo || wide} />
      </HStack>
      {solo ? (
        <Text font={11} foregroundStyle={palette.secondary} lineLimit={1}>
          {node.region} / {node.group} · {node.cores ?? '—'} vCPU
        </Text>
      ) : null}
      <WidgetResources
        node={node}
        size={size}
        labelSize={(small || !large ? 8 : 8.5) * typeScale}
      />
      {large ? <Spacer /> : null}
      <TrafficMeter node={node} compact fontSize={flow} />
      <ProbeReading
        node={node}
        compact
        fontSize={(solo ? 12 : wide ? 10.5 : 8.5) * typeScale}
      />
      {large ? (
        <Trend
          history={node.history}
          height={solo ? 44 : wide ? 12 : 12}
          muted={cached || state(node) === 'offline'}
        />
      ) : null}
      {small || !large ? <Spacer /> : null}
      <WidgetSpeeds
        node={node}
        size={(solo ? 12 : large ? 10 : 8.5) * typeScale}
      />
      {solo ? (
        <Text font={10.5} foregroundStyle={palette.muted} lineLimit={1}>
          已运行 {uptime(node.status?.uptime ?? null)} · {probe(node).name}
        </Text>
      ) : null}
    </VStack>
  )
}

function MediumSolo({
  node,
  cached,
  availableHeight,
}: {
  node: Node
  cached?: boolean
  availableHeight: number
}) {
  const scale = widgetScale('systemMedium') * (availableHeight < 100 ? 0.88 : 1)
  return (
    <HStack
      spacing={12}
      alignment="top"
      padding={{ horizontal: 12, vertical: 9 }}
      frame={{
        maxWidth: 'infinity',
        maxHeight: 'infinity',
        alignment: 'topLeading',
      }}
      background={palette.card}
      clipShape={{ type: 'rect', cornerRadius: 14 }}
    >
      <VStack
        alignment="leading"
        spacing={3}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        <HStack spacing={4}>
          <Text
            font={17 * scale}
            fontWeight="semibold"
            foregroundStyle={palette.ink}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {node.name}
          </Text>
          <Spacer />
          <StatusBadge node={node} cached={cached} compact pill />
        </HStack>
        <HStack alignment="firstTextBaseline" spacing={4}>
          <Text
            font={28 * scale}
            fontWeight="bold"
            monospacedDigit
            foregroundStyle={loadTone(node.status?.cpu, palette.ink)}
          >
            {percent(node.status?.cpu ?? null)}
          </Text>
          <Text font={10} foregroundStyle={palette.secondary}>
            CPU
          </Text>
          <Spacer />
        </HStack>
        <Text font={10} foregroundStyle={palette.secondary} lineLimit={1}>
          内存 {percent(node.status?.memory ?? null)} · 磁盘{' '}
          {percent(node.status?.disk ?? null)}
        </Text>
        <Text font={9} foregroundStyle={palette.muted} lineLimit={1}>
          运行 {uptime(node.status?.uptime ?? null)}
        </Text>
      </VStack>
      <VStack
        alignment="leading"
        spacing={availableHeight < 100 ? 3 : 4}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        <TrafficMeter node={node} compact fontSize={10.5 * scale} />
        <ProbeReading node={node} compact fontSize={9.5 * scale} />
        <Text font={8.5 * scale} foregroundStyle={palette.muted} lineLimit={1}>
          {probe(node).name}
        </Text>
        <Spacer />
        <WidgetSpeeds node={node} size={10.5 * scale} vertical />
      </VStack>
    </HStack>
  )
}

export function WidgetView({
  snapshot,
  family,
  ids,
  parameter = '',
  notice = '',
  name = Script.name,
}: {
  snapshot: Snapshot
  family: Family
  ids: string[]
  parameter?: string
  notice?: string
  name?: string
}) {
  const small = family === 'systemSmall',
    large = family === 'systemLarge',
    nodes = ids
      .map((id) => snapshot.nodes.find((n) => n.id === id))
      .filter((n): n is Node => !!n),
    home = Script.createRunURLScheme(name),
    detail = (id: string) => Script.createRunURLScheme(name, { node: id }),
    usable = nodes.filter(
      (n) => state(n, !!snapshot.cached) === 'online',
    ).length,
    vertical = large ? 10 : 8,
    horizontal = small ? 10 : 12,
    headerHeight = small ? 15 : large ? 22 : 20,
    footerHeight = 12,
    gap = large ? 6 : 4,
    warning =
      snapshot.transport !== 'demo' ? notice || snapshot.notice || '' : '',
    width = Widget.displaySize.width - horizontal * 2,
    bodyHeight = Math.max(
      20,
      Widget.displaySize.height -
        vertical * 2 -
        headerHeight -
        footerHeight -
        gap * 2 -
        (warning ? 12 + gap : 0),
    )

  const title = <SiteBrand snapshot={snapshot} size={small ? 10.5 : 11.5} />,
    nodeLink = (node: Node, wide = false, solo = false) => (
      <Link
        key={node.id}
        url={detail(node.id)}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        <WidgetNode
          node={node}
          cached={snapshot.cached}
          family={family}
          wide={wide}
          solo={solo}
          availableHeight={bodyHeight}
        />
      </Link>
    )

  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={Widget.displaySize}
      widgetBackground={palette.gradient}
      widgetURL={small ? home : undefined}
    >
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ horizontal, vertical }}
        frame={{
          maxWidth: 'infinity',
          maxHeight: 'infinity',
          alignment: 'topLeading',
        }}
      >
        <HStack
          spacing={6}
          frame={{ width, height: headerHeight, alignment: 'leading' }}
        >
          {small ? (
            title
          ) : (
            <Link
              url={home}
              frame={{ maxWidth: 'infinity', alignment: 'leading' }}
            >
              {title}
            </Link>
          )}
          {large && nodes.length ? (
            <StatusPill
              label={`${snapshot.cached ? '—' : usable}/${nodes.length} 在线`}
              fg={snapshot.cached ? palette.amber : usable === nodes.length ? palette.teal : palette.amber}
              bg={snapshot.cached ? palette.amberSoft : usable === nodes.length ? palette.tealSoft : palette.amberSoft}
              font={9}
            />
          ) : null}
          {!small ? (
            <Button
              buttonStyle="plain"
              intent={RefreshKomariIntent({
                family,
                parameter,
                revision: readConfig().revision,
              })}
            >
              <VStack
                frame={{ width: 20, height: 20, alignment: 'center' }}
                background={palette.chip}
                clipShape={{ type: 'rect', cornerRadius: 10 }}
              >
                <Image
                  systemName="arrow.clockwise"
                  font={9.5}
                  foregroundStyle={palette.secondary}
                />
              </VStack>
            </Button>
          ) : null}
        </HStack>

        <VStack
          alignment="leading"
          spacing={0}
          frame={{ width, height: bodyHeight, alignment: 'topLeading' }}
        >
          {!nodes.length ? (
            <VStack
              alignment="leading"
              spacing={6}
              padding={12}
              frame={{ maxWidth: 'infinity', maxHeight: 'infinity', alignment: 'center' }}
              background={palette.card}
              clipShape={{ type: 'rect', cornerRadius: 14 }}
            >
              <Text
                font={15}
                fontWeight="semibold"
                foregroundStyle={palette.ink}
              >
                连接你的云端
              </Text>
              <Text font={11} foregroundStyle={palette.secondary}>
                {warning || '打开脚本，在设置里选择 VPS。'}
              </Text>
            </VStack>
          ) : small ? (
            <WidgetNode
              node={nodes[0]}
              cached={snapshot.cached}
              family={family}
              availableHeight={bodyHeight}
            />
          ) : !large ? (
            nodes.length === 1 ? (
              <Link
                url={detail(nodes[0].id)}
                frame={{
                  maxWidth: 'infinity',
                  maxHeight: 'infinity',
                  alignment: 'topLeading',
                }}
              >
                <MediumSolo
                  node={nodes[0]}
                  cached={snapshot.cached}
                  availableHeight={bodyHeight}
                />
              </Link>
            ) : (
              <HStack
                alignment="top"
                spacing={7}
                frame={{
                  maxWidth: 'infinity',
                  maxHeight: 'infinity',
                  alignment: 'topLeading',
                }}
              >
                {nodes.map((n) => nodeLink(n))}
              </HStack>
            )
          ) : nodes.length === 1 ? (
            nodeLink(nodes[0], true, true)
          ) : nodes.length === 2 ? (
            <VStack
              alignment="leading"
              spacing={7}
              frame={{
                maxWidth: 'infinity',
                maxHeight: 'infinity',
                alignment: 'topLeading',
              }}
            >
              {nodes.map((n) => nodeLink(n, true))}
            </VStack>
          ) : (
            <VStack
              alignment="leading"
              spacing={7}
              frame={{
                maxWidth: 'infinity',
                maxHeight: 'infinity',
                alignment: 'topLeading',
              }}
            >
              {[nodes.slice(0, 2), nodes.slice(2, 4)].map((row, i) => (
                <HStack
                  key={String(i)}
                  alignment="top"
                  spacing={7}
                  frame={{
                    maxWidth: 'infinity',
                    maxHeight: 'infinity',
                    alignment: 'topLeading',
                  }}
                >
                  {row.map((n) => nodeLink(n, row.length === 1))}
                </HStack>
              ))}
            </VStack>
          )}
        </VStack>

        {warning ? (
          <Text
            font={8.5}
            foregroundStyle={palette.amber}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {warning}
          </Text>
        ) : null}

        <HStack
          spacing={4}
          frame={{ width, height: footerHeight, alignment: 'leading' }}
        >
          <UpdateNote
            time={snapshot.fetchedAt}
            cached={snapshot.cached}
            demo={snapshot.transport === 'demo'}
          />
          <Spacer />
          {!small ? (
            <Link
              url={home}
              frame={{ width: 68, height: footerHeight, alignment: 'trailing' }}
            >
              <Text font={9.5} fontWeight="medium" foregroundStyle={palette.blue} lineLimit={1}>
                全部 {snapshot.nodes.length} 台 ›
              </Text>
            </Link>
          ) : null}
        </HStack>
      </VStack>
    </VStack>
  )
}

async function run() {
  const config = readConfig(),
    family: Family =
      Widget.family === 'systemSmall'
        ? 'systemSmall'
        : Widget.family === 'systemLarge'
          ? 'systemLarge'
          : 'systemMedium',
    parameter = Widget.parameter || ''

  let snapshot: Snapshot
  const handed = freshHandoff(config, family, parameter, Date.now(), 10_000)
  if (handed) {
    snapshot = handed
  } else {
    const cached = readCache(config)
    const controller =
      typeof AbortController === 'function' ? new AbortController() : undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      snapshot = await Promise.race([
        refresh(config, family, parameter, false, {
          source: 'widget',
          timeoutSeconds: 7,
          retryTransient: true,
          signal: controller?.signal,
        }),
        new Promise<Snapshot>((resolve) => {
          timer = setTimeout(() => {
            controller?.abort()
            resolve(
              cached
                ? { ...cached, cached: true, notice: '同步超时 · 保留旧快照' }
                : {
                    nodes: [],
                    fetchedAt: '',
                    transport: 'rpc',
                    notice: '同步超时，请打开脚本检查连接',
                  },
            )
          }, WIDGET_DEADLINE_MS)
        }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
    }
  }

  let ids: string[] = [],
    notice = ''
  try {
    ids = selectedIDs(config, snapshot.nodes, family, parameter)
  } catch (e) {
    notice = e instanceof Error ? e.message : '组件参数无效'
  }
  const syncFailed = !config.demo && (!!snapshot.cached || !snapshot.fetchedAt)
  const nextMinutes = syncFailed
    ? Math.min(config.refreshMinutes, 5)
    : config.refreshMinutes

  Widget.present(
    <WidgetView
      snapshot={snapshot}
      family={family}
      ids={ids}
      parameter={parameter}
      notice={notice}
    />,
    {
      policy: 'after',
      date: new Date(Date.now() + nextMinutes * 60_000),
    },
  )
}
run()
