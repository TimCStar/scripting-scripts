// Generates browser visual preview HTML from the actual TSX widget view trees.
const ts = require('typescript'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm')

const root = path.resolve(__dirname, '..')
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

function resolveColor(c, mode) {
  if (!c) return ''
  if (typeof c === 'object' && c[mode]) return resolveColor(c[mode], mode)
  if (typeof c === 'object' && c.gradient) {
    return `linear-gradient(135deg,${c.gradient.map((s) => s.color).join(',')})`
  }
  return typeof c === 'string' ? c : ''
}

function css(p, mode, type, parentType) {
  const s = []
  const f = p.frame || {}
  if (f.width !== undefined) s.push(`width:${f.width < 1 ? 1 : f.width}px;flex-shrink:0`)
  if (f.height !== undefined) s.push(`height:${f.height < 1 ? 1 : f.height}px;flex-shrink:0`)
  if (f.maxWidth === 'infinity') {
    s.push(parentType === 'HStack' ? 'flex:1;min-width:0' : 'min-width:0;width:100%')
  }
  if (f.maxHeight === 'infinity') {
    s.push(parentType === 'HStack' ? 'height:100%;min-height:0' : 'flex:1;min-height:0')
  }
  if (p.font) s.push(`font-size:${typeof p.font === 'number' ? p.font : 14}px`)
  if (p.fontWeight) s.push(`font-weight:${p.fontWeight === 'bold' ? 700 : p.fontWeight === 'semibold' ? 600 : p.fontWeight === 'medium' ? 500 : 400}`)
  if (p.monospacedDigit) s.push('font-variant-numeric:tabular-nums')
  if (p.foregroundStyle) s.push('color:' + resolveColor(p.foregroundStyle, mode))
  if (p.background || p.widgetBackground) s.push('background:' + resolveColor(p.background || p.widgetBackground, mode))
  if (p.clipShape?.cornerRadius) s.push(`border-radius:${p.clipShape.cornerRadius}px`)
  if (p.spacing !== undefined) s.push(`gap:${p.spacing}px`)
  if (p.alignment === 'leading' || p.alignment === 'top') s.push('align-items:flex-start')
  if (p.alignment === 'trailing') s.push('align-items:flex-end')
  if (p.alignment === 'firstTextBaseline') s.push('align-items:baseline')
  if (f.alignment === 'center') s.push('justify-content:center;align-items:center')
  if (f.alignment === 'leading') s.push(type === 'HStack' ? 'justify-content:flex-start' : 'align-items:flex-start')
  if (f.alignment === 'topLeading') s.push('align-items:flex-start;justify-content:flex-start')
  if (p.padding) {
    const q = p.padding
    if (typeof q === 'number') s.push(`padding:${q}px`)
    else s.push(`padding:${q.top ?? q.vertical ?? 0}px ${q.trailing ?? q.horizontal ?? 0}px ${q.bottom ?? q.vertical ?? 0}px ${q.leading ?? q.horizontal ?? 0}px`)
  }
  if (p.lineLimit === 1) s.push('white-space:nowrap;overflow:hidden;text-overflow:ellipsis')
  if (p.overlay) s.push('position:relative')
  return s.join(';')
}

const symbols = { 'arrow.clockwise': '↻', clock: '◷' }

function renderNode(n, mode, parentType) {
  if (n === null || n === undefined || n === false) return ''
  if (typeof n !== 'object') return esc(n)
  const p = n.props || {}
  const children = (n.children || []).map((c) => renderNode(c, mode, n.type)).join('')
  const style = css(p, mode, n.type, parentType)
  const overlay = p.overlay?.content
    ? `<div class="overlay-tr">${renderNode(p.overlay.content, mode, 'overlay')}</div>`
    : ''
  if (n.type === 'Fragment') return children
  if (n.type === 'Spacer') return '<span class="spacer"></span>'
  if (n.type === 'Text') return `<span class="text" style="${style}">${children}</span>`
  if (n.type === 'Image') {
    if (p.image) {
      const src = typeof p.image === 'object' && p.image[mode]?.src ? p.image[mode].src : ''
      return `<img src="${src}" style="${style};object-fit:contain;display:block"/>`
    }
    return `<span class="symbol" style="${style}">${symbols[p.systemName] || '●'}</span>`
  }
  if (n.type === 'ProgressView') {
    const pct = Math.max(0, Math.min(100, ((p.value || 0) / (p.total || 1)) * 100))
    return `<div class="meter"><i style="width:${pct}%;background:${resolveColor(p.tint, mode)}"></i></div>`
  }
  if (n.type === 'Link') return `<a class="link" style="${style}" href="#">${children}</a>`
  if (n.type === 'Button') return `<button class="native-button" style="${style}">${p.title ? esc(p.title) : children}</button>`
  return `<div class="${n.type === 'HStack' ? 'hstack' : 'vstack'}" style="${style}">${children}${overlay}</div>`
}

function buildView(family, count) {
  const modules = {}
  const size = { width: family === 'systemSmall' ? 155 : 329, height: family === 'systemLarge' ? 345 : 155 }
  const jsx = (type, props, ...children) =>
    typeof type === 'function'
      ? type({ ...props, children })
      : { type, props: props || {}, children: children.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false) }
  const bridge = {
    AppIntentProtocol: { AppIntent: 'AppIntent' },
    AppIntentManager: { register: (d) => (p) => ({ definition: d, params: p }) },
    Script: { directory: root, name: 'Sub2API 用量看板', createRunSingleURLScheme: () => 'scripting://run' },
    Widget: { family, displaySize: size, parameter: Array.from({ length: count }, (_, i) => String(101 + i)).join(','), present() {} },
    fetch: () => { throw Error('No network in preview') },
  }
  for (const name of ['VStack', 'HStack', 'Text', 'Spacer', 'ProgressView', 'Link', 'Image', 'Button']) bridge[name] = name
  const globals = {
    jsx,
    Fragment: 'Fragment',
    console,
    Date,
    JSON,
    Intl,
    Path: { join: (...xs) => path.join(...xs) },
    Storage: { get: () => ({ version: 1, demo: true }), set: () => true },
    Keychain: { get: () => null },
    UIImage: {
      fromBase64String: (b64) => ({ src: `data:image/png;base64,${b64}` }),
      fromFile: () => null,
    },
  }
  function load(file) {
    file = path.resolve(root, file)
    if (modules[file]) return modules[file].exports
    const module = { exports: {} }
    modules[file] = module
    const source = fs.readFileSync(file, 'utf8').replace(/^run\(\)\s*$/m, '')
    const code = ts.transpileModule(source, {
      fileName: file,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'jsx', jsxFragmentFactory: 'Fragment' },
    }).outputText
    vm.runInNewContext(`(function(require,module,exports){${code}\n})`, globals, { filename: file })(
      (name) => name === 'scripting' ? bridge : load(path.resolve(path.dirname(file), name) + (fs.existsSync(path.resolve(path.dirname(file), name) + '.ts') ? '.ts' : '.tsx')),
      module,
      module.exports,
    )
    return module.exports
  }
  const m = load('model.ts')
  const w = load('widget.tsx')
  const p = load('provider-icons.tsx')
  const now = Date.parse('2026-10-10T12:00:00Z')
  const demo = m.makeDemo(now)
  const accounts = demo.slice(0, count)
  const config = { ...m.DEFAULT_CONFIG, accountIDs: accounts.map((a) => a.id) }
  return {
    size,
    view: w.WidgetView({
      accounts,
      config,
      rootIdentity: 'demo',
      notice: '演示 · 虚构数据',
      family,
      displaySize: size,
      parameter: config.accountIDs.join(','),
      images: p.preloadProviderIcons().images,
      now,
    }),
  }
}

