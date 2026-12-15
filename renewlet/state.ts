import { fetch, Widget } from 'scripting'
import { clearLogos, prepareLogos } from './icons'
import { clearCategories, prepareDisplayData } from './display-data'
import {
  RenewletClient,
  ClientError,
  errorMessage,
  type Credential,
  type Fetcher,
  type ClientOptions,
} from './client'
import {
  defaultConfig,
  parseConfig,
  object,
  demoSnapshot,
  parseSubscription,
  formPayload,
  changedPayload,
  sorts,
  type Sort,
  type Config,
  type Snapshot,
  type Subscription,
} from './model'

const CONFIG = 'renewlet.config.v1',
  CACHE = 'renewlet.snapshot.v1',
  DEMO = 'renewlet.demo.v1',
  SORT = 'renewlet.sort.v1'

export type CacheSource = 'widget' | 'intent' | 'app'
export interface SavedLogin {
  email: string
  password: string
}

function store(key: string, value: unknown) {
  if (!Storage.set(key, value)) throw new ClientError('本机保存失败，请重试')
}

export function readConfig(): Config {
  try {
    return parseConfig(Storage.get(CONFIG))
  } catch {
    return { ...defaultConfig(), mode: 'public', revision: 'invalid' }
  }
}

export function readSort(): Sort {
  const s = Storage.get(SORT)
  return typeof s === 'string' && Object.hasOwn(sorts, s) ? (s as Sort) : 'due'
}

export function saveSort(s: Sort) {
  store(SORT, s)
}

function authKey(c: Config) {
  return 'renewlet.auth.' + encodeURIComponent(c.baseURL) + '.' + c.mode
}

function loginKey(baseURL: string) {
  return 'renewlet.login.' + encodeURIComponent(baseURL)
}

export function savedLogin(baseURL: string): SavedLogin | null {
  if (!baseURL) return null
  try {
    const raw = Keychain.get(loginKey(baseURL))
    if (!raw) return null
    const r = object(JSON.parse(raw))
    if (
      r.baseURL === baseURL &&
      typeof r.email === 'string' &&
      r.email.trim() &&
      typeof r.password === 'string' &&
      r.password.length > 0
    ) {
      return { email: r.email.trim(), password: r.password }
    }
  } catch {}
  return null
}

export function saveLogin(baseURL: string, login: SavedLogin): boolean {
  if (!baseURL || !login.email.trim() || !login.password) return false
  return Keychain.set(
    loginKey(baseURL),
    JSON.stringify({
      baseURL,
      email: login.email.trim(),
      password: login.password,
    }),
    { accessibility: 'first_unlock_this_device', synchronizable: false },
  )
}

export function clearSavedLogin(baseURL: string): boolean {
  if (!baseURL) return true
  const k = loginKey(baseURL)
  return Keychain.get(k) === null ? true : Keychain.remove(k)
}

export function credential(c: Config): Credential | null {
  if (c.mode === 'demo') return null
  const raw = Keychain.get(authKey(c))
  if (!raw) return null
  const r = object(JSON.parse(raw))
  return r.baseURL === c.baseURL && r.mode === c.mode
    ? (r.credential as Credential)
    : null
}

function persistCredential(c: Config, secret: Credential): boolean {
  return Keychain.set(
    authKey(c),
    JSON.stringify({ baseURL: c.baseURL, mode: c.mode, credential: secret }),
    { accessibility: 'first_unlock_this_device', synchronizable: false },
  )
}

export function saveConnection(
  c: Config,
  secret?: Credential,
  initialSubscriptions?: Subscription[],
  options?: { rememberLogin?: SavedLogin | null },
) {
  const prior = readConfig()
  const connectionChanged =
    prior.baseURL !== c.baseURL ||
    prior.mode !== c.mode ||
    prior.revision !== c.revision ||
    !!secret
  if (c.mode !== 'demo' && secret && !persistCredential(c, secret)) {
    throw new ClientError('钥匙串保存失败')
  }
  if (c.mode === 'session' && options?.rememberLogin) {
    if (!saveLogin(c.baseURL, options.rememberLogin)) {
      throw new ClientError('钥匙串保存账号密码失败')
    }
  } else if (options?.rememberLogin === null && c.baseURL) {
    clearSavedLogin(c.baseURL)
  }
  store(CONFIG, c)
  if (Array.isArray(initialSubscriptions) && c.mode !== 'demo') {
    const now = new Date().toISOString()
    store(CACHE, {
      revision: c.revision,
      fetchedAt: now,
      subscriptions: initialSubscriptions,
      savedBy: 'app',
      savedAt: now,
    })
  } else if (connectionChanged) {
    store(CACHE, null)
  }
  if (prior.baseURL !== c.baseURL || prior.mode !== c.mode || prior.revision !== c.revision) {
    clearLogos()
    clearCategories()
  }
  Widget.reloadAll()
}

const relogins = new Map<string, Promise<Credential | null>>()

