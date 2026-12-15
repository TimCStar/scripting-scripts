import {
  normalizeURL,
  object,
  parseSubscription,
  type Subscription,
} from './model'

export interface Credential {
  mode: 'public' | 'session'
  token?: string
  session?: string
  csrf?: string
  expiresAt?: string
}

export interface RedirectRequest {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: unknown
  cookies?: unknown[]
}

export interface Reply {
  ok: boolean
  status: number
  cookies?: { name: string; value: string }[]
  headers?: Record<string, string> | { get?: (name: string) => string | null }
  json(): Promise<unknown>
}

export type Fetcher = (
  url: string,
  init: {
    method: string
    headers: Record<string, string>
    body?: string
    timeout: number
    signal?: AbortSignal
    handleRedirect: (redirect?: RedirectRequest) => Promise<RedirectRequest | null>
  },
) => Promise<Reply>

export interface ClientOptions {
  timeoutSeconds?: number
  retryTransient?: boolean
  signal?: AbortSignal
  onCredentialUpdated?: (credential: Credential) => void
  onRelogin?: () => Promise<Credential | null>
}

export class ClientError extends Error {
  readonly status?: number
  readonly retryable?: boolean
  constructor(message: string, opts?: { status?: number; retryable?: boolean }) {
    super(message)
    this.status = opts?.status
    this.retryable = opts?.retryable
  }
}

function errNameOf(e: unknown): string {
  const name = object(e).name
  return typeof name === 'string' ? name : ''
}

function redactDiagnostic(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/gi, '<url>')
    .replace(/\bBearer\s+\S+/gi, 'Bearer <redacted>')
    .replace(/\brlt_[A-Za-z0-9_-]+/g, '<token>')
    .replace(/renewlet_(?:session|csrf)=[^;\s]+/gi, '<cookie>')
    .replace(/\?[^\s)]+/g, '')
    .replace(/[A-Za-z0-9_-]{28,}/g, '<redacted>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96)
}

export function describeTransportError(e: unknown): string {
  const rec = object(e)
  const name = errNameOf(e)
  const rawMsg =
    typeof rec.message === 'string'
      ? rec.message
      : typeof e === 'string'
        ? e
        : ''
  const code =
    typeof rec.code === 'string' || typeof rec.code === 'number'
      ? String(rec.code)
      : ''
  const detail = redactDiagnostic(
    [name && name !== 'Error' ? name : '', code ? `#${code}` : '', rawMsg]
      .filter(Boolean)
      .join(': '),
  )
  const lower = `${name} ${code} ${rawMsg}`.toLowerCase()
  const base =
    /timed?\s*out|-1001\b/.test(lower)
      ? '请求超时，请检查网络或代理'
      : /ssl|tls|cert|trust|-120[0-6]\b/.test(lower)
        ? 'TLS / 证书校验失败，请检查代理 MITM 或站点证书'
        : /hostname|dns|nxdomain|not be found|-1003\b/.test(lower)
          ? '域名解析失败，请检查 DNS 或代理规则'
          : /connection was lost|reset|broken pipe|eof|-1005\b/.test(lower)
            ? 'HTTPS 连接中断，请检查代理节点或网络'
            : /offline|could not connect|network is down|-1004\b|-1009\b/.test(lower)
              ? '无法连接服务器，请检查网络或代理设置'
              : /bytestring|invalid header|header value/.test(lower)
                ? '请求头含非法字符，请重新复制纯英文 Token'
                : 'HTTPS 网络请求失败，请检查地址、证书、网络或代理设置'
  return detail ? `${base}（${detail}）` : base
}

export function cleanPublicToken(raw: string): string {
  return raw
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .trim()
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, '')
    .trim()
}

export function errorMessage(e: unknown): string {
  if (e instanceof ClientError) return e.message
  const name = errNameOf(e)
  if (name === 'TimeoutError' || name === 'AbortError') {
    return '请求超时，请检查网络或服务器'
  }
  if (e instanceof SyntaxError) {
    return '服务器返回非 JSON 响应，请检查站点地址或站点验证'
  }
  if (e instanceof Error && /^(请输入|订阅响应|金额)/.test(e.message)) {
    return e.message
  }
  if (e instanceof TypeError) {
    return describeTransportError(e)
  }
  return '连接或数据校验失败，请检查网络和站点版本'
}

function timeoutError(seconds: number): ClientError {
  const err = new ClientError(`请求超时（${seconds} 秒），请检查网络或服务器`)
  err.name = 'TimeoutError'
  return err
}

