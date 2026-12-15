import { fetch, UIImage } from 'scripting'
import { normalizeLogo, type Config, type Subscription } from './model'
import { type Credential } from './client'
import { demoIcon } from './demo-icons'
import { openaiIcon } from './brand-icons'
import { openaiPNG } from './brand-raster'

type Logo = { svg: string } | { image: UIImage; background?: string }
type LoadResult = { ok: boolean; message: string }
export type LogoCheck = LoadResult & {
  id: string
  name: string
  source: string
  retained: boolean
}
const PREFIX = 'renewlet.logo.v1.',
  INDEX = PREFIX + 'index'
const memory = new Map<string, Logo>(),
  pending = new Map<string, Promise<LoadResult>>()
const MAX_BYTES = 2 * 1024 * 1024,
  TTL = 7 * 86400000
let generation = 0
let openaiImage: UIImage | null = null
function isOpenAI(s: Subscription) {
  return /chat\s*gpt|openai/i.test(s.name)
}
function brandLogo(): Logo {
  try {
    openaiImage ||= UIImage.fromBase64String(openaiPNG)
  } catch {}
  return openaiImage
    ? { image: openaiImage, background: '#FFFFFF' }
    : { svg: openaiIcon.replace('<svg ', '<svg width="120" height="120" ') }
}
// Optional text detection must never prevent a binary image from being decoded.
function imageText(data: Data): string {
  try {
    return data.toRawString() || ''
  } catch {
    return ''
  }
}
function key(c: Config, logo: string) {
  return (
    PREFIX +
    encodeURIComponent(JSON.stringify([c.baseURL, c.mode, c.revision, logo]))
  )
}
// Only static, self-contained vector artwork reaches the SVG renderer.
export function safeSVG(input: string): string | null {
  // Exported artwork often contains comments, metadata/title/desc, a standard SVG DTD or simple CSS.
  // Strip metadata and DTD without resolving them; internal subsets/entities remain forbidden.
  input = input
    .replace(/<!--[^]*?-->/g, '')
    .replace(/<(?:metadata|title|desc)\b[^>]*>[^]*?<\/(?:metadata|title|desc)>/gi, '')
    .replace(
      /<!DOCTYPE\s+svg\s+(?:PUBLIC\s+"[^"]*"\s+"[^"]*"|SYSTEM\s+"[^"]*")\s*>/gi,
      '',
    )
  if (
    input.length > 262144 ||
    !/<svg[\s>]/i.test(input) ||
    /<!DOCTYPE|<!ENTITY|<\?(?!xml\s)|<(?:[\w.-]+:)?(?:script|foreignObject|image|iframe|object|embed|a|animate\w*|set)\b|\bon\w+\s*=|@import|\\/i.test(
      input,
    )
  )
    return null
  for (const m of input.matchAll(
    /(?:[\w-]+:)?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  ))
    if (!/^#[A-Za-z0-9_.:-]+$/.test(m[1] ?? m[2] ?? m[3])) return null
  for (const m of input.matchAll(/url\s*\(([\s\S]*?)\)/gi))
    if (!/^['"]?#[A-Za-z0-9_.:-]+['"]?$/.test(m[1].trim())) return null
  // Entity-encoded URLs/attribute names cannot bypass reference checks.
  if (/&#|&(?!amp;|lt;|gt;|quot;|apos;)[A-Za-z]/i.test(input)) return null
  const allowed =
    /^(?:fill|stroke|opacity|fill-opacity|stroke-opacity|stroke-width|fill-rule|clip-rule|stroke-linecap|stroke-linejoin|stroke-miterlimit|stop-color|stop-opacity|stroke-dasharray|stroke-dashoffset|clip-path|mask|mask-type|filter|color|color-interpolation|color-interpolation-filters|flood-color|flood-opacity|display|visibility|paint-order|shape-rendering|vector-effect|font-family|font-size|font-weight|font-style|text-anchor|dominant-baseline|alignment-baseline|mix-blend-mode|isolation)$/
  const ignored =
    /^(?:enable-background|overflow|color-rendering|image-rendering|text-rendering|cursor|pointer-events|user-select|white-space|letter-spacing|word-spacing|baseline-shift|direction|transform-origin|transform-box|flex|flex-grow|flex-shrink|flex-basis|align-items|align-self|justify-content|line-height|vertical-align|margin|margin-top|margin-right|margin-bottom|margin-left|padding|padding-top|padding-right|padding-bottom|padding-left|box-sizing|text-decoration|text-transform|font-variant|font-stretch|outline|border|border-radius|transition|will-change|contain|touch-action|appearance|object-fit|object-position|zoom|-webkit-[\w-]+|-moz-[\w-]+|-ms-[\w-]+|-o-[\w-]+)$/
  function declarations(css: string): string | null {
    let attrs = ''
    for (const part of css.split(';').filter((x) => x.trim())) {
      const match = part.trim().match(/^([\w-]+)\s*:\s*([^]*?)$/)
      if (!match) return null
      const prop = match[1].toLowerCase()
      const val = match[2].trim()
      if (/[<>"'{}&\\]|expression\s*\(|javascript:/i.test(val)) return null
      if (allowed.test(prop)) attrs += ` ${prop}="${val}"`
      else if (!ignored.test(prop)) return null
    }
    return attrs
  }
  let invalid = false
  type StyleRule = { tag?: string; cls?: string; id?: string; attrs: string }
  const rules: StyleRule[] = []
  const allowedTag = /^(?:svg|g|path|rect|circle|ellipse|polygon|polyline|line|stop|use|text|tspan)$/i
  input = input.replace(
    /<style\b[^>]*>([^]*?)<\/style>/gi,
    (_, css: string) => {
      css = css.replace(/\/\*[^]*?\*\//g, '').replace(/<!\[CDATA\[|\]\]>/g, '')
      const rest = css.replace(
        /([^{}]+)\{([^{}]*)\}/g,
        (_, selectors: string, body: string) => {
          const attrs = declarations(body)
          for (const selector of selectors.split(',').map((x) => x.trim()).filter(Boolean)) {
            if (attrs === null) {
              invalid = true
              continue
            }
            const m = /^(?:([A-Za-z][\w-]*))?(?:([.#])([A-Za-z_][\w-]*))?$/.exec(selector)
            if (!m || (!m[1] && !m[3]) || (m[1] && !allowedTag.test(m[1]))) {
              invalid = true
            } else {
              rules.push({
                tag: m[1]?.toLowerCase(),
                cls: m[2] === '.' ? m[3] : undefined,
                id: m[2] === '#' ? m[3] : undefined,
                attrs,
              })
            }
          }
          return ''
        },
      )
      if (rest.trim()) invalid = true
      return ''
    },
  )
  input = input.replace(
    /<([A-Za-z][\w:-]*)([^<>]*?)(\/?)>/g,
    (_, tag: string, attrs: string, slash: string) => {
      let applied = ''
      const tagLower = tag.toLowerCase()
      const classes =
        attrs.match(/\bclass\s*=\s*["']([^"']*)["']/)?.[1].split(/\s+/) || []
      const id = attrs.match(/\bid\s*=\s*["']([^"']*)["']/)?.[1]
      for (const rule of rules) {
        if (rule.tag && rule.tag !== tagLower) continue
        if (rule.cls && !classes.includes(rule.cls)) continue
        if (rule.id && id !== rule.id) continue
        applied += rule.attrs
      }
      attrs = attrs.replace(
        /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
        (_, a, b) => {
          const result = declarations(a ?? b)
          if (result === null) invalid = true
          else applied += result
          return ''
        },
      )
      // CSS overrides presentation attributes; avoid duplicate XML attributes.
      for (const m of applied.matchAll(/ ([\w-]+)="/g))
        attrs = attrs.replace(
          new RegExp('\\s' + m[1] + '\\s*=\\s*(?:"[^"]*"|\'[^\']*\')', 'g'),
          '',
        )
      const properties = new Map<string, string>()
      for (const m of applied.matchAll(/ ([\w-]+)="([^"]*)"/g))
        properties.set(m[1], m[2])
      return `<${tag}${attrs}${[...properties].map(([k, v]) => ` ${k}="${v}"`).join('')}${slash}>`
    },
  )
  if (invalid) return null
  return input
    .replace(/<\?xml[^?]*\?>/gi, '')
    .replaceAll('currentColor', '#20243B')
    .replace(
      /(["':\s])#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])[fF](?=["';\s)])/g,
      '$1#$2$2$3$3$4$4',
    )
    .trim()
}
export function logoRequest(
  c: Config,
  raw: string,
  auth: Credential | null,
): { url: string; headers: Record<string, string> } | null {
  const logo = normalizeLogo(raw)
  if (!logo) return null
  const url = logo.startsWith('/') ? c.baseURL + logo : logo
  const base = new URL(c.baseURL),
    target = new URL(url)
  const assetPrefix = base.pathname.replace(/\/$/, '') + '/api/app/assets/'
  const privateAsset =
    target.origin === base.origin &&
    target.pathname.startsWith(assetPrefix) &&
    /^[A-Za-z0-9_-]+$/.test(target.pathname.slice(assetPrefix.length))
  if (privateAsset) {
    if (
      c.mode !== 'session' ||
      auth?.mode !== 'session' ||
      !auth.session ||
      /[;\s]/.test(auth.session) ||
      !auth.expiresAt ||
      !Number.isFinite(Date.parse(auth.expiresAt)) ||
      Date.parse(auth.expiresAt) <= Date.now()
    )
      return null
    return {
      url,
      headers: { Cookie: `renewlet_session=${auth.session}` },
    }
  }
  // External & static image URLs never receive account credentials.
  return { url, headers: {} }
}
function parseNumericAttr(attrs: string, name: string): number | null {
  const m = new RegExp(`\\b${name}\\s*=\\s*["']\\s*([0-9]+(?:\\.[0-9]+)?)(?:px)?\\s*["']`, 'i').exec(attrs)
  if (!m) return null
  const n = Number(m[1])
  return Number.isFinite(n) && n > 0 ? n : null
}
function normalizeSVGViewport(svg: string, maxLength: number): string | null {
  if (svg.length > maxLength) return null
  const root = svg.match(/<svg\b([^>]*)>/i)
  if (!root) return null
  const viewBox = root[1].match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]
  let w = 0, h = 0
  let needsViewBox = false
  if (viewBox) {
    const dims = viewBox.trim().split(/[\s,]+/).map(Number)
    if (dims.length !== 4 || !dims.every(Number.isFinite) || dims[2] <= 0 || dims[3] <= 0) {
      return null
    }
    w = dims[2]
    h = dims[3]
  } else {
    const nw = parseNumericAttr(root[1], 'width')
    const nh = parseNumericAttr(root[1], 'height')
    if (!nw || !nh) return null
    w = nw
    h = nh
    needsViewBox = true
  }
  const scale = 120 / Math.max(w, h)
  const outW = Math.max(1, Math.round(w * scale))
  const outH = Math.max(1, Math.round(h * scale))
  const attrs = root[1].replace(
    /\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi,
    '',
  )
  const vb = needsViewBox ? ` viewBox="0 0 ${w} ${h}"` : ''
  return svg.replace(root[0], `<svg${attrs}${vb} width="${outW}" height="${outH}">`)
}
export function widgetSVG(svg: string): string | null {
  return normalizeSVGViewport(svg, 65536)
}
/** Ensures every SVG passed to Scripting's bitmap <SVG> view has explicit pixel dimensions & viewBox. */
export function renderSVG(svg: string): string {
  return normalizeSVGViewport(svg, 262144) || svg
}
function restore(c: Config, logo: string, widget = false): Logo | null {
  const k = key(c, logo)
  if (!widget && memory.has(k)) return memory.get(k)!
  try {
    const meta = Storage.get<{
      time: number
      svg?: string
      widgetSafe?: boolean
    }>(k)
    if (!meta) return null
    const svg = meta.svg && safeSVG(meta.svg)
    if (widget) {
      if (svg) {
        const bounded = widgetSVG(svg)
        return bounded ? { svg: bounded } : null
      }
      // Never decode old/oversized originals just to discover their dimensions.
      if (!meta.widgetSafe) return null
      const data = Storage.getData(k + '.data')
      if (!data || data.size > 262144) return null
      const image = UIImage.fromData(data)
      return image ? { image } : null
    }
    const data = !svg ? Storage.getData(k + '.data') : null
    const image = data ? UIImage.fromData(data) : null
    const value = svg ? { svg } : image ? { image } : null
    if (value) memory.set(k, value)
    return value
  } catch {
    return null
  }
}
export function readLogo(
  c: Config,
  s: Subscription,
  widget = false,
): Logo | null {
  if (c.mode === 'demo') {
    const svg = demoIcon(s.id)
    return svg ? { svg } : null
  }
  // A known dark PNG avoids white-on-white variants and device SVG differences.
  if (isOpenAI(s)) return brandLogo()
  return s.logo ? restore(c, s.logo, widget) : null
}
export function logoBackground(logo: Logo): string {
  // Mid-tone backing keeps both white and dark transparent raster artwork visible.
  if ('image' in logo) return logo.background || '#7D879E'
  return 'svg' in logo &&
    /(?:fill|stroke)\s*=\s*["'](?:white|#fff(?:f|fff(?:ff)?)?|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))["']/i.test(
      logo.svg,
    )
    ? '#293147'
    : '#FFFFFF'
}
export function clearLogos() {
  generation++
  memory.clear()
  for (const k of Storage.keys()) if (k.startsWith(PREFIX)) Storage.remove(k)
}
function remember(k: string, logo: Logo): boolean {
  const entries = Storage.get<string[]>(INDEX) || []
  const next = [...entries.filter((x) => x !== k), k]
  while (next.length > 80) {
    const old = next.shift()!
    Storage.remove(old)
    Storage.remove(old + '.data')
    memory.delete(old)
  }
  if ('svg' in logo) {
    if (!Storage.set(k, { time: Date.now(), svg: logo.svg })) return false
  } else {
    const data = logo.image.toPNGData()
    if (!data) return false
    Storage.setData(k + '.data', data)
    const widgetSafe =
      Number.isFinite(logo.image.width) &&
      Number.isFinite(logo.image.height) &&
      logo.image.width > 0 &&
      logo.image.height > 0 &&
      logo.image.width <= 512 &&
      logo.image.height <= 512 &&
      data.size <= 262144
    if (!Storage.set(k, { time: Date.now(), widgetSafe })) return false
  }
  return Storage.set(INDEX, next)
}
const JSDELIVR_HOSTS = [
  'testingcf.jsdelivr.net',
  'fastly.jsdelivr.net',
  'cdn.jsdelivr.net',
  'gcore.jsdelivr.net',
]
function candidateURLs(url: string, hasAuthHeaders: boolean): string[] {
  if (hasAuthHeaders) return [url]
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    if (JSDELIVR_HOSTS.includes(host) && parsed.pathname.startsWith('/gh/')) {
      const mirrors = [
        'cdn.jsdelivr.net',
        'fastly.jsdelivr.net',
        'gcore.jsdelivr.net',
      ].filter((h) => h !== host)
      return [
        url,
        ...mirrors.map((h) => {
          const next = new URL(url)
          next.hostname = h
          return next.toString()
        }),
      ]
    }
  } catch {}
  return [url]
}
async function load(
  c: Config,
  s: Subscription,
  auth: Credential | null,
  force: boolean,
): Promise<LoadResult> {
  const start = generation
  if (c.mode === 'demo') return { ok: true, message: '包内演示图标' }
  if (isOpenAI(s))
    return {
      ok: true,
      message:
        'image' in brandLogo()
          ? '使用包内 ChatGPT / OpenAI 图标（PNG）'
          : '使用包内 ChatGPT / OpenAI 图标（SVG 备用）',
    }
  if (!s.logo) return { ok: false, message: '未配置图标' }
  const k = key(c, s.logo),
    meta = Storage.get<{ time: number; widgetSafe?: boolean }>(k)
  const cached = restore(c, s.logo)
  if (!force && cached && meta && Date.now() - meta.time < TTL) {
    if ('image' in cached && meta.widgetSafe === undefined) {
      try {
        remember(k, cached)
      } catch {}
    }
    return { ok: true, message: '已有本机缓存' }
  }
  if (pending.has(k)) {
    if (!force) return pending.get(k)!
    await pending.get(k)
    if (generation !== start)
      return { ok: false, message: '连接已改变，结果已丢弃' }
  }
  const request = logoRequest(c, s.logo, auth)
  if (!request)
    return {
      ok: false,
      message: normalizeLogo(s.logo)
        ? '私有上传图标需要有效登录会话（Public API 模式无法读取）'
        : '图标地址不支持',
    }
  const job = (async (): Promise<LoadResult> => {
    const urls = candidateURLs(request.url, Object.keys(request.headers).length > 0)
    let lastResult: LoadResult = { ok: false, message: '请求未完成（网络、TLS 或超时）' }
    for (let attempt = 0; attempt < urls.length; attempt++) {
      const targetUrl = urls[attempt]
      let redirectBlocked = false
      let stage = '请求未完成（网络、TLS 或超时）'
      let format = ''
      let retryableMirrorFailure = false
      try {
        let redirects = 0
        let currentUrl = targetUrl
        const response = await fetch(targetUrl, {
          method: 'GET',
          headers: request.headers,
          timeout: force ? 15 : attempt === 0 ? 5 : 10,
          allowInsecureRequest: targetUrl.startsWith('http:'),
          handleRedirect: async (redirect) => {
            if (Object.keys(request.headers).length || ++redirects > 4) {
              redirectBlocked = true
              return null
            }
            let resolved: string
            try {
              resolved = new URL(redirect.url, currentUrl).toString()
            } catch {
              redirectBlocked = true
              return null
            }
            if (
              !normalizeLogo(resolved) ||
              (currentUrl.startsWith('https:') && !resolved.startsWith('https:'))
            ) {
              redirectBlocked = true
              return null
            }
            currentUrl = resolved
            // Redirected external logos stay anonymous, including any supplied cookies.
            return {
              url: resolved,
              method: 'GET',
              headers: {},
              cookies: [],
            }
          },
        })
        stage = '读取响应信息失败'
        if (redirectBlocked && !response.ok) {
          lastResult = {
            ok: false,
            message: '重定向被拒绝（跨站私有图标、降级或跳转过多）',
          }
          break
        }
        if (!response.ok) {
          lastResult = {
            ok: false,
            message: `HTTP ${response.status}${[401, 403].includes(response.status) ? ' · 无权读取或被图床拒绝' : ''}`,
          }
          retryableMirrorFailure =
            response.status === 403 ||
            response.status === 429 ||
            response.status >= 500
          if (retryableMirrorFailure && attempt + 1 < urls.length) continue
          return lastResult
        }
        if ((response.expectedContentLength ?? 0) > MAX_BYTES)
          return { ok: false, message: '图片超过 2 MiB' }
        stage = '读取图片数据失败（Response.data）'
        const data = await response.data()
        if (!data || !data.size) return { ok: false, message: '响应为空' }
        if (data.size > MAX_BYTES) return { ok: false, message: '图片超过 2 MiB' }
        const mime = (response.mimeType || '').split(';')[0].trim().toLowerCase()
        format =
          (
            {
              'image/png': 'PNG',
              'image/jpeg': 'JPEG',
              'image/webp': 'WebP',
              'image/gif': 'GIF',
              'image/x-icon': 'ICO',
              'image/vnd.microsoft.icon': 'ICO',
              'image/svg+xml': 'SVG',
            } as Record<string, string>
          )[mime] || ''
        let value: Logo | null = null
        // Known raster types bypass text conversion entirely; no Data.slice bridge call.
        const text =
          mime.startsWith('image/') && !mime.includes('svg') && format
            ? ''
            : imageText(data)
        if (
          mime.includes('svg') ||
          /<svg[\s>]|<\?xml/i.test(text.slice(0, 4096))
        ) {
          stage = '处理 SVG 失败'
          const svg = safeSVG(text)
          if (svg) value = { svg }
          else return { ok: false, message: 'SVG 含暂不支持的样式或外部内容' }
        } else {
          if (
            mime.includes('html') ||
            /<!doctype\s+html|<html[\s>]/i.test(text.slice(0, 4096))
          )
            return { ok: false, message: '返回了网页，可能是登录页或图床验证页' }
          stage = '图片解码调用失败（UIImage.fromData）'
          const decoded = UIImage.fromData(data)
          let image = decoded
          if (decoded) {
            try {
              image =
                decoded.preparingThumbnail({ width: 120, height: 120 }) || decoded
            } catch {
              // A missing/throwing thumbnail API must not discard the decoded original.
            }
          }
          if (image) value = { image }
          else
            return { ok: false, message: '设备无法解码此图片，可改为 PNG / JPEG' }
        }
        if (value && generation === start) {
          memory.set(k, value)
          let saved = false
          try {
            saved = remember(k, value)
          } catch {}
          if (!saved)
            return { ok: true, message: '图标已加载，仅本次可用（缓存未写入）' }
        }
        return generation === start
          ? {
              ok: true,
              message: 'svg' in value! ? 'SVG 已下载并通过检查' : '图片已解码',
            }
          : { ok: false, message: '连接已改变，结果已丢弃' }
      } catch {
        lastResult = {
          ok: false,
          message: redirectBlocked
            ? '重定向被拒绝（跨站私有图标、降级或跳转过多）'
            : stage + (format ? ` · ${format}` : ''),
        }
        if (!redirectBlocked && attempt + 1 < urls.length) continue
        return lastResult
      }
    }
    return lastResult
  })()
  pending.set(k, job)
  try {
    return await job
  } finally {
    if (pending.get(k) === job) pending.delete(k)
  }
}
export async function prepareLogos(
  c: Config,
  list: Subscription[],
  auth: Credential | null,
  force = false,
): Promise<LogoCheck[]> {
  const queue = list.map((s, index) => ({ s, index })),
    results: LogoCheck[] = [],
    jobs = new Map<string, Promise<LoadResult>>(),
    start = generation
  // Four concurrent requests; widgets only pass the rows they actually display.
  await Promise.all(
    Array.from({ length: Math.min(4, queue.length) }, async () => {
      while (queue.length && generation === start) {
        const { s, index } = queue.shift()!
        const identity = isOpenAI(s) ? 'builtin:openai' : s.logo || s.id
        if (!jobs.has(identity)) jobs.set(identity, load(c, s, auth, force))
        const result = await jobs.get(identity)!
        let source = '无图标地址'
        if (isOpenAI(s)) source = '包内品牌图标'
        else if (s.logo) {
          try {
            source = new URL(
              s.logo.startsWith('/') ? c.baseURL + s.logo : s.logo,
            ).hostname
          } catch {
            source = '无效地址'
          }
        }
        results[index] = {
          ...result,
          id: s.id,
          name: s.name,
          source,
          retained: !result.ok && !!readLogo(c, s),
        }
      }
    }),
  )
  return results.filter(Boolean)
}