export async function autoRelogin(
  c: Config,
  options: Pick<ClientOptions, 'timeoutSeconds' | 'signal'> = {},
): Promise<Credential | null> {
  if (c.mode !== 'session' || !c.baseURL) return null
  const login = savedLogin(c.baseURL)
  if (!login) return null
  const key = c.baseURL + '|' + c.revision
  if (!options.signal && relogins.has(key)) return relogins.get(key)!
  const job = (async (): Promise<Credential | null> => {
    try {
      const result = await new RenewletClient(
        c.baseURL,
        null,
        fetch as Fetcher,
        {
          timeoutSeconds: options.timeoutSeconds ?? 12,
          signal: options.signal,
        },
      ).login(login.email, login.password)
      if (result.ticket) {
        throw new ClientError(
          '登录会话已过期且账户开启了两步验证，请打开设置重新登录',
        )
      }
      if (!result.credential) return null
      if (readConfig().revision === c.revision) {
        try {
          persistCredential(c, result.credential)
        } catch {}
      }
      return result.credential
    } catch (e) {
      if (e instanceof ClientError) {
        if (e.status === 401) {
          throw new ClientError(
            '记住的账号或密码已失效，请打开设置重新登录',
            { status: 401 },
          )
        }
        if (e.status === 403) {
          throw new ClientError(
            '自动重登被站点拦截（可能开启了 Turnstile 验证），请打开设置重新登录',
            { status: 403 },
          )
        }
      }
      throw e
    }
  })()
  if (!options.signal) {
    relogins.set(key, job)
    job.finally(() => {
      if (relogins.get(key) === job) relogins.delete(key)
    })
  }
  return job
}

export function client(c: Config, options: ClientOptions = {}) {
  const canRelogin = c.mode === 'session' && !!savedLogin(c.baseURL)
  return new RenewletClient(c.baseURL, credential(c), fetch as Fetcher, {
    ...options,
    onCredentialUpdated: (next) => {
      if (readConfig().revision === c.revision) {
        try { persistCredential(c, next) } catch {}
      }
    },
    ...(canRelogin
      ? {
          onRelogin: () =>
            autoRelogin(c, {
              timeoutSeconds: options.timeoutSeconds,
              signal: options.signal,
            }),
        }
      : {}),
  })
}

async function activeSessionCredential(c: Config): Promise<Credential | null> {
  const current = credential(c)
  if (c.mode !== 'session') return current
  const exp = current?.expiresAt ? Date.parse(current.expiresAt) : NaN
  if (current?.session && Number.isFinite(exp) && exp > Date.now()) return current
  try {
    return (await autoRelogin(c)) || current
  } catch {
    return current
  }
}

export async function loadLogos(c: Config, list: Subscription[]) {
  try {
    await prepareLogos(c, list, await activeSessionCredential(c))
  } catch {}
}

export async function loadDisplayData(c: Config) {
  try {
    await prepareDisplayData(c, await activeSessionCredential(c))
  } catch {}
}

export function initial(c = readConfig()): Snapshot {
  try {
    const raw = object(Storage.get(c.mode === 'demo' ? DEMO : CACHE))
    if (
      (c.mode === 'demo' || raw.revision === c.revision) &&
      Array.isArray(raw.subscriptions) &&
      typeof raw.fetchedAt === 'string' &&
      Number.isFinite(Date.parse(raw.fetchedAt))
    ) {
      return {
        subscriptions: raw.subscriptions.map(parseSubscription),
        fetchedAt: raw.fetchedAt,
        cached: c.mode !== 'demo',
        notice: c.mode === 'demo' ? '演示数据 · 非真实账单' : undefined,
      }
    }
  } catch {}
  return c.mode === 'demo'
    ? demoSnapshot(c.zone)
    : { subscriptions: [], fetchedAt: '', notice: '打开设置连接你的 Renewlet' }
}

/** Reuse a clean <10s snapshot just written by an App Intent or main app save to prevent double-fetches. */
export function freshHandoff(c = readConfig(), now = Date.now(), windowMs = 10_000): Snapshot | null {
  if (c.mode === 'demo') return null
  try {
    const raw = object(Storage.get(CACHE))
    if (raw.revision !== c.revision) return null
    if (raw.savedBy !== 'intent' && raw.savedBy !== 'app') return null
    if (typeof raw.savedAt !== 'string' || typeof raw.fetchedAt !== 'string') return null
    const savedAge = now - Date.parse(raw.savedAt)
    const fetchedAge = now - Date.parse(raw.fetchedAt)
    if (
      !Number.isFinite(savedAge) || savedAge < -5_000 || savedAge > windowMs ||
      !Number.isFinite(fetchedAge) || fetchedAge < -5_000 || fetchedAge > windowMs ||
      !Array.isArray(raw.subscriptions)
    ) {
      return null
    }
    return {
      subscriptions: raw.subscriptions.map(parseSubscription),
      fetchedAt: raw.fetchedAt,
      cached: false,
    }
  } catch {
    return null
  }
}