/** Bound both native fetch and JSON decoding so stalled connections never freeze the UI or widget. */
export async function withTimeout<T>(
  operation: (signal?: AbortSignal) => Promise<T>,
  seconds: number,
  outerSignal?: AbortSignal,
): Promise<T> {
  if (outerSignal?.aborted) throw timeoutError(seconds)
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined
  const onOuterAbort = () => controller?.abort()
  outerSignal?.addEventListener?.('abort', onOuterAbort, { once: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation(controller?.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          controller?.abort()
          reject(timeoutError(seconds))
        }, Math.max(100, seconds * 1000))
      }),
      ...(outerSignal
        ? [new Promise<T>((_, reject) => {
            outerSignal.addEventListener?.('abort', () => reject(timeoutError(seconds)), { once: true })
          })]
        : []),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    outerSignal?.removeEventListener?.('abort', onOuterAbort)
  }
}

function sameOriginRedirect(baseURL: string, method: string, headers: Record<string, string>) {
  const baseOrigin = new URL(baseURL).origin
  let hops = 0
  return async (redirect?: RedirectRequest): Promise<RedirectRequest | null> => {
    if (!redirect || typeof redirect.url !== 'string') return null
    if (method !== 'GET' || ++hops > 3) return null
    try {
      const target = new URL(redirect.url, baseURL)
      if (target.protocol !== 'https:' || target.origin !== baseOrigin) return null
      return {
        url: target.toString(),
        method: 'GET',
        headers: { ...headers },
        cookies: [],
      }
    } catch {
      return null
    }
  }
}

function extractCookies(response: Reply): { name: string; value: string }[] {
  if (Array.isArray(response.cookies) && response.cookies.length) return response.cookies
  const hdrs = response.headers
  let raw = ''
  if (hdrs && typeof (hdrs as { get?: unknown }).get === 'function') {
    raw = (hdrs as { get: (k: string) => string | null }).get('set-cookie') || ''
  } else if (hdrs && typeof hdrs === 'object') {
    for (const [k, v] of Object.entries(hdrs)) {
      if (k.toLowerCase() === 'set-cookie' && typeof v === 'string') raw = v
    }
  }
  if (!raw) return []
  const result: { name: string; value: string }[] = []
  for (const name of ['renewlet_session', 'renewlet_csrf']) {
    const match = new RegExp(`(?:^|,\\s*)${name}=([^;\\s,]+)`).exec(raw)
    if (match) result.push({ name, value: match[1] })
  }
  return result
}

export class RenewletClient {
  readonly baseURL: string
  constructor(
    baseURL: string,
    public credential: Credential | null,
    readonly fetcher: Fetcher,
    readonly options: ClientOptions = {},
  ) {
    this.baseURL = normalizeURL(baseURL)
  }

