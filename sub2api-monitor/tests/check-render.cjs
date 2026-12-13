// Executes transpiled TSX with a minimal Scripting bridge double. This checks the
// generated view tree, Apple card structure, semantic tones, and intrinsic fit bounds.
const ts = require('typescript'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict')

function render(family, count, decoder = 'embedded', invalid = false, fixture = 'default', customSize = null) {
  const events = [], modules = {}, result = {}
  const jsx = (type, props, ...children) =>
    typeof type === 'function'
      ? type({ ...props, children })
      : { type, props: props || {}, children: children.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false) }
  const bridge = {
    AppIntentProtocol: { AppIntent: 'AppIntent' },
    AppIntentManager: { register: (definition) => (params) => ({ definition, params }) },
    Script: { directory: '/missing-import-assets', name: 'Sub2API', createRunSingleURLScheme: () => 'scripting://review' },
    Widget: {
      family,
      displaySize: customSize || { width: family === 'systemSmall' ? 155 : 329, height: family === 'systemLarge' ? 345 : 155 },
      parameter: invalid ? '999' : Array.from({ length: count }, (_, i) => String(101 + i)).join(','),
      present(view, policy) { events.push('present'); result.view = view; result.policy = policy },
    },
    fetch() { throw Error('No network allowed in demo') },
  }
  for (const name of ['VStack', 'HStack', 'Text', 'Spacer', 'ProgressView', 'Link', 'Image', 'Button']) bridge[name] = name
  const globals = {
    jsx, Fragment: 'Fragment', console, Date, JSON, Intl,
    Path: { join: (...xs) => xs.join('/') },
    Storage: {
      get: () => ({ version: 1, demo: true, fiveHourVisibility: fixture === 'single7d' ? { 101: 'hide', 102: 'hide', 103: 'hide', 104: 'hide' } : {} }),
      set: () => { throw Error('Unexpected write') },
    },
    Keychain: { get: () => { throw Error('Unexpected keychain') } },
    UIImage: {
      fromBase64String(data) { events.push('decode'); const png = Buffer.from(data, 'base64'); assert.equal(png.subarray(1, 4).toString(), 'PNG'); return decoder === 'embedded' ? { decoded: true } : null },
      fromFile() { events.push('file'); return decoder === 'file' ? { decoded: true } : null },
    },
  }
  function load(file) {
    file = path.resolve(file)
    if (modules[file]) return modules[file].exports
    const module = { exports: {} }
    modules[file] = module
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, jsxFactory: 'jsx', jsxFragmentFactory: 'Fragment' },
    }).outputText
    const require = (name) => name === 'scripting' ? bridge : load(path.resolve(path.dirname(file), name) + (fs.existsSync(path.resolve(path.dirname(file), name) + '.ts') ? '.ts' : '.tsx'))
    vm.runInNewContext(`(function(require,module,exports){${code}\n})`, globals, { filename: file })(require, module, module.exports)
    if (file.endsWith(path.sep + 'model.ts') && (fixture === 'bothStale' || fixture === 'single7d' || fixture === 'bothUnknown')) {
      const original = module.exports.makeDemo
      module.exports.makeDemo = (now) => original(now).map((a) => ({
        ...a,
        status: fixture === 'bothUnknown' ? 'paused' : a.status,
        windows: [
          { label: '5h', percent: fixture === 'bothUnknown' ? null : 37, resetsAt: fixture === 'bothUnknown' ? null : new Date(now + 3600000).toISOString(), updatedAt: new Date(now - 7200000).toISOString() },
          { label: '7d', percent: fixture === 'bothUnknown' ? null : 88, resetsAt: fixture === 'bothUnknown' ? null : new Date(now + 86400000).toISOString(), updatedAt: new Date(now - 7200000).toISOString(), costStatus: 'complete', usedUSD: 21, estimatedTotalUSD: 100 },
        ],
      }))
    }
    if (file.endsWith(path.sep + 'state.ts') && fixture === 'single7d') {
      const read = module.exports.readConfig
      module.exports.readConfig = () => ({ ...read(), fiveHourVisibility: { 101: 'hide', 102: 'hide', 103: 'hide', 104: 'hide' } })
    }
    return module.exports
  }
  load('widget.tsx')
  assert.ok(result.view, 'Widget.present must run')
  assert.equal(events.at(-1), 'present')
  assert.equal(events.filter((e) => e === 'decode').length, 6)
  assert.equal(result.view.type, 'VStack')
  assert.deepEqual(JSON.parse(JSON.stringify(result.view.props.frame)), bridge.Widget.displaySize)
  assert.deepEqual(JSON.parse(JSON.stringify(result.view.props.widgetBackground)), { light: '#FFFFFF', dark: '#1C1C1E' }, 'Unified seamless Apple native widget surface')
  assert.equal(result.view.props.padding, undefined, 'No inset on background root')
  assert.ok(result.policy.date instanceof Date)

  const nodes = []
  function walk(node) {
    if (typeof node !== 'object' || !node) return
    nodes.push(node)
    if (node.props?.overlay?.content) walk(node.props.overlay.content)
    for (const child of node.children || []) walk(child)
  }
  walk(result.view)

  const pixelCells = nodes.filter((n) => n.type === 'VStack' && typeof n.props?.frame?.width === 'number' && n.props.frame.width === n.props.frame.height && n.props.frame.width >= 2.5 && n.props?.clipShape?.cornerRadius >= n.props.frame.width / 2)
  const dotRows = nodes.filter((n) => n.type === 'HStack' && n.children.length >= 13 && n.children.every((c) => c.type === 'VStack' && typeof c.props?.frame?.width === 'number' && c.props.frame.width === c.props.frame.height))
  const padX = family === 'systemSmall' ? 12 : family === 'systemLarge' ? 15 : 14
  const maxInnerW = bridge.Widget.displaySize.width - padX * 2
  for (const row of dotRows) {
    const dotW = row.children[0].props.frame.width
    const gap = row.props.spacing || 0
    const rowW = row.children.length * dotW + (row.children.length - 1) * gap
    assert.ok(rowW <= maxInnerW + 0.05, `Dot row width ${rowW} must never overflow widget inner width ${maxInnerW}`)
  }
  const clocks = nodes.filter((n) => n.type === 'HStack' && n.children.some((c) => c.type === 'Image' && c.props.systemName === 'clock'))
  const timeRows = clocks.map((n) => n.children[1])
  assert.equal(timeRows.length, invalid ? 0 : fixture === 'single7d' ? count : fixture === 'default' ? [0, 1, 3, 3, 5][count] : count * 2)
  for (const clock of clocks) {
    assert.equal(clock.children[1].type, 'Text')
    assert.match(clock.children[1].children.join(''), /^(?:—|<1m|\d+m|\d+h\d+m|\d+d\d+h)$/)
  }
  if (fixture === 'bothUnknown') {
    const unknownAllowed = new Set(['#F1F2F6', '#A1A1AA'])
    assert.ok(pixelCells.length > 0 && pixelCells.every((cell) => unknownAllowed.has(cell.props.background?.light)), 'Unknown percent renders muted circular dots and muted -- glyph without faking 0%')
    assert.ok(pixelCells.some((cell) => cell.props.background?.light === '#A1A1AA'), 'Unknown dot matrix displays muted -- glyph')
  }
  if (fixture === 'bothStale') {
    assert.ok(pixelCells.length >= count * 85, 'Dual windows render tactile circular dot matrices')
    assert.ok(!nodes.some((n) => n.type === 'Text' && n.children.some((c) => typeof c === 'string' && c.includes('旧快照'))))
    const digitColors = new Set(['#16181D', '#D97706', '#DC2626'])
    const fillColors = new Set(['#D4EDE2', '#F6E6C9', '#F8D7D7'])
    assert.ok(pixelCells.some((c) => digitColors.has(c.props.background?.light)), 'Hero percentage digits illuminate directly on circular dots')
    assert.ok(pixelCells.some((c) => fillColors.has(c.props.background?.light)), 'Subtle whisper progress tint sits softly underneath digits')
    assert.ok(pixelCells.some((c) => c.props.background?.light === '#ECEEF2'), 'Unfilled dots rest quietly in soft neutral mist')
  }
  const resetLinks = nodes.filter((n) => n.type === 'Link')
  const roomy = (family === 'systemMedium' && count === 1) || (family === 'systemLarge' && count <= 2)
  assert.equal(resetLinks.length, !invalid && roomy ? 1 : 0, 'Preserve roomy OpenAI reset review link')

  const refresh = nodes.filter((n) => n.type === 'Button')
  assert.equal(refresh.length, invalid ? 0 : 1)
  if (!invalid) {
    assert.equal(refresh[0].props.action, undefined)
    assert.equal(refresh[0].props.intent.definition.name, 'RefreshMonitorIntent')
    assert.deepEqual(Array.from(refresh[0].props.intent.params.accountIDs), Array.from({ length: count }, (_, i) => 101 + i))
    assert.equal(refresh[0].props.intent.params.family, family)
  }

  // Verify no nested contrasting box-in-box cards inside the widget.
  assert.ok(!nodes.some((n) => n !== result.view && n.props?.clipShape?.cornerRadius >= 10 && n.props?.background?.light === '#FFFFFF'), 'Widget uses one seamless surface without box-in-box fragmentation')

  // Verify SwiftUI frame safety: never mix width+maxWidth or height+maxHeight; no object children inside Text.
  for (const n of nodes) {
    assert.ok(!('maxWidth' in (n.props.frame || {})) || !('width' in n.props.frame))
    assert.ok(!('maxHeight' in (n.props.frame || {})) || !('height' in n.props.frame))
    if (n.type === 'Text') assert.ok(!n.children.some((c) => typeof c === 'object'), 'Text must only contain primitive children')
  }

  const images = nodes.filter((n) => n.type === 'Image' && !n.props.systemName)
  assert.equal(images.length, invalid || decoder === 'fail' ? 0 : count)
  for (const image of images) {
    assert.equal(image.props.widgetAccentedRenderingMode, 'fullColor')
    assert.equal(image.props.renderingMode, 'original')
    assert.ok(image.props.image.light.decoded && image.props.image.dark.decoded)
  }

  console.log(`${family} / ${count} account(s) / ${decoder} / ${fixture}${invalid ? ' / error state' : ''}: view tree passed`)
}

