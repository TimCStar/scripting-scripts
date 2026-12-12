import { AppIntentManager, AppIntentProtocol, Widget } from 'scripting'
import { readConfig, refresh } from './state'
import { families, type Family } from './model'

export const RefreshKomariIntent = AppIntentManager.register({
  name: 'RefreshKomariIntent',
  protocol: AppIntentProtocol.AppIntent,
  perform: async (params: {
    family: Family
    parameter: string
    revision: string
  }) => {
    const c = readConfig()
    if (!params || !families.includes(params.family)) return
    // If settings changed since widget rendered, still refresh against current config & reload widgets.
    if (c.demo) {
      Widget.reloadAll()
      return
    }
    const staleRevision = c.revision !== params.revision
    const parameter =
      !staleRevision && typeof params.parameter === 'string'
        ? params.parameter
        : ''
    const controller =
      typeof AbortController === 'function' ? new AbortController() : undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      await Promise.race([
        refresh(c, params.family, parameter, false, {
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
