import { fetch } from 'scripting'
import {
  defaultConfig,
  parseConfig,
  demoSnapshot,
  iso,
  type Config,
  type Snapshot,
  type Node,
  type Family,
  selectedIDs,
  object,
  validID,
  capacity,
  type ProbeHistory,
} from './model'
import { KomariClient, errorMessage, withTimeout, type Fetcher } from './client'

export const CONFIG_KEY = 'komari.config.v1',
  CACHE_KEY = 'komari.snapshot.v1'
const AUTH_PREFIX = 'komari.auth.'

export type CacheSource = 'widget' | 'intent' | 'app'

export interface RefreshOptions {
  source?: CacheSource
  timeoutSeconds?: number
  retryTransient?: boolean
  signal?: AbortSignal
}

export function readConfig(): Config {
  try {
    return parseConfig(Storage.get(CONFIG_KEY))
  } catch {
    return { ...defaultConfig(), demo: false, revision: 'invalid' }
  }
}

function authKey(c: Config): string {
  return AUTH_PREFIX + encodeURIComponent(c.baseURL)
}

export function readToken(c: Config): string {
  if (c.demo) return ''
  const raw = Keychain.get(authKey(c))
  if (!raw) return ''
  const r = object(JSON.parse(raw))
  if (r.baseURL !== c.baseURL || typeof r.token !== 'string') {
    throw new Error('凭证配置无效')
  }
  return r.token
}

export function saveConfig(
  c: Config,
  token: string,
  initial?: Snapshot | null,
): void {
  const prior = readConfig()
  const connectionChanged =
    prior.demo !== c.demo ||
    prior.baseURL !== c.baseURL ||
    prior.revision !== c.revision ||
    !!token.trim()
  // Blank retains only the token bound to this exact server. Switching server cannot reuse another key.
  if (
    token.trim() &&
    !Keychain.set(
      authKey(c),
      JSON.stringify({ baseURL: c.baseURL, token: token.trim() }),
      { accessibility: 'first_unlock_this_device', synchronizable: false },
    )
  ) {
    throw new Error('凭证保存失败')
  }
  if (!Storage.set(CONFIG_KEY, c)) throw new Error('设置保存失败')
  if (initial && !c.demo && initial.transport !== 'demo' && initial.fetchedAt) {
    const now = new Date().toISOString()
    Storage.set(CACHE_KEY, {
      schema: 2,
      baseURL: c.baseURL,
      revision: c.revision,
      snapshot: initial,
      savedBy: 'app',
      savedAt: now,
    })
  } else if (connectionChanged) {
    Storage.set(CACHE_KEY, null)
  }
}

export function removeToken(c: Config): void {
  const key = authKey(c)
  if (Keychain.get(key) !== null && !Keychain.remove(key)) {
    throw new Error('凭证删除失败')
  }
  if (!Storage.set(CACHE_KEY, null)) throw new Error('缓存清理失败')
}

export function readCache(c: Config): Snapshot | null {
  try {
    const r = object(Storage.get(CACHE_KEY))
    const s = object(r.snapshot)
    if (
      r.revision !== c.revision ||
      r.baseURL !== c.baseURL ||
      !iso(s.fetchedAt) ||
      !Array.isArray(s.nodes) ||
      !['rpc', 'rest'].includes(String(s.transport))
    ) {
      return null
    }
    // Cache is generated locally from the wire allowlist; never accept a legacy schema.
    if (
      r.schema !== 2 ||
      s.nodes.some(
        (n) =>
          !n ||
          typeof n !== 'object' ||
          typeof n.id !== 'string' ||
          !Array.isArray(n.history),
      )
    ) {
      return null
    }
    return { ...(s as unknown as Snapshot), cached: true }
  } catch {
    return null
  }
}

