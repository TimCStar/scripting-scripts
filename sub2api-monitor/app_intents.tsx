import { AppIntentManager, AppIntentProtocol, Widget, fetch } from 'scripting'
import { selectWidgetIDs } from './model'
import { refreshMonitor, type RefreshSelection } from './refresh'
import { readConfig, identity } from './state'

export type RefreshIntentParams = RefreshSelection & { parameter?: string; family?: string }

// App Intent is the supported widget interaction host. No app-only action closure.
export const RefreshMonitorIntent = AppIntentManager.register({
  name: 'RefreshMonitorIntent',
  protocol: AppIntentProtocol.AppIntent,
  perform: async (selection: RefreshIntentParams) => {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      // If configuration changed since the widget last rendered, resolve against
      // current config instead of getting stuck with an ignored stale revision.
      let target: RefreshSelection = selection
      try {
        const current = readConfig()
        if (!current.demo && selection && selection.identity !== identity(current)) {
          const ids = selection.family
            ? selectWidgetIDs(current, selection.parameter, selection.family)
            : selection.accountIDs.filter((id) => current.accountIDs.includes(id))
          if (ids.length) target = { accountIDs: ids.slice(0, 4), identity: identity(current) }
        }
      } catch { /* Fall through to standard validation & reload. */ }
      const outcome = await Promise.race([
        refreshMonitor(target, fetch, { source: 'intent', timeoutSeconds: 7, retryTransient: true, signal: controller?.signal }),
        new Promise<{ status: 'failed'; notice: string }>((resolve) => {
          timer = setTimeout(() => {
            controller?.abort()
            resolve({ status: 'failed', notice: '刷新超时' })
          }, 9000)
        }),
      ])
      if (outcome.status === 'failed' || outcome.status === 'discarded' || (outcome.status === 'ignored' && outcome.notice)) {
        throw new Error(outcome.notice)
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      Widget.reloadAll()
    }
  },
})
