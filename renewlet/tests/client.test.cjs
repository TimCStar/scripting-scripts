const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  { harness } = require('../tools/harness.cjs')
const reply = (data, status = 200, cookies = []) => ({
  ok: status === 200,
  status,
  cookies,
  json: async () => ({ ok: true, data }),
})
function setup(fetcher, cred = { mode: 'public', token: 'test-token' }) {
  const h = harness()
  return {
    h,
    client: new (h.load('client.ts').RenewletClient)(
      'https://example.test/sub',
      cred,
      fetcher,
    ),
    m: h.load('model.ts'),
  }
}
test('list follows opaque cursors, deduplicates ids, leaves credentials in headers and rejects redirects', async () => {
  let calls = []
  const { client, m } = setup(async (url, init) => {
    calls.push({ url, init })
    return reply({
      subscriptions: [
        {
          ...m.newSubscription('2026-10-10'),
          id: calls.length === 1 ? 'a' : 'b',
          name: 'A',
        },
      ],
      nextCursor: calls.length === 1 ? 'c+/?' : null,
    })
  })
  assert.equal((await client.list()).length, 2)
  assert.match(calls[1].url, /cursor=c%2B%2F%3F/)
  assert.equal(calls[0].init.headers.Authorization, 'Bearer test-token')
  assert.equal(calls[0].url.includes('test-token'), false)
  assert.equal(await calls[0].init.handleRedirect(), null)
})
test('repeated cursor and malformed response fail rather than treating a partial list as all', async () => {
  const { client } = setup(async () =>
    reply({ subscriptions: [], nextCursor: 'loop' }),
  )
  await assert.rejects(() => client.list(), /重复/)
  const bad = setup(async () =>
    reply({ subscriptions: [{ id: 'bad' }], nextCursor: null }),
  ).client
  await assert.rejects(() => bad.list())
})
test('read-only tokens cannot write; session PATCH uses CSRF, origin, escaped id', async () => {
  const ro = setup(() => {
    throw Error('must not fetch')
  }).client
  await assert.rejects(() => ro.save(null, {}), /登录/)
  let call
  const { client, m } = setup(
    async (url, init) => {
      call = { url, init }
      return reply({
        subscription: {
          ...m.newSubscription('2026-10-10'),
          id: 'a/b',
          name: 'A',
        },
      })
    },
    {
      mode: 'session',
      session: 's',
      csrf: 'c',
      expiresAt: '2099-01-01T00:00:00Z',
    },
  )
  await client.save('a/b', { name: 'B' })
  assert.equal(call.init.method, 'PATCH')
  assert.equal(call.init.headers.Cookie, 'renewlet_session=s; renewlet_csrf=c')
  assert.equal(call.init.headers['X-Renewlet-CSRF'], 'c')
  assert.equal(call.init.headers.Origin, 'https://example.test')
  assert.match(call.url, /a%2Fb$/)
})
test('session expiry stops requests and errors never echo server secrets', async () => {
  const expired = setup(
    () => {
      throw Error('must not fetch')
    },
    {
      mode: 'session',
      session: 's',
      csrf: 'c',
      expiresAt: '2000-01-01T00:00:00Z',
    },
  ).client
  await assert.rejects(() => expired.list(), /过期/)
  const denied = setup(async () => ({
    ok: false,
    status: 401,
    json: async () => ({ password: 'SECRET' }),
  })).client
  await assert.rejects(
    () => denied.list(),
    (e) => !e.message.includes('SECRET') && /凭证/.test(e.message),
  )
})
test('native login extracts only session and CSRF cookies, MFA is a separate exchange', async () => {
  let count = 0
  const { client } = setup(
    async () =>
      ++count === 1
        ? reply({ type: 'mfa_required', ticketId: 'ticket', methods: ['totp'] })
        : reply(
            { type: 'session', session: { expiresAt: '2099-01-01T00:00:00Z' } },
            200,
            [
              { name: 'renewlet_session', value: 'session' },
              { name: 'renewlet_csrf', value: 'csrf' },
              { name: 'tracking', value: 'ignored' },
            ],
          ),
    null,
  )
  assert.equal(
    (await client.login('test@example.com', 'fake')).ticket,
    'ticket',
  )
  const cred = await client.verify('ticket', '123456', 'totp')
  assert.equal(cred.session, 'session')
  assert.equal(cred.csrf, 'csrf')
  assert.equal('tracking' in cred, false)
})
test('same-origin HTTPS GET redirects are allowed while cross-origin redirects are rejected; sliding cookies persist', async () => {
  let updated = null
  const h = harness()
  const m = h.load('model.ts')
  const client = new (h.load('client.ts').RenewletClient)(
    'https://example.test/sub',
    { mode: 'session', session: 'old-s', csrf: 'old-c', expiresAt: '2099-01-01T00:00:00Z' },
    async (_url, init) => {
      assert.equal(await init.handleRedirect({ url: 'https://evil.invalid/steal' }), null)
      const same = await init.handleRedirect({ url: 'https://example.test/sub/api/app/subscriptions?limit=100' })
      assert.equal(same.url, 'https://example.test/sub/api/app/subscriptions?limit=100')
      assert.match(init.headers['Cache-Control'], /no-cache/)
      return reply(
        { subscriptions: [{ ...m.newSubscription('2026-10-10'), id: 'x', name: 'X' }], nextCursor: null },
        200,
        [{ name: 'renewlet_session', value: 'rotated-s' }],
      )
    },
    { onCredentialUpdated: (c) => { updated = c } },
  )
  const list = await client.list()
  assert.equal(list.length, 1)
  assert.equal(updated.session, 'rotated-s')
  assert.equal(updated.csrf, 'old-c')
})