/** Reuse a clean <10s snapshot written by an App Intent or Settings Save to avoid double-fetching. */
export function freshHandoff(
  c: Config,
  family: Family,
  parameter = '',
  now = Date.now(),
  windowMs = 10_000,
): Snapshot | null {
  if (c.demo) return null
  try {
    const r = object(Storage.get(CACHE_KEY))
    if (r.schema !== 2 || r.revision !== c.revision || r.baseURL !== c.baseURL) return null
    if (r.savedBy !== 'intent' && r.savedBy !== 'app') return null
    const savedAt = iso(r.savedAt)
    const cached = readCache(c)
    if (!savedAt || !cached || !cached.fetchedAt) return null
    const savedAge = now - Date.parse(savedAt)
    const fetchedAge = now - Date.parse(cached.fetchedAt)
    if (
      !Number.isFinite(savedAge) || savedAge < -5_000 || savedAge > windowMs ||
      !Number.isFinite(fetchedAge) || fetchedAge < -5_000 || fetchedAge > windowMs
    ) {
      return null
    }
    const ids = selectedIDs(c, cached.nodes, family, parameter)
    const targets = ids.map((id) => cached.nodes.find((n) => n.id === id))
    if (targets.some((n) => !n || !!n.error || !n.status)) return null
    return { ...cached, cached: false }
  } catch {
    return null
  }
}

export function initialSnapshot(c: Config): Snapshot {
  return c.demo
    ? demoSnapshot()
    : readCache(c) || {
        nodes: [],
        fetchedAt: '',
        transport: 'rpc',
        notice: c.baseURL ? '正在连接…' : '请在设置中填写 Komari 站点地址',
      }
}

const running = new Map<string, Promise<Snapshot>>()

export async function refresh(
  c: Config,
  family?: Family,
  parameter = '',
  quick = false,
  options: RefreshOptions = {},
): Promise<Snapshot> {
  if (c.demo) return demoSnapshot()
  const key =
    c.revision + '|' + (family || 'all') + '|' + parameter + '|' + quick
  if (!options.signal && running.has(key)) return running.get(key)!

  const job = (async () => {
    const cache = readCache(c)
    try {
      const token = readToken(c)
      const client = new KomariClient(c.baseURL, token, fetch as Fetcher, {
        timeoutSeconds: options.timeoutSeconds ?? 8,
        retryTransient: options.retryTransient,
        signal: options.signal,
      })
      // With an empty initial cache, selection is resolved after fetching the node list.
      let priorIDs = family
        ? parameter.trim()
          ? parameter.trim().split(/[,，\s]+/)
          : c.selections[family]
        : undefined
      if (priorIDs?.some((id) => !validID(id))) {
        throw new Error('组件参数只接受逗号分隔的 VPS UUID')
      }
      if (family && priorIDs) {
        priorIDs = [...new Set(priorIDs)].slice(0, capacity(family))
      }
      // Only Large widgets render sparkline trend charts; skip extra history RPCs for Small/Medium.
      const needWidgetHistory = !family || family === 'systemLarge'
      let fresh =
        quick && cache
          ? await client.update(cache)
          : await client.snapshot(
              priorIDs?.length ? priorIDs : undefined,
              needWidgetHistory,
            )

      // Keep site branding fresh; only download/decode /favicon.ico in the main app (not WidgetKit).
      if (!quick) {
        const oldSite = cache?.site
        fresh.site = { ...oldSite, ...fresh.site }
        if (
          !family &&
          (oldSite?.iconVersion !== 2 ||
            !oldSite?.iconCheckedAt ||
            Date.now() - Date.parse(oldSite.iconCheckedAt) >
              (oldSite.icon ? 6 * 3600_000 : 5 * 60_000))
        ) {
          fresh.site = {
            ...fresh.site,
            title: fresh.site?.title || '',
            iconCheckedAt: new Date().toISOString(),
            iconVersion: 2,
          }
          try {
            // Komari serves its uploaded/theme icon at this public, same-site route.
            const encoded = await withTimeout(async (signal) => {
              const response = await fetch(c.baseURL + '/favicon.ico', {
                method: 'GET',
                timeout: 4,
                signal,
                handleRedirect: async () => null,
              })
              if (
                response.ok &&
                (response.expectedContentLength ?? 0) <= 2 * 1024 ** 2
              ) {
                const data = await response.data()
                if (data.size <= 2 * 1024 ** 2) {
                  const icon = UIImage.fromData(data)?.preparingThumbnail({
                    width: 64,
                    height: 64,
                  })
                  return icon?.toPNGBase64String()
                }
              }
              return undefined
            }, 4, options.signal)
            if (encoded) fresh.site.icon = encoded
          } catch {
            /* Keep the previous decoded icon during transient errors. */
          }
        }
      }

      if (family === 'systemLarge') {
        const ids = selectedIDs(c, fresh.nodes, family, parameter)
        const chosen = fresh.nodes.filter((n) => ids.includes(n.id))
        if (client.mode === 'rpc' && !priorIDs?.length) {
          await Promise.all(
            chosen.map(async (n) => {
              try {
                n.history = await client.recent(n.id)
              } catch {}
            }),
          )
        }
      }

      if (readConfig().revision !== c.revision || readToken(c) !== token) {
        return {
          nodes: [],
          fetchedAt: '',
          transport: client.mode,
          notice: '配置已改变，请重新刷新',
        }
      }

      // Preserve prior status for unselected nodes in widget subset reads, AND merge prior
      // sparkline history during full refreshes so live curves aren't wiped every 60 seconds.
      if (cache) {
        fresh.nodes = fresh.nodes.map((n) => {
          const old = cache.nodes.find((o) => o.id === n.id)
          if (!old) return n
          if (family && !n.status && !n.error) {
            return { ...n, status: old.status, history: old.history }
          }
          if (old.history.length > n.history.length) {
            const byTime = new Map(old.history.map((s) => [s.time, s]))
            for (const s of n.history) byTime.set(s.time, s)
            const merged = [...byTime.values()]
              .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
              .slice(-240)
            return { ...n, history: merged }
          }
          return n
        })
      }

      const now = new Date().toISOString()
      const saved = Storage.set(CACHE_KEY, {
        schema: 2,
        baseURL: c.baseURL,
        revision: c.revision,
        snapshot: fresh,
        ...(options.source ? { savedBy: options.source, savedAt: now } : {}),
      })
      if (!saved) {
        fresh.notice = [fresh.notice, '本机缓存保存失败']
          .filter(Boolean)
          .join(' · ')
      }
      return fresh
    } catch (e) {
      if (readConfig().revision !== c.revision) {
        return {
          nodes: [],
          fetchedAt: '',
          transport: 'rpc',
          notice: '配置已改变，请重新刷新',
        }
      }
      return cache
        ? { ...cache, cached: true, notice: errorMessage(e) + ' · 保留旧快照' }
        : {
            nodes: [],
            fetchedAt: '',
            transport: 'rpc',
            notice: errorMessage(e),
          }
    }
  })()

  if (!options.signal) {
    running.set(key, job)
    try {
      return await job
    } finally {
      if (running.get(key) === job) running.delete(key)
    }
  }
  return job
}

