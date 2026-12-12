// Mock host execution for App Intent lifecycle, stale-revision recovery, and timeout safety.
const ts = require('typescript'), fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict')
const code = ts.transpileModule(fs.readFileSync('app_intents.tsx', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

async function check(mode) {
  const events = [], module = { exports: {} }
  let definition, release, observedTarget
  const pending = new Promise((resolve) => { release = resolve })
  const currentConfig = { version: 1, demo: false, baseURL: 'https://example.org', revision: 'r2', accountIDs: [101, 102], refreshMinutes: 15, staleMinutes: 60 }
  const selection = mode === 'stale-revision'
    ? { accountIDs: [101], identity: 'https://example.org|r1|101', family: 'systemMedium', parameter: '101,102' }
    : { accountIDs: [101], identity: 'https://example.org|r2|101,102', family: 'systemSmall', parameter: '' }
  const fetch = () => { throw Error('Unexpected real network') }
  const bridge = {
    fetch,
    AppIntentProtocol: { AppIntent: 'AppIntent' },
    AppIntentManager: { register: (d) => { definition = d; return (params) => ({ params }) } },
    Widget: { reloadAll: () => events.push('reload') },
  }
  const state = { readConfig: () => currentConfig, identity: (c) => `${c.baseURL}|${c.revision}|${c.accountIDs.join(',')}` }
  const model = { selectWidgetIDs: (c, p) => (p ? p.split(',').map(Number) : c.accountIDs.slice(0, 1)) }
  const refresh = {
    refreshMonitor: async (params, fetcher, opts) => {
      observedTarget = params
      assert.equal(fetcher, fetch)
      assert.equal(opts.source, 'intent')
      events.push('fetch')
      await pending
      if (mode === 'throw') throw Error('fixture')
      events.push('saved')
      return { status: mode === 'outcome' ? 'failed' : 'ok', notice: mode === 'outcome' ? '缓存保存失败' : '' }
    },
  }
  vm.runInNewContext(`(function(require,module,exports){${code}})`, { console, setTimeout, clearTimeout, AbortController })(
    (name) => name === 'scripting' ? bridge : name === './refresh' ? refresh : name === './state' ? state : model,
    module,
    module.exports,
  )
  assert.equal(definition.protocol, 'AppIntent')
  assert.equal(definition.name, 'RefreshMonitorIntent')
  const performed = definition.perform(selection)
  assert.deepEqual(events, ['fetch'])
  release()
  if (mode === 'throw' || mode === 'outcome') await assert.rejects(performed)
  else await performed
  assert.deepEqual(events, mode === 'throw' ? ['fetch', 'reload'] : ['fetch', 'saved', 'reload'])
  if (mode === 'stale-revision') {
    assert.equal(observedTarget.identity, state.identity(currentConfig), 'Stale widget revision resolves against current config')
    assert.deepEqual(observedTarget.accountIDs, [101, 102])
  }
}

;(async () => {
  await check('ok')
  await check('throw')
  await check('outcome')
  await check('stale-revision')
  console.log('4 mock App Intent lifecycle checks passed.')
})().catch((error) => { console.error(error); process.exitCode = 1 })
