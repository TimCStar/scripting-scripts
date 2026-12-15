const { test } = require('node:test')
const assert = require('node:assert/strict')
const { harness, walk } = require('../tools/harness.cjs')
const config = {
  baseURL: 'https://example.test',
  mode: 'session',
  days: 30,
  zone: 'Asia/Shanghai',
  revision: 'test',
}
function pageFor(h) {
  const page = h.renderComponent(h.load('settings.tsx').Settings)
  const node = (type, title) =>
    walk(page.render()).find((n) => n.type === type && n.props.title === title)
  return {
    page,
    node,
    login: () => node('Button', '登录并保存连接').props.action(),
  }
}
function sessionReply() {
  return {
    ok: true,
    status: 200,
    cookies: [
      { name: 'renewlet_session', value: 'session-test' },
      { name: 'renewlet_csrf', value: 'csrf-test' },
    ],
    json: async () => ({
      ok: true,
      data: { type: 'session', session: { expiresAt: '2099-01-01T00:00:00Z' } },
    }),
  }
}

test('settings exposes a SecureField and sends its exact password without a password dialog or persistent copy', async () => {
  let submitted,
    logins = 0
  const h = harness({
    config,
    fetcher: async (url, init) => {
      if (url.endsWith('/auth/login')) {
        logins++
        submitted = JSON.parse(init.body)
        return sessionReply()
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          data: { subscriptions: [], nextCursor: null },
        }),
      }
    },
  })
  h.bridge.Dialog.prompt = async () => {
    throw Error('Password must be entered inline')
  }
  const { page, node, login } = pageFor(h)
  node('Toggle', '记住密码并保持登录').props.onChanged(false)
  node('TextField', '登录邮箱').props.onChanged('test@example.com')
  const fakePassword = ' test-password-value '
  node('SecureField', '登录密码').props.onChanged(fakePassword)
  await login()
  assert.equal(logins, 1)
  assert.equal(submitted.password, fakePassword)
  assert.equal(node('SecureField', '登录密码').props.value, '')
  assert.equal(h.result.dismissed, true)
  assert.equal(
    JSON.stringify([...h.data, ...h.keys]).includes(fakePassword),
    false,
  )
  assert.equal(
    h.load('state.ts').credential(h.load('state.ts').readConfig()).session,
    'session-test',
  )
})

test('empty password produces an explicit message and no network request; failed login clears submitted password', async () => {
  let requests = 0
  const h = harness({
    config,
    fetcher: async () => {
      requests++
      return { ok: false, status: 401 }
    },
  })
  const { page, node, login } = pageFor(h)
  node('TextField', '登录邮箱').props.onChanged('test@example.com')
  await login()
  assert.equal(requests, 0)
  assert.ok(
    walk(page.render()).some(
      (n) =>
        n.type === 'Text' && n.children.join('').includes('请填写登录密码'),
    ),
  )
  node('SecureField', '登录密码').props.onChanged('test-password')
  await login()
  assert.equal(requests, 1)
  assert.equal(node('SecureField', '登录密码').props.value, '')
  assert.equal(h.result.dismissed, undefined)
  assert.equal(h.keys.size, 0)
})

test('changing connection mode and leaving settings clears the password', () => {
  const h = harness({ config }),
    { page, node } = pageFor(h)
  node('SecureField', '登录密码').props.onChanged('test-password')
  node('Picker', '连接模式').props.onChanged('public')
  assert.equal(node('SecureField', '登录密码'), undefined)
  node('Picker', '连接模式').props.onChanged('session')
  assert.equal(node('SecureField', '登录密码').props.value, '')
  node('SecureField', '登录密码').props.onChanged('test-password')
  page.render().props.onDisappear()
  assert.equal(node('SecureField', '登录密码').props.value, '')
})