for (const [family, max] of [['systemSmall', 1], ['systemMedium', 2], ['systemLarge', 4]]) {
  for (let n = 1; n <= max; n++) render(family, n)
}
render('systemMedium', 2, 'file')
render('systemMedium', 2, 'fail')
render('systemSmall', 1, 'embedded', true)
for (const [family, max] of [['systemSmall', 1], ['systemMedium', 2], ['systemLarge', 4]]) {
  for (let n = 1; n <= max; n++) render(family, n, 'embedded', false, 'bothStale')
}
for (const [family, max] of [['systemSmall', 1], ['systemMedium', 2], ['systemLarge', 4]]) {
  for (let n = 1; n <= max; n++) render(family, n, 'embedded', false, 'single7d')
}
for (const [family, max] of [['systemSmall', 1], ['systemMedium', 2], ['systemLarge', 4]]) {
  for (let n = 1; n <= max; n++) render(family, n, 'embedded', false, 'bothUnknown')
}
// Verify real iPhone SE (narrow) and iPhone 16 Pro Max (wide) adaptive dot-matrix fit bounds.
render('systemSmall', 1, 'embedded', false, 'default', { width: 141, height: 141 })
render('systemMedium', 1, 'embedded', false, 'default', { width: 291, height: 141 })
render('systemMedium', 2, 'embedded', false, 'default', { width: 291, height: 141 })
render('systemSmall', 1, 'embedded', false, 'default', { width: 170, height: 170 })
render('systemMedium', 1, 'embedded', false, 'default', { width: 364, height: 170 })
render('systemLarge', 1, 'embedded', false, 'default', { width: 364, height: 382 })
console.log('37 mocked view-tree checks passed.')