test('public API strips optional Bearer prefix, omits undefined body on GET, and wraps parse errors cleanly', async () => {
  let seenInit
  const { client, m } = setup(
    async (_url, init) => {
      seenInit = init
      return reply({
        subscriptions: [
          { ...m.newSubscription('2026-10-10'), id: 'p1', name: 'Pro' },
        ],
        nextCursor: null,
      })
    },
    { mode: 'public', token: 'Bearer rlt_example_token' },
  )
  const list = await client.list()
  assert.equal(list.length, 1)
  assert.equal(seenInit.headers.Authorization, 'Bearer rlt_example_token')
  assert.equal('body' in seenInit, false)

  const h = harness()
  const clientMod = h.load('client.ts')
  const bad = new clientMod.RenewletClient(
    'subs.ovo.today',
    { mode: 'public', token: 'rlt_test' },
    async () => reply({ subscriptions: [{ id: 'broken' }], nextCursor: null }),
  )
  assert.equal(bad.baseURL, 'https://subs.ovo.today')
  await assert.rejects(
    () => bad.list(),
    (e) => e instanceof clientMod.ClientError && /订阅响应格式不兼容/.test(e.message),
  )
})

test('fetch is invoked unbound, truncated ellipsis tokens are caught, and transport errors surface redacted diagnostics', async () => {
  let receiver = 'unset'
  const h = harness()
  const clientMod = h.load('client.ts')
  const m = h.load('model.ts')
  const okClient = new clientMod.RenewletClient(
    'https://subs.ovo.today',
    { mode: 'public', token: '\u200B"Bearer rlt_clean_token_123"\uFEFF' },
    async function (_url, init) {
      'use strict'
      receiver = this
      assert.equal(init.headers.Authorization, 'Bearer rlt_clean_token_123')
      return reply({
        subscriptions: [{ ...m.newSubscription('2026-10-10'), id: 'ok1', name: 'OK' }],
        nextCursor: null,
      })
    },
  )
  assert.equal((await okClient.list()).length, 1)
  assert.equal(receiver, undefined)

  const truncated = new clientMod.RenewletClient(
    'https://subs.ovo.today',
    { mode: 'public', token: 'rlt_12345678…' },
    async () => {
      throw Error('must not fetch')
    },
  )
  await assert.rejects(() => truncated.list(), /省略号/)

  const failing = new clientMod.RenewletClient(
    'https://subs.ovo.today',
    { mode: 'public', token: 'rlt_valid_ascii_token' },
    async () => {
      throw new TypeError(
        'An SSL error has occurred for https://subs.ovo.today/api?k=secret Bearer rlt_secret_token_abcdefghijklmnopqrstuvwxyz1234',
      )
    },
  )
  await assert.rejects(
    () => failing.list(),
    (e) =>
      e instanceof clientMod.ClientError &&
      /TLS \/ 证书校验失败/.test(e.message) &&
      /SSL error/.test(e.message) &&
      !e.message.includes('subs.ovo.today') &&
      !e.message.includes('secret'),
  )
})

test('session client proactively refreshes near-expiry sessions and recovers from server 401 without looping', async () => {
  const h = harness()
  const clientMod = h.load('client.ts')
  const m = h.load('model.ts')
  let relogins = 0
  let seenCookie = ''
  const nearExpiry = new Date(Date.now() + 2 * 3600 * 1000).toISOString()
  const cl = new clientMod.RenewletClient(
    'https://subs.ovo.today',
    { mode: 'session', session: 'old-s', csrf: 'old-c', expiresAt: nearExpiry },
    async (_url, init) => {
      seenCookie = init.headers.Cookie
      return reply({
        subscriptions: [{ ...m.newSubscription('2026-10-10'), id: 's1', name: 'S1' }],
        nextCursor: null,
      })
    },
    {
      onRelogin: async () => {
        relogins++
        return {
          mode: 'session',
          session: 'fresh-s',
          csrf: 'fresh-c',
          expiresAt: '2099-01-01T00:00:00Z',
        }
      },
    },
  )
  assert.equal((await cl.list()).length, 1)
  assert.equal(relogins, 1)
  assert.equal(seenCookie, 'renewlet_session=fresh-s; renewlet_csrf=fresh-c')

  // Persistent 401 only attempts relogin once and does not infinite-loop.
  let relogin401 = 0
  let calls401 = 0
  const stubborn = new clientMod.RenewletClient(
    'https://subs.ovo.today',
    { mode: 'session', session: 's1', csrf: 'c1', expiresAt: '2099-01-01T00:00:00Z' },
    async () => {
      calls401++
      return { ok: false, status: 401, json: async () => ({}) }
    },
    {
      onRelogin: async () => {
        relogin401++
        return {
          mode: 'session',
          session: 's2',
          csrf: 'c2',
          expiresAt: '2099-01-01T00:00:00Z',
        }
      },
    },
  )
  await assert.rejects(() => stubborn.list(), /凭证无效或已过期/)
  assert.equal(relogin401, 1)
  assert.equal(calls401, 2)
})