test('public API connects with bare domain, strips Bearer prefix, and writes normalized HTTPS URL back', async () => {
  let requestedURL = ''
  let authHeader = ''
  const h = harness({
    config: { ...config, baseURL: '', mode: 'public' },
    fetcher: async (url, init) => {
      requestedURL = url
      authHeader = init.headers.Authorization
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          data: { subscriptions: [], nextCursor: null },
        }),
      }
    },
  })
  h.bridge.Dialog.prompt = async () => '  Bearer rlt_public_test_token  '
  const { page, node } = pageFor(h)
  node('TextField', '站点地址').props.onChanged('subs.ovo.today/api/public/v1')
  await node('Button', '输入 Token 并保存连接').props.action()
  assert.equal(
    requestedURL,
    'https://subs.ovo.today/api/public/v1/subscriptions?limit=100',
  )
  assert.equal(authHeader, 'Bearer rlt_public_test_token')
  assert.equal(node('TextField', '站点地址').props.value, 'https://subs.ovo.today')
  assert.equal(h.result.dismissed, true)
  const saved = h.load('state.ts').readConfig()
  assert.equal(saved.baseURL, 'https://subs.ovo.today')
  assert.equal(
    h.load('state.ts').credential(saved).token,
    'rlt_public_test_token',
  )
})

test('remember-password saves credentials only in Keychain, pre-fills settings, auto-relogins on expiry/401, and clears on forget', async () => {
  let logins = 0
  let listCalls = 0
  let failNextList401 = false
  const h = harness({
    config,
    fetcher: async (url, init) => {
      if (url.endsWith('/auth/login')) {
        logins++
        const body = JSON.parse(init.body)
        assert.equal(body.email, 'me@example.com')
        assert.equal(body.password, 'my-secret-pass')
        return {
          ok: true,
          status: 200,
          cookies: [
            { name: 'renewlet_session', value: `session-${logins}` },
            { name: 'renewlet_csrf', value: `csrf-${logins}` },
          ],
          json: async () => ({
            ok: true,
            data: { type: 'session', session: { expiresAt: '2099-01-01T00:00:00Z' } },
          }),
        }
      }
      listCalls++
      if (failNextList401) {
        failNextList401 = false
        return { ok: false, status: 401, json: async () => ({}) }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          data: {
            subscriptions: [
              {
                ...h.load('model.ts').newSubscription('2026-10-10'),
                id: `sub-${listCalls}`,
                name: 'Cloud',
              },
            ],
            nextCursor: null,
          },
        }),
      }
    },
  })
  const { node, login } = pageFor(h)
  assert.equal(node('Toggle', '记住密码并保持登录').props.value, true)
  node('TextField', '登录邮箱').props.onChanged('me@example.com')
  node('SecureField', '登录密码').props.onChanged('my-secret-pass')
  await login()
  assert.equal(logins, 1)
  assert.equal(JSON.stringify([...h.data]).includes('my-secret-pass'), false)

  const state = h.load('state.ts')
  const savedCfg = state.readConfig()
  assert.equal(state.savedLogin(savedCfg.baseURL).email, 'me@example.com')
  assert.equal(state.savedLogin(savedCfg.baseURL).password, 'my-secret-pass')

  // Re-opening Settings pre-fills saved email and password from Keychain.
  const reopened = pageFor(h)
  assert.equal(reopened.node('TextField', '登录邮箱').props.value, 'me@example.com')
  assert.equal(reopened.node('SecureField', '登录密码').props.value, 'my-secret-pass')

  // Local expiry triggers transparent auto-relogin and persists fresh session.
  const authKey = 'renewlet.auth.' + encodeURIComponent(savedCfg.baseURL) + '.session'
  h.keys.set(
    authKey,
    JSON.stringify({
      baseURL: savedCfg.baseURL,
      mode: 'session',
      credential: {
        mode: 'session',
        session: 'expired-s',
        csrf: 'expired-c',
        expiresAt: '2000-01-01T00:00:00Z',
      },
    }),
  )
  const snap1 = await state.refresh(savedCfg)
  assert.equal(snap1.cached, undefined)
  assert.equal(logins, 2)
  assert.equal(state.credential(savedCfg).session, 'session-2')

  // Server 401 also triggers transparent auto-relogin once and succeeds.
  failNextList401 = true
  const snap2 = await state.refresh(savedCfg)
  assert.equal(snap2.cached, undefined)
  assert.equal(logins, 3)
  assert.equal(state.credential(savedCfg).session, 'session-3')

  // Forget wipes both session cookies and saved password from Keychain.
  state.forget(savedCfg)
  assert.equal(state.savedLogin(savedCfg.baseURL), null)
  assert.equal(state.credential(savedCfg), null)
  assert.equal(JSON.stringify([...h.data, ...h.keys]).includes('my-secret-pass'), false)
})