const pending = new Map<string, Promise<Snapshot>>()
let generation = 0

export interface RefreshOptions {
  source?: CacheSource
  timeoutSeconds?: number
  retryTransient?: boolean
  signal?: AbortSignal
}

export function refresh(c = readConfig(), options: RefreshOptions = {}): Promise<Snapshot> {
  if (c.mode === 'demo') return Promise.resolve(initial(c))
  const requestKey = c.revision + ':' + generation
  if (!options.signal && pending.has(requestKey)) return pending.get(requestKey)!
  const start = generation
  const job = (async () => {
    try {
      const subscriptions = await client(c, {
        timeoutSeconds: options.timeoutSeconds ?? 12,
        retryTransient: options.retryTransient ?? true,
        signal: options.signal,
      }).list()
      if (readConfig().revision !== c.revision || generation !== start) {
        return initial(readConfig())
      }
      const now = new Date().toISOString()
      const snap: Snapshot = { subscriptions, fetchedAt: now }
      store(CACHE, {
        ...snap,
        revision: c.revision,
        ...(options.source ? { savedBy: options.source, savedAt: now } : {}),
      })
      return snap
    } catch (e) {
      return { ...initial(c), cached: true, notice: errorMessage(e) }
    }
  })()
  if (!options.signal) {
    pending.set(requestKey, job)
    job.finally(() => {
      if (pending.get(requestKey) === job) pending.delete(requestKey)
    })
  }
  return job
}

export async function detail(c: Config, id: string): Promise<Subscription> {
  if (c.mode === 'demo') {
    const s = initial(c).subscriptions.find((s) => s.id === id)
    if (!s) throw new ClientError('订阅已不存在')
    return s
  }
  const s = await client(c, { retryTransient: true }).detail(id)
  if (readConfig().revision !== c.revision) {
    throw new ClientError('连接设置已改变，请返回列表刷新')
  }
  return s
}

let writing = false
export async function save(
  c: Config,
  before: Subscription | null,
  after: Subscription,
): Promise<Subscription> {
  if (writing) throw new ClientError('正在保存，请稍候')
  if (readConfig().revision !== c.revision) {
    throw new ClientError('连接设置已改变，请重新打开表单')
  }
  writing = true
  try {
    const prior = initial(c)
    const payload = before
      ? changedPayload(before, after)
      : {
          ...formPayload(after),
          pinned: false,
          publicHidden: false,
          repeatReminderEnabled: false,
          repeatReminderInterval: '1h',
          repeatReminderWindow: '72h',
        }
    if (before && !Object.keys(payload).length) return before
    let saved: Subscription
    if (c.mode === 'demo') {
      saved = {
        ...after,
        id: before?.id || 'demo-' + Date.now(),
        updatedAt: new Date().toISOString(),
      }
      const s = initial(c)
      s.subscriptions = before
        ? s.subscriptions.map((x) => (x.id === before.id ? saved : x))
        : [...s.subscriptions, saved]
      store(DEMO, { ...s, fetchedAt: new Date().toISOString() })
    } else {
      if (c.mode !== 'session') {
        throw new ClientError('Public API Token 仅可读取，请登录后编辑')
      }
      // Fetch full detail before PATCH, and reject concurrent remote changes.
      if (before) {
        const fresh = await detail(c, before.id)
        if (
          JSON.stringify(formPayload(fresh)) !==
            JSON.stringify(formPayload(before)) ||
          fresh.updatedAt !== before.updatedAt
        ) {
          throw new ClientError(
            '这笔订阅已在其他设备更新，请返回详情重新读取后编辑',
          )
        }
      }
      saved = await client(c).save(before?.id || null, payload)
      generation++
      // Keep other subscriptions at their original snapshot time, while updating this confirmed write.
      // An old in-flight list must not overwrite it. Never cache into a newly selected account.
      if (readConfig().revision === c.revision) {
        Storage.set(CACHE, {
          revision: c.revision,
          fetchedAt: prior.fetchedAt || new Date().toISOString(),
          subscriptions: before
            ? prior.subscriptions.map((s) => (s.id === saved.id ? saved : s))
            : [...prior.subscriptions, saved],
        })
      }
    }
    Widget.reloadAll()
    return saved
  } finally {
    writing = false
  }
}

export async function disconnect(c: Config) {
  if (c.mode === 'session' && credential(c)) await client(c).logout()
  forget(c)
}

export function forget(c: Config) {
  const key = authKey(c)
  if (Keychain.get(key) !== null && !Keychain.remove(key)) {
    throw new ClientError('钥匙串移除失败')
  }
  if (!clearSavedLogin(c.baseURL)) {
    throw new ClientError('钥匙串移除失败')
  }
  generation++
  clearLogos()
  clearCategories()
  store(CACHE, null)
  store(CONFIG, { ...c, revision: String(Date.now()) })
  Widget.reloadAll()
}

export function resetDemo() {
  store(DEMO, null)
  Widget.reloadAll()
}