  private async requestOnce(
    path: string,
    method: string,
    body: unknown,
    anonymous: boolean,
  ): Promise<{ data: Record<string, any>; response: Reply }> {
    const c = anonymous ? null : this.credential
    const timeoutSeconds = this.options.timeoutSeconds ?? 12
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Renewlet-Locale': 'zh-CN',
      'Cache-Control': 'no-cache, no-store, max-age=0',
      Pragma: 'no-cache',
    }
    if (c?.mode === 'public') {
      if (method !== 'GET' || !path.startsWith('/api/public/v1/')) {
        throw new ClientError('Public API Token 仅可读取，请在设置中登录后编辑')
      }
      const token = cleanPublicToken(c.token || '')
      if (!token) {
        throw new ClientError('请保存有效的 Public API Token')
      }
      if (/…|\.\.\./.test(token)) {
        throw new ClientError(
          '检测到省略号：不能复制列表中截断的 Token 前缀，请在 Renewlet 新建 Token 时复制完整明文',
        )
      }
      if (!/^[\x21-\x7e]+$/.test(token)) {
        throw new ClientError(
          'Public API Token 含空格或非 ASCII 字符，请重新复制完整明文',
        )
      }
      headers.Authorization = 'Bearer ' + token
    } else if (c?.mode === 'session') {
      if (!c.session || !c.csrf || /[;\s]/.test(c.session + c.csrf)) {
        throw new ClientError('请重新登录 Renewlet', { status: 401 })
      }
      if (
        !c.expiresAt ||
        Date.parse(c.expiresAt) <= Date.now() ||
        !Number.isFinite(Date.parse(c.expiresAt))
      ) {
        throw new ClientError('登录会话已过期，请重新登录', { status: 401 })
      }
      headers.Cookie = `renewlet_session=${c.session}; renewlet_csrf=${c.csrf}`
      if (method !== 'GET') headers['X-Renewlet-CSRF'] = c.csrf
    } else if (!anonymous) {
      throw new ClientError('尚未连接，请打开设置', { status: 401 })
    }
    if (method !== 'GET') headers.Origin = new URL(this.baseURL).origin
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    return withTimeout(async (signal) => {
      const init: Parameters<Fetcher>[1] = {
        method,
        headers,
        timeout: timeoutSeconds + 2,
        handleRedirect: sameOriginRedirect(this.baseURL, method, headers),
      }
      if (body !== undefined) init.body = JSON.stringify(body)
      if (signal) init.signal = signal
      let response: Reply
      const doFetch = this.fetcher
      try {
        response = await doFetch(this.baseURL + path, init)
      } catch (err) {
        const name = errNameOf(err)
        if (err instanceof ClientError || name === 'TimeoutError' || name === 'AbortError') {
          throw err
        }
        throw new ClientError(describeTransportError(err), { retryable: true })
      }
      // Never surface arbitrary server text: it may contain credentials or proxy diagnostics.
      if (!response.ok) {
        throw new ClientError(
          response.status === 401
            ? '凭证无效或已过期，请重新登录 / 检查 Token'
            : response.status === 403
              ? '访问被拒绝：检查 CSRF、站点权限或 Turnstile 设置'
              : response.status === 404
                ? '接口不存在：需要兼容 Renewlet 0.3.30 的站点'
                : response.status === 429
                  ? '请求过于频繁，请稍后再试'
                  : response.status >= 500
                    ? 'Renewlet 服务器暂不可用'
                    : `请求未成功（HTTP ${response.status}）`,
          { status: response.status, retryable: response.status === 502 || response.status === 504 },
        )
      }
      let parsedBody: unknown
      try {
        parsedBody = await response.json()
      } catch (err) {
        if (
          err instanceof ClientError ||
          (err instanceof Error &&
            (err.name === 'TimeoutError' || err.name === 'AbortError'))
        ) {
          throw err
        }
        throw new ClientError(
          '服务器返回非 JSON 响应，请检查站点地址或站点验证',
        )
      }
      const raw = object(parsedBody)
      if (raw.ok !== true || !raw.data || typeof raw.data !== 'object') {
        throw new ClientError('响应格式不兼容，请检查站点版本')
      }
      // Capture sliding session cookie renewal from authenticated responses.
      if (c?.mode === 'session' && this.options.onCredentialUpdated) {
        const cookies = extractCookies(response)
        const nextSession = cookies.find((x) => x.name === 'renewlet_session')?.value
        const nextCsrf = cookies.find((x) => x.name === 'renewlet_csrf')?.value
        const nextExpires = object(object(raw.data).session).expiresAt
        if (
          (nextSession && nextSession !== c.session) ||
          (nextCsrf && nextCsrf !== c.csrf) ||
          (typeof nextExpires === 'string' && Number.isFinite(Date.parse(nextExpires)) && nextExpires !== c.expiresAt)
        ) {
          const updated: Credential = {
            mode: 'session',
            session: nextSession || c.session,
            csrf: nextCsrf || c.csrf,
            expiresAt: typeof nextExpires === 'string' && Number.isFinite(Date.parse(nextExpires)) ? nextExpires : c.expiresAt,
          }
          this.credential = updated
          this.options.onCredentialUpdated(updated)
        }
      }
      return { data: object(raw.data), response }
    }, timeoutSeconds, this.options.signal)
  }

  private async request(
    path: string,
    method = 'GET',
    body?: unknown,
    anonymous = false,
  ): Promise<{ data: Record<string, any>; response: Reply }> {
    let relogged = false
    if (!anonymous && this.options.onRelogin && !this.options.signal?.aborted) {
      const c = this.credential
      const exp = c?.mode === 'session' && c.expiresAt ? Date.parse(c.expiresAt) : NaN
      const missingOrExpired =
        !c ||
        (c.mode === 'session' &&
          (!c.session || !c.csrf || !Number.isFinite(exp) || exp <= Date.now()))
      const expiringSoon =
        c?.mode === 'session' &&
        !missingOrExpired &&
        Number.isFinite(exp) &&
        exp - Date.now() < 24 * 3600 * 1000
      if (missingOrExpired) {
        const fresh = await this.options.onRelogin()
        if (fresh) {
          this.credential = fresh
          relogged = true
        }
      } else if (expiringSoon) {
        try {
          const fresh = await this.options.onRelogin()
          if (fresh) {
            this.credential = fresh
            relogged = true
          }
        } catch {
          /* Keep using the still-valid session if proactive refresh hits a transient snag. */
        }
      }
    }

    try {
      return await this.requestOnce(path, method, body, anonymous)
    } catch (e) {
      if (
        !anonymous &&
        !relogged &&
        this.options.onRelogin &&
        !this.options.signal?.aborted &&
        e instanceof ClientError &&
        e.status === 401 &&
        (!this.credential || this.credential.mode === 'session')
      ) {
        const fresh = await this.options.onRelogin()
        if (fresh) {
          this.credential = fresh
          return this.requestOnce(path, method, body, anonymous)
        }
      }
      const canRetry =
        this.options.retryTransient === true &&
        method === 'GET' &&
        !this.options.signal?.aborted &&
        ((e instanceof ClientError && e.retryable === true) || e instanceof TypeError)
      if (!canRetry) throw e
      await new Promise((r) => setTimeout(r, 250))
      if (this.options.signal?.aborted) throw timeoutError(this.options.timeoutSeconds ?? 12)
      return this.requestOnce(path, method, body, anonymous)
    }
  }

  private prefix() {
    return this.credential?.mode === 'public'
      ? '/api/public/v1/subscriptions'
      : '/api/app/subscriptions'
  }

  private parseRow(row: unknown): Subscription {
    try {
      return parseSubscription(row)
    } catch (err) {
      throw new ClientError(
        err instanceof Error && err.message
          ? err.message
          : '订阅响应格式不兼容',
      )
    }
  }

  async list(): Promise<Subscription[]> {
    const result: Subscription[] = [],
      ids = new Set<string>(),
      cursors = new Set<string>()
    let cursor: string | null = null
    for (let page = 0; page < 500; page++) {
      const { data } = await this.request(
        this.prefix() +
          '?limit=100' +
          (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''),
      )
      if (
        !Array.isArray(data.subscriptions) ||
        !(data.nextCursor === null || typeof data.nextCursor === 'string')
      ) {
        throw new ClientError('分页响应格式不兼容')
      }
      for (const row of data.subscriptions) {
        const s = this.parseRow(row)
        if (!ids.has(s.id)) {
          ids.add(s.id)
          result.push(s)
        }
      }
      if (data.nextCursor === null) return result
      if (!data.nextCursor || cursors.has(data.nextCursor)) {
        throw new ClientError('服务器返回了重复分页游标，请重试')
      }
      cursor = data.nextCursor
      cursors.add(cursor!)
    }
    throw new ClientError('订阅分页过多，请使用网页查看')
  }

  async detail(id: string): Promise<Subscription> {
    if (!id) throw new ClientError('订阅 ID 不能为空')
    const { data } = await this.request(
      this.prefix() + '/' + encodeURIComponent(id),
    )
    return this.parseRow(data.subscription)
  }

  async displayConfig(): Promise<{
    categories: unknown[]
    paymentMethods: unknown[]
  }> {
    const { data } = await this.request('/api/app/custom-config')
    const config = object(data.config)
    if (!Array.isArray(config.categories)) {
      throw new ClientError('分类配置格式不兼容')
    }
    return {
      categories: config.categories.slice(0, 200),
      paymentMethods: Array.isArray(config.paymentMethods)
        ? config.paymentMethods.slice(0, 200)
        : [],
    }
  }

  async save(
    id: string | null,
    payload: Record<string, unknown>,
  ): Promise<Subscription> {
    if (
      this.credential?.mode === 'public' ||
      (!this.credential && !this.options.onRelogin)
    ) {
      throw new ClientError('添加或编辑需要登录会话')
    }
    const { data } = await this.request(
      '/api/app/subscriptions' + (id ? '/' + encodeURIComponent(id) : ''),
      id ? 'PATCH' : 'POST',
      payload,
    )
    return this.parseRow(data.subscription)
  }

  async login(
    email: string,
    password: string,
  ): Promise<{ credential?: Credential; ticket?: string; methods?: string[] }> {
    const { data, response } = await this.request(
      '/api/app/auth/login',
      'POST',
      { email: email.trim(), password },
      true,
    )
    if (data.type === 'mfa_required' && typeof data.ticketId === 'string') {
      return { ticket: data.ticketId, methods: data.methods }
    }
    return { credential: this.sessionFrom(data, response) }
  }

  async verify(
    ticketId: string,
    code: string,
    method: 'totp' | 'recovery_code',
  ): Promise<Credential> {
    const { data, response } = await this.request(
      '/api/app/auth/mfa/verify',
      'POST',
      { ticketId, code: code.trim(), method },
      true,
    )
    return this.sessionFrom(data, response)
  }

  private sessionFrom(data: Record<string, any>, response: Reply): Credential {
    const cookies = extractCookies(response)
    const session = cookies.find((c) => c.name === 'renewlet_session')?.value,
      csrf = cookies.find((c) => c.name === 'renewlet_csrf')?.value,
      expiresAt = object(data.session).expiresAt
    if (
      data.type !== 'session' ||
      !session ||
      !csrf ||
      !Number.isFinite(Date.parse(expiresAt))
    ) {
      throw new ClientError('未收到登录 Cookie，请检查站点反向代理')
    }
    return { mode: 'session', session, csrf, expiresAt }
  }

  async logout(): Promise<void> {
    await this.request('/api/app/auth/logout', 'POST')
  }
}