export async function loadHistory(
  c: Config,
  n: Node,
  hours: number,
  mode: 'rpc' | 'rest' | 'demo',
) {
  if (readConfig().revision !== c.revision) return []
  if (c.demo) return n.history
  const token = readToken(c),
    client = new KomariClient(c.baseURL, token, fetch as Fetcher, {
      retryTransient: true,
    })
  client.mode = mode === 'rest' ? 'rest' : 'rpc'
  const result = await client.history(n.id, hours)
  return readConfig().revision === c.revision && readToken(c) === token
    ? result
    : []
}

export async function loadProbes(
  c: Config,
  n: Node,
  hours: number,
  mode: Snapshot['transport'],
): Promise<ProbeHistory[]> {
  if (readConfig().revision !== c.revision) return []
  if (c.demo) {
    return (n.status?.ping || []).map((p) => ({
      ...p,
      points: n.history.map((s, i) => ({
        time: s.time,
        value:
          i === 9 ? null : Math.max(0, (p.avg || 0) + Math.sin(i * 0.8) * 4),
      })),
    }))
  }
  const token = readToken(c),
    client = new KomariClient(c.baseURL, token, fetch as Fetcher, {
      retryTransient: true,
    })
  client.mode = mode === 'rest' ? 'rest' : 'rpc'
  const result = await client.probes(n.id, hours)
  return readConfig().revision === c.revision && readToken(c) === token
    ? result
    : []
}