const groups = []
for (const mode of ['light', 'dark']) {
  const cards = []
  for (const [family, count, label] of [
    ['systemSmall', 1, '01 / SMALL · 1 账号'],
    ['systemMedium', 1, '02 / MEDIUM · 1 账号'],
    ['systemMedium', 2, '03 / MEDIUM · 2 账号'],
    ['systemLarge', 1, '04 / LARGE · 1 账号'],
    ['systemLarge', 2, '05 / LARGE · 2 账号'],
    ['systemLarge', 4, '06 / LARGE · 4 账号'],
  ]) {
    const { size, view } = buildView(family, count)
    cards.push(`<article><div class="caption">${label}</div><div class="widget" data-theme="${mode}" style="width:${size.width}px;height:${size.height}px">${renderNode(view, mode)}</div></article>`)
  }
  groups.push(`<div class="theme-group"><div class="mode-label">${mode === 'light' ? '浅色 / LIGHT' : '深色 / DARK'}</div><div class="widget-grid">${cards.join('')}</div></div>`)
}

const cssText = `
*{box-sizing:border-box}
body{margin:0;background:#e8ecf4;color:#1c1c1e;font:14px -apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI","Microsoft YaHei",sans-serif}
main{max-width:1160px;margin:auto;padding:42px 32px}
.eyebrow{font-size:11px;font-weight:600;letter-spacing:3px;color:#007aff}
h1{font-size:42px;margin:12px 0 8px;letter-spacing:-1px}
.subtitle{color:#636366;line-height:1.7}
.theme-group{margin-top:34px}
.mode-label{font-size:11px;font-weight:600;letter-spacing:2px;color:#636366;margin-bottom:14px}
.widget-grid{display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}
.caption{font-size:10px;color:#636366;margin-bottom:8px;letter-spacing:1px}
.widget{border-radius:24px;overflow:hidden;box-shadow:0 14px 36px rgba(15,23,42,.12);flex-shrink:0}
.vstack{display:flex;flex-direction:column;align-items:center;min-width:0}
.hstack{display:flex;flex-direction:row;align-items:center;min-width:0}
.vstack>.hstack{width:100%}
.text{display:block;line-height:1.18;min-width:0}
.spacer{flex:1;min-width:0;min-height:0}
.symbol{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;line-height:1}
.link{display:inline-flex;align-items:center;color:inherit;text-decoration:none;flex-shrink:0}
.native-button{border:0;padding:0;background:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
.overlay-tr{position:absolute;top:0;right:0;z-index:2}
.meter{height:4px;border-radius:999px;background:rgba(142,142,147,.22);width:100%;overflow:hidden;flex-shrink:0}
.meter i{display:block;height:100%;border-radius:999px}
`

const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sub2API 用量看板 · 设计预览</title><style>${cssText}</style><main><div class="eyebrow">SUB2API × SCRIPTING · v1.3.0</div><h1>大圆点阵，巨幕数字</h1><p class="subtitle">Apple 原生一体画布 · 饱满圆点矩阵 · 占满画面的大号数字 + 小巧基线百分号 · 极浅底色进度 · 无刻度线</p>${groups.join('')}</main></html>`
fs.writeFileSync(path.join(root, 'assets/design-preview.html'), html)
console.log('Generated assets/design-preview.html from actual TSX view trees.')
