import { AppIntentManager, AppIntentProtocol, Widget } from 'scripting'
import { readConfig, refresh } from './state'

export const RefreshRenewletIntent = AppIntentManager.register({
  name: 'RefreshRenewletIntent',
  protocol: AppIntentProtocol.AppIntent,
  perform: async () => {
    const config = readConfig()
    if (config.mode === 'demo') {
      Widget.reloadAll()
      return
    }
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        refresh(config, {
          source: 'intent',
          timeoutSeconds: 7,
          retryTransient: true,
          signal: controller?.signal,
        }),
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            controller?.abort()
            resolve()
          }, 8000)
        }),
      ])
    } finally {
      if (timer !== undefined) clearTimeout(timer)
      Widget.reloadAll()
    }
  },
})
