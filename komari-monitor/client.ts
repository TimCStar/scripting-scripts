import {
  object,
  normalizeURL,
  normalizeNodes,
  normalizeStatus,
  normalizeHistory,
  normalizePingRecords,
  normalizeProbeHistory,
  ratio,
  sample,
  text,
  type Snapshot,
  type Sample,
} from './model'

export interface RedirectRequest {
  url: string
  method?: string
  headers?: Record<string, string>
  body?: unknown
  cookies?: unknown[]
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
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>

export interface ClientOptions {
  timeoutSeconds?: number
  retryTransient?: boolean
  signal?: AbortSignal
}

class APIError extends Error {
  code: number
  retryable?: boolean
  constructor(message: string, code = 0, retryable = false) {
    super(message)
    this.code = code
    this.retryable = retryable
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof APIError
    ? e.message
    : object(e).name === 'AbortError' || object(e).name === 'TimeoutError'
      ? '请求超时或已取消，请检查网络或服务器'
      : e instanceof Error &&
          /^(节点|历史|请输入|地址|请填写|所选|组件)/.test(e.message)
        ? e.message
        : '连接失败或响应无效，请检查网络、地址和凭证'
}

/** Bound both the native fetch and body decoding; some hosts only time out headers. */
export async function withTimeout<T>(
  operation: (signal?: AbortSignal) => Promise<T>,
  seconds: number,
  outerSignal?: AbortSignal,
): Promise<T> {
  if (outerSignal?.aborted) {
    throw new APIError(`请求超时（${seconds} 秒），请检查网络或服务器`)
  }
  const controller =
    typeof AbortController === 'function' ? new AbortController() : undefined
  const onOuterAbort = () => controller?.abort()
  outerSignal?.addEventListener?.('abort', onOuterAbort, { once: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      operation(controller?.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(new APIError(`请求超时（${seconds} 秒），请检查网络或服务器`))
          controller?.abort()
        }, seconds * 1000)
      }),
      ...(outerSignal
        ? [
            new Promise<T>((_, reject) => {
              outerSignal.addEventListener?.(
                'abort',
                () =>
                  reject(
                    new APIError(`请求超时（${seconds} 秒），请检查网络或服务器`),
                  ),
                { once: true },
              )
            }),
          ]
        : []),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    outerSignal?.removeEventListener?.('abort', onOuterAbort)
  }
}

function originOf(url: string): string | null {
  const m = /^(https:\/\/[^/]+)/i.exec(url.trim())
  return m ? m[1].toLowerCase() : null
}

function sameOriginRedirect(
  baseURL: string,
  method: string,
  headers: Record<string, string>,
  body?: string,
) {
  const baseOrigin = originOf(baseURL)
  let hops = 0
  return async (redirect?: RedirectRequest): Promise<RedirectRequest | null> => {
    if (!redirect || typeof redirect.url !== 'string' || !baseOrigin) return null
    if (++hops > 3) return null
    const targetOrigin = originOf(redirect.url)
    if (!targetOrigin || targetOrigin !== baseOrigin) return null
    return {
      ...redirect,
      method,
      headers: { ...headers },
      ...(body !== undefined ? { body } : {}),
    }
  }
}

export class KomariClient {
  base: string
  token: string
  fetcher: Fetcher
  options: ClientOptions
  mode: 'rpc' | 'rest' = 'rpc'
  counter = 0

  constructor(
    base: string,
    token: string,
    fetcher: Fetcher,
    options: ClientOptions = {},
  ) {
    this.base = normalizeURL(base)
    this.token = token
    this.fetcher = fetcher
    this.options = options
  }

  private async requestOnce(path: string, body?: unknown): Promise<unknown> {
    const timeoutSeconds = this.options.timeoutSeconds ?? 8
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache, no-store, max-age=0',
      Pragma: 'no-cache',
    }
    if (this.token) headers.Authorization = `Bearer ${this.token}`
    const serialized = body ? JSON.stringify(body) : undefined
    if (serialized) headers['Content-Type'] = 'application/json'
    const method = serialized ? 'POST' : 'GET'

