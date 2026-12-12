import { loadAccounts, type Auth, type FetchLike, type LoadOptions } from './client'
import { readConfig, readCache, commitCache, AUTH_KEY, identity, type CacheSource } from './state'
import type { AccountView } from './model'
export type RefreshSelection = { accountIDs: number[]; identity: string }
export type RefreshOutcome = { status: 'ok' | 'partial' | 'failed' | 'ignored' | 'discarded'; notice: string; accounts?: AccountView[] }
export type RefreshOptions = LoadOptions & { source?: CacheSource }
const pending = new Map<string, { credential: string; work: Promise<RefreshOutcome> }>()
/** Every timeline execution and button action revalidates passive Sub2API reads.
 * Cache is an offline fallback, never a reason to skip the server (except a <10s
 * explicit intent/app handoff checked by the widget). Matching rapid taps await
 * the SAME operation; different widget selections are not dropped.
 */
export function refreshMonitor(
  selection: RefreshSelection,
  fetcher: FetchLike,
  options: RefreshOptions = {},
): Promise<RefreshOutcome> {
  const config = readConfig(), key = identity(config)
  if (config.demo) return Promise.resolve({ status: 'ignored', notice: '' })
  if (!selection || selection.identity !== key || !Array.isArray(selection.accountIDs) || !selection.accountIDs.length || selection.accountIDs.length > 4 || new Set(selection.accountIDs).size !== selection.accountIDs.length || selection.accountIDs.some((id) => !Number.isSafeInteger(id) || !config.accountIDs.includes(id))) {
    return Promise.resolve({ status: 'ignored', notice: '配置已改变，请重新载入小组件' })
  }
  // Credential/connection failures can still display existing data, but must never
  // imply the current read succeeded or advance its successful data timestamp.
  function failure(notice: string): RefreshOutcome {
    const cache = readCache(config)
    const accounts = selection.accountIDs.map((id) => cache?.accounts.find((a) => a.id === id)).filter((a): a is AccountView => !!a).map((a) => ({ ...a, error: notice }))
    return { status: 'failed', notice: notice + (accounts.some((a) => !!a.fetchedAt) ? ' · 旧快照' : ' · 暂无可用数据'), accounts }
  }
  let saved: string | null
  try { saved = Keychain.get(AUTH_KEY) } catch { return Promise.resolve(failure('无法读取凭证或服务器')) }
  if (!saved) return Promise.resolve(failure('请打开脚本配置管理凭证'))
  const pendingKey = key + '|' + selection.accountIDs.join(',')
  const existing = pending.get(pendingKey)
  if (existing?.credential === saved) return existing.work
  const work = (async (): Promise<RefreshOutcome> => {
    try {
      let auth: Auth & { baseURL: string; revision?: string }
      try { auth = JSON.parse(saved) } catch { return failure('请重新保存管理凭证') }
      if (!auth || auth.baseURL !== config.baseURL || auth.revision !== config.revision || typeof auth.token !== 'string' || !auth.token || !['apiKey', 'jwt'].includes(auth.kind)) {
        return failure('请重新保存管理凭证')
      }
      const cache = readCache(config)
      const result = await loadAccounts(
        { ...config, accountIDs: selection.accountIDs },
        auth,
        fetcher,
        cache?.accounts || [],
        {
          timeoutSeconds: options.timeoutSeconds ?? 8,
          retryTransient: options.retryTransient,
          signal: options.signal,
        },
      )
      // A credential/config change invalidates the entire in-flight result.
      if (identity(readConfig()) !== key || Keychain.get(AUTH_KEY) !== saved) {
        return { status: 'discarded', notice: '配置已改变，请重新载入小组件' }
      }
      const committed = commitCache(config, result.accounts, result.fetchedAt, options.source)
      const accounts = selection.accountIDs.map((id) => committed.accounts.find((a) => a.id === id)).filter((a): a is AccountView => !!a)
      const failed = Object.keys(result.errors).length
      const allAccountReadsFailed = result.accounts.every((a) => !!a.error)
      const fallback = accounts.some((a) => a.error && a.fetchedAt || a.todayFallback || a.windows.some((w) => w.costFallback))
      const notice = failed ? (allAccountReadsFailed ? '请求失败' : '部分请求失败') + (fallback ? ' · 旧快照' : allAccountReadsFailed ? ' · 暂无可用数据' : ' · 部分用量未知') : ''
      return {
        status: !committed.saved || allAccountReadsFailed ? 'failed' : failed ? 'partial' : 'ok',
        notice: !committed.saved ? '缓存保存失败' + (notice ? '；' + notice : '') : notice,
        accounts,
      }
    } catch { return failure('无法读取凭证或服务器') }
  })()
  pending.set(pendingKey, { credential: saved, work })
  // No ignored rejection from finally; the work itself returns safe outcomes.
  void work.then(() => { if (pending.get(pendingKey)?.work === work) pending.delete(pendingKey) })
  return work
}
