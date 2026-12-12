import { DEFAULT_CONFIG, CACHE_VERSION, validateConfig, validateCachedAccount, retainFailedAmounts, iso, type Config, type AccountView } from './model'
export const CONFIG_KEY = 'sub2api.config.v1'
export const AUTH_KEY = 'sub2api.admin.v1'
export const CACHE_KEY = 'sub2api.cache.v1'
export type CacheSource = 'widget' | 'intent' | 'app'
export type Cache = {
  version: typeof CACHE_VERSION
  identity: string
  accounts: AccountView[]
  fetchedAt: string
  savedBy?: CacheSource
  savedAt?: string
}
export function readConfig(): Config { try { return validateConfig(Storage.get(CONFIG_KEY)) } catch { return { ...DEFAULT_CONFIG } } }
export function identity(config: Config): string { return `${config.baseURL}|${config.revision || '0'}|${config.accountIDs.join(',')}` }
export function readCache(config: Config): Cache | null {
  try {
    const value = Storage.get<Cache>(CACHE_KEY)
    if (value?.version !== CACHE_VERSION || value.identity !== identity(config) || !Array.isArray(value.accounts) || !iso(value.fetchedAt)) return null
    const accounts = value.accounts.map(validateCachedAccount)
    if (accounts.some((x) => !x)) return null
    const savedBy = value.savedBy === 'intent' || value.savedBy === 'app' || value.savedBy === 'widget' ? value.savedBy : undefined
    const savedAt = iso(value.savedAt) || undefined
    return { ...value, accounts: accounts as AccountView[], ...(savedBy ? { savedBy } : {}), ...(savedAt ? { savedAt } : {}) }
  } catch { return null }
}
function readOrder(a: AccountView): number { return Date.parse(a.readStartedAt || a.fetchedAt) || 0 }
/** Returns matched cached accounts if an App Intent or main app JUST completed a clean write
 * within the short handoff window, avoiding redundant double-fetches right after Widget.reloadAll().
 */
export function freshHandoff(cache: Cache | null, accountIDs: number[], now = Date.now(), windowMs = 10_000): AccountView[] | null {
  if (!cache || (cache.savedBy !== 'intent' && cache.savedBy !== 'app') || !cache.savedAt) return null
  const savedAge = now - Date.parse(cache.savedAt)
  if (!Number.isFinite(savedAge) || savedAge < -5_000 || savedAge > windowMs) return null
  const matched = accountIDs.map((id) => cache.accounts.find((a) => a.id === id))
  if (matched.some((a) => !a || !!a.error || !!a.requestErrors?.length || !a.fetchedAt)) return null
  const valid = matched as AccountView[]
  if (valid.some((a) => { const age = now - Date.parse(a.fetchedAt); return !Number.isFinite(age) || age < -5_000 || age > windowMs })) return null
  return valid
}
/** Merge at commit time, not from a cache captured before the network request.
 * Request start orders slow responses: completion time alone can make an older
 * server response overwrite a newer one. Failed reads retain their prior times.
 * Best effort across hosts: Storage offers neither CAS nor a persistence flush.
 */
export function commitCache(
  config: Config,
  updates: AccountView[],
  fetchedAt: string,
  savedBy?: CacheSource,
): { saved: boolean; accounts: AccountView[] } {
  const latest = readCache(config)
  const byID = new Map((latest?.accounts || []).filter((a) => config.accountIDs.includes(a.id)).map((a) => [a.id, a]))
  for (const item of updates) {
    const a = validateCachedAccount(item)
    if (!a || !config.accountIDs.includes(a.id)) continue
    const prior = byID.get(a.id)
    if (!prior || readOrder(a) >= readOrder(prior)) { retainFailedAmounts(a, prior); byID.set(a.id, a) }
  }
  const accounts = [...byID.values()]
  const timestamp = iso(fetchedAt) || new Date().toISOString()
  try {
    const payload: Cache = {
      version: CACHE_VERSION,
      identity: identity(config),
      accounts,
      fetchedAt: timestamp,
      ...(savedBy ? { savedBy, savedAt: new Date().toISOString() } : {}),
    }
    return { saved: Storage.set(CACHE_KEY, payload), accounts }
  } catch { return { saved: false, accounts } }
}
export function saveCache(config: Config, accounts: AccountView[], fetchedAt: string, savedBy?: CacheSource): boolean {
  return commitCache(config, accounts, fetchedAt, savedBy).saved
}