    return withTimeout(
      async (signal) => {
        const response = await this.fetcher(this.base + path, {
          method,
          headers,
          ...(serialized ? { body: serialized } : {}),
          timeout: timeoutSeconds,
          signal,
          handleRedirect: sameOriginRedirect(
            this.base,
            method,
            headers,
            serialized,
          ),
        })
        if (!response.ok) {
          throw new APIError(
            response.status === 401 || response.status === 403
              ? '无权读取：私有站点请填写有效 API Key'
              : `读取失败（HTTP ${response.status}）`,
            response.status,
            response.status === 502 || response.status === 504,
          )
        }
        try {
          return await response.json()
        } catch (e) {
          if (object(e).name === 'SyntaxError') {
            throw new APIError(
              '服务器响应不是有效 JSON，请检查地址或站点访问验证',
            )
          }
          throw e
        }
      },
      timeoutSeconds,
      this.options.signal,
    )
  }

  async request(path: string, body?: unknown): Promise<unknown> {
    try {
      return await this.requestOnce(path, body)
    } catch (e) {
      const retryable =
        this.options.retryTransient === true &&
        !this.options.signal?.aborted &&
        ((e instanceof APIError && e.retryable === true) ||
          e instanceof TypeError)
      if (!retryable) throw e
      await new Promise((r) => setTimeout(r, 250))
      if (this.options.signal?.aborted) {
        throw new APIError(
          `请求超时（${this.options.timeoutSeconds ?? 8} 秒），请检查网络或服务器`,
        )
      }
      return this.requestOnce(path, body)
    }
  }

  async rpc(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<unknown> {
    const id = ++this.counter,
      r = object(
        await this.request('/api/rpc2', { jsonrpc: '2.0', id, method, params }),
      )
    if (r.id !== id || r.jsonrpc !== '2.0') {
      throw new APIError('RPC 响应格式无效')
    }
    if (r.error) {
      const code = object(r.error).code
      throw new APIError(
        code === -32041
          ? '无权读取：请检查 API Key'
          : `RPC 读取失败（${String(code)}）`,
        typeof code === 'number' ? code : 0,
      )
    }
    if (!('result' in r)) throw new APIError('RPC 响应缺少结果')
    return r.result
  }

  async rest(path: string): Promise<unknown> {
    const r = object(await this.request(path))
    if (r.status !== 'success') throw new APIError('REST 响应格式无效')
    return r.data
  }

  async snapshot(
    ids?: string[],
    includeHistory = true,
  ): Promise<Snapshot> {
    let nodes: Snapshot['nodes']
    try {
      nodes = normalizeNodes(await this.rpc('common:getNodes'))
    } catch (e) {
      if (!(e instanceof APIError) || ![404, 405, -32601].includes(e.code)) {
        throw e
      }
      this.mode = 'rest'
      nodes = normalizeNodes(await this.rest('/api/nodes'))
    }
    return this.update(
      { nodes, fetchedAt: '', transport: this.mode },
      ids,
      true,
      includeHistory,
    )
  }

  async update(
    previous: Snapshot,
    ids?: string[],
    full = false,
    includeHistory = true,
  ): Promise<Snapshot> {
    let nodes: Snapshot['nodes'] = previous.nodes.map((n) => ({
      ...n,
      error: undefined,
    }))
    this.mode = previous.transport === 'rest' ? 'rest' : 'rpc'
    // Widgets request state only for their configured UUIDs; the app requests all.
    const targets = ids ? nodes.filter((n) => ids.includes(n.id)) : nodes

    if (this.mode === 'rpc') {
      try {
        const statuses = object(
          await this.rpc(
            'common:getNodesLatestStatus',
            ids ? { uuids: targets.map((n) => n.id) } : {},
          ),
        )
        for (const n of targets) {
          const st = statuses[n.id] ? normalizeStatus(statuses[n.id]) : null
          // Backfill RAM / Disk totals from static node metadata when status omits totals.
          if (st) {
            if (st.ramTotal === null && n.memoryTotal !== null) {
              st.ramTotal = n.memoryTotal
              if (st.memory === null && st.ramUsed !== null) {
                st.memory = ratio(st.ramUsed, st.ramTotal)
              }
            }
            if (st.diskTotal === null && n.diskTotal !== null) {
              st.diskTotal = n.diskTotal
              if (st.disk === null && st.diskUsed !== null) {
                st.disk = ratio(st.diskUsed, st.diskTotal)
              }
            }
          }
          n.status = st
          if (n.status?.time) {
            n.history = [
              ...n.history.filter((s) => s.time !== n.status!.time),
              sample(n.status),
            ]
              .sort((a, b) => Date.parse(a.time) - Date.parse(b.time))
              .slice(-240)
          }
        }
      } catch (e) {
        if (e instanceof APIError && e.code === -32601) this.mode = 'rest'
        else throw e
      }
    }

    if (this.mode === 'rest') {
      // Older REST API has no HTTP presence endpoint. Never claim authoritative online/offline.
      await mapLimit(targets, 4, async (n) => {
        n.status = null
        try {
          const raw = await this.rest('/api/recent/' + encodeURIComponent(n.id))
          const list = Array.isArray(raw) ? raw : object(raw).records
          n.history = normalizeHistory(raw)
          if (Array.isArray(list) && list.length) {
            const latest = [...list].sort(
              (a, b) =>
                Date.parse(normalizeStatus(b).time) -
                Date.parse(normalizeStatus(a).time),
            )[0]
            const st = normalizeStatus(latest)
            if (st.ramTotal === null && n.memoryTotal !== null) {
              st.ramTotal = n.memoryTotal
              if (st.memory === null && st.ramUsed !== null) {
                st.memory = ratio(st.ramUsed, st.ramTotal)
              }
            }
            if (st.diskTotal === null && n.diskTotal !== null) {
              st.diskTotal = n.diskTotal
              if (st.disk === null && st.diskUsed !== null) {
                st.disk = ratio(st.diskUsed, st.diskTotal)
              }
            }
            n.status = st
            if (!full) {
              n.status.ping =
                previous.nodes.find((o) => o.id === n.id)?.status?.ping || []
            } else {
              try {
                n.status.ping = normalizePingRecords(
                  await this.rest(
                    `/api/records/ping?uuid=${encodeURIComponent(n.id)}&hours=1`,
                  ),
                  n.id,
                )
              } catch {
                /* Probe endpoint is optional on older deployments. */
              }
            }
          }
        } catch (e) {
          n.error = errorMessage(e)
        }
      })
    }

    let site = previous.site
    // Run optional history and site branding fetches in parallel to cut wall-clock latency.
    const extraJobs: Promise<void>[] = []
    if (full && ids && includeHistory && this.mode === 'rpc') {
      extraJobs.push(
        mapLimit(targets, 4, async (n) => {
          try {
            n.history = await this.recent(n.id)
          } catch {
            /* Optional chart must not turn a successful state fetch into a failure. */
          }
        }),
      )
    }
    if (full) {
      extraJobs.push(
        (async () => {
          try {
            const info = object(
              this.mode === 'rpc'
                ? await this.rpc('common:getPublicInfo')
                : await this.rest('/api/public'),
            )
            site = { ...site, title: text(info.sitename, '', 80) }
          } catch {
            /* Site branding must never block monitoring. */
          }
        })(),
      )
    }
    if (extraJobs.length) await Promise.all(extraJobs)

    return {
      nodes,
      site,
      fetchedAt: new Date().toISOString(),
      transport: this.mode,
      ...(this.mode === 'rest'
        ? { notice: '旧版 REST · 在线状态以近期上报代替' }
        : {}),
    }
  }

  async recent(id: string): Promise<Sample[]> {
    return normalizeHistory(
      this.mode === 'rpc'
        ? await this.rpc('common:getNodeRecentStatus', { uuid: id, limit: 120 })
        : await this.rest('/api/recent/' + encodeURIComponent(id)),
    )
  }

  async history(id: string, hours: number): Promise<Sample[]> {
    return normalizeHistory(
      this.mode === 'rpc'
        ? await this.rpc('common:getRecords', {
            type: 'load',
            uuid: id,
            hours,
            maxCount: 240,
          })
        : await this.rest(
            `/api/records/load?uuid=${encodeURIComponent(id)}&hours=${hours}&load_type=all`,
          ),
      id,
    )
  }

  async probes(id: string, hours: number) {
    return normalizeProbeHistory(
      this.mode === 'rpc'
        ? await this.rpc('common:getRecords', {
            type: 'ping',
            uuid: id,
            hours,
            maxCount: 240,
          })
        : await this.rest(
            `/api/records/ping?uuid=${encodeURIComponent(id)}&hours=${hours}`,
          ),
      id,
    )
  }
}

export async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await fn(items[next++])
    }),
  )
}
