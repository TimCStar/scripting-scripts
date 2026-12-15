import {
  Form,
  Section,
  Text,
  TextField,
  SecureField,
  Picker,
  Toggle,
  Button,
  Widget,
  Dialog,
  Link,
  Navigation,
  NavigationLink,
  useState,
  fetch,
} from 'scripting'
import {
  readConfig,
  saveConnection,
  credential,
  savedLogin,
  disconnect,
  forget,
  resetDemo,
  type SavedLogin,
} from './state'
import {
  normalizeURL,
  today,
  refreshIntervals,
  type Config,
  type Mode,
  type Family,
  type Subscription,
} from './model'
import {
  RenewletClient,
  ClientError,
  cleanPublicToken,
  errorMessage,
  type Fetcher,
  type Credential,
} from './client'
import { palette } from './ui'
import { IconDiagnostics } from './icon-diagnostics'

export function Settings() {
  const [original] = useState(readConfig),
    [remembered] = useState<SavedLogin | null>(() =>
      original.baseURL ? savedLogin(original.baseURL) : null,
    ),
    [url, setURL] = useState(original.baseURL),
    [mode, setMode] = useState<Mode>(original.mode),
    [days, setDays] = useState(original.days),
    [zone, setZone] = useState(original.zone),
    [refreshMinutes, setRefreshMinutes] = useState(original.refreshMinutes || 30),
    [email, setEmail] = useState(remembered?.email || ''),
    [password, setPassword] = useState(remembered?.password || ''),
    [remember, setRemember] = useState(
      () => !!remembered || !(original.mode === 'session' && credential(original)),
    ),
    [message, setMessage] = useState(
      remembered
        ? '已在本机钥匙串记住账号密码，会话过期会自动重登。'
        : '凭证仅保存在本机钥匙串（不同步 iCloud），开启“记住密码”可自动保持登录态。',
    ),
    [busy, setBusy] = useState(false),
    [gate] = useState(() => ({ busy: false })),
    dismiss = Navigation.useDismiss()

  function draft(newLogin: boolean): Config {
    try {
      today(zone)
    } catch {
      throw new ClientError('时区无效，请输入 IANA 时区，例如 Asia/Shanghai')
    }
    const baseURL = mode === 'demo' && !url.trim() ? '' : normalizeURL(url)
    const keepRevision =
      !newLogin &&
      original.mode === mode &&
      original.baseURL === baseURL &&
      !!original.revision &&
      original.revision !== 'invalid'
    return {
      baseURL,
      mode,
      days,
      zone,
      refreshMinutes,
      revision: keepRevision
        ? original.revision
        : Date.now() + '-' + Math.random().toString(36).slice(2),
    }
  }

  async function connect(newLogin: boolean) {
    if (gate.busy) return
    gate.busy = true
    setBusy(true)
    try {
      const c = draft(newLogin)
      if (c.baseURL && c.baseURL !== url) setURL(c.baseURL)
      let secret: Credential | undefined
      let rememberLogin: SavedLogin | null | undefined
      if (mode === 'public' && newLogin) {
        const token = await Dialog.prompt({
          title: 'Renewlet Public API Token',
          message: '在 Renewlet 设置中创建（rlt_ 开头），只提供读取权限。',
          obscureText: true,
          placeholder: 'rlt_…',
        })
        if (token === null) return
        secret = { mode: 'public', token: cleanPublicToken(token) }
      } else if (mode === 'session' && newLogin) {
        const submittedEmail = email.trim()
        if (!submittedEmail) throw new ClientError('请先填写登录邮箱')
        if (!password) throw new ClientError('请填写登录密码')
        const submittedPassword = password
        setPassword('')
        const cl = new RenewletClient(c.baseURL, null, fetch as Fetcher),
          result = await cl.login(submittedEmail, submittedPassword)
        if (result.ticket) {
          const methods = result.methods?.filter((v) =>
            ['totp', 'recovery_code'].includes(v),
          ) || ['totp']
          const choice =
            methods.length > 1
              ? await Dialog.actionSheet({
                  title: '两步验证',
                  actions: methods.map((v) => ({
                    label: v === 'totp' ? '身份验证器' : '恢复码',
                  })),
                })
              : 0
          if (choice === null) return
          const method = methods[choice] as 'totp' | 'recovery_code',
            code = await Dialog.prompt({
              title: method === 'totp' ? '输入六位验证码' : '输入恢复码',
              obscureText: method === 'recovery_code',
            })
          if (code === null) return
          secret = await cl.verify(result.ticket, code, method)
        } else secret = result.credential
        rememberLogin = remember
          ? { email: submittedEmail, password: submittedPassword }
          : null
      } else if (mode === 'session' && !newLogin) {
        if (!remember) rememberLogin = null
        else if (email.trim() && password) {
          rememberLogin = { email: email.trim(), password }
        }
      }
      let verifiedSubscriptions: Subscription[] | undefined
      if (mode !== 'demo') {
        secret = secret || credential(c) || undefined
        const fallbackLogin =
          mode === 'session'
            ? rememberLogin || savedLogin(c.baseURL)
            : null
        if (!secret && !fallbackLogin) {
          throw new ClientError('请先连接或登录，切换站点不能复用原站凭证')
        }
        const verifyClient = new RenewletClient(
          c.baseURL,
          secret || null,
          fetch as Fetcher,
          {
            retryTransient: true,
            ...(fallbackLogin
              ? {
                  onRelogin: async () => {
                    const res = await new RenewletClient(
                      c.baseURL,
                      null,
                      fetch as Fetcher,
                    ).login(fallbackLogin.email, fallbackLogin.password)
                    if (res.ticket) {
                      throw new ClientError('会话已过期且需要两步验证，请重新登录')
                    }
                    if (res.credential) secret = res.credential
                    return res.credential || null
                  },
                }
              : {}),
          },
        )
        verifiedSubscriptions = await verifyClient.list()
      }
      saveConnection(
        c,
        secret,
        verifiedSubscriptions,
        rememberLogin !== undefined ? { rememberLogin } : undefined,
      )
      setMessage(
        mode === 'session' && remember
          ? '已保存并记住密码，会话过期将自动续登。'
          : '已保存并完成同步，小组件已立即更新。',
      )
      dismiss()
    } catch (e) {
      setMessage(errorMessage(e))
    } finally {
      gate.busy = false
      setBusy(false)
    }
  }

  async function logout(localOnly = false) {
    if (gate.busy) return
    if (
      !(await Dialog.confirm({
        title: localOnly ? '移除本机凭证？' : '退出登录？',
        message: localOnly
          ? '清除当前已保存连接的凭证和快照；不会撤销服务器会话。'
          : '撤销当前已保存连接的会话并移除本机凭证。',
      }))
    )
      return
    gate.busy = true
    setBusy(true)
    try {
      if (localOnly) forget(original)
      else await disconnect(original)
      setPassword('')
      setMessage('已移除凭证、记住的密码和快照。')
    } catch (e) {
      setMessage(errorMessage(e) + '；网络不可用时可选择仅移除本机凭证。')
    } finally {
      gate.busy = false
      setBusy(false)
    }
  }

  return (
    <Form
      navigationTitle="连接与组件"
      navigationBarTitleDisplayMode="inline"
      onDisappear={() => setPassword('')}
    >
      <Section
        header={<Text>你的 Renewlet</Text>}
        footer={
          <Text>
            使用站点根地址或部署子路径，不含
            /api。登录会话支持邮箱密码与身份验证器 / 恢复码。启用 Turnstile 或仅
            Passkey 的站点，可先使用只读 Token 并通过网页管理。
          </Text>
        }
      >
        <Picker
          title="连接模式"
          value={mode}
          onChanged={(v) => {
            setPassword('')
            setMode(v as Mode)
          }}
          disabled={busy}
        >
          <Text tag="demo">演示账本</Text>
          <Text tag="public">Public API · 只读</Text>
          <Text tag="session">登录会话 · 添加 / 编辑</Text>
        </Picker>
        <TextField
          title="站点地址"
          prompt="subs.example.com 或 https://…"
          value={url}
          onChanged={setURL}
          disabled={busy}
        />
        {mode === 'session' ? (
          <>
            <TextField
              title="登录邮箱"
              prompt="输入 Renewlet 邮箱"
              value={email}
              onChanged={setEmail}
              keyboardType="emailAddress"
              disabled={busy}
            />
            <SecureField
              title="登录密码"
              prompt={
                remembered ? '已保存钥匙串，可直接登录或修改' : '输入 Renewlet 密码'
              }
              value={password}
              onChanged={setPassword}
              disabled={busy}
            />
            <Toggle
              title="记住密码并保持登录"
              value={remember}
              onChanged={setRemember}
              disabled={busy}
            />
          </>
        ) : null}
        {mode !== 'demo' ? (
          <Button
            title={
              busy
                ? '连接中…'
                : mode === 'session'
                  ? '登录并保存连接'
                  : '输入 Token 并保存连接'
            }
            action={() => connect(true)}
            disabled={busy}
          />
        ) : null}
        <Button
          title={
            mode === 'demo' ? '保存演示与偏好' : '保存偏好（保留本站已有凭证）'
          }
          action={() => connect(false)}
          disabled={busy}
        />
        <Text font={12} foregroundStyle={palette.secondary}>
          {message}
        </Text>
      </Section>
      <Section
        header={<Text>续订窗口与同步</Text>}
        footer={
          <Text>
            组件只显示进行中 /
            试用中的未来项目，修改偏好不会清空已有图标与缓存。可点击小组件右上角按钮立即同步；同步失败后约 5 分钟自动快速重试。
          </Text>
        }
      >
        <Picker
          title="组件未来天数"
          value={days}
          onChanged={(v) => setDays(Number(v))}
        >
          {[7, 14, 30, 60, 90].map((n) => (
            <Text key={n} tag={n}>
              {n} 天
            </Text>
          ))}
        </Picker>
        <Picker
          title="组件申请刷新间隔"
          value={refreshMinutes}
          onChanged={(v) => setRefreshMinutes(Number(v))}
        >
          {refreshIntervals.map((m) => (
            <Text key={m} tag={m}>
              {m} 分钟
            </Text>
          ))}
        </Picker>
        <TextField
          title="账本时区"
          prompt="Asia/Shanghai"
          value={zone}
          onChanged={setZone}
        />
        <Text font={11} foregroundStyle={palette.muted}>
          使用与 Renewlet 账户相同的时区。日期不会按 UTC 午夜错误减一天。
        </Text>
      </Section>
      <Section header={<Text>组件预览</Text>}>
        {(['systemSmall', 'systemMedium', 'systemLarge'] as Family[]).map(
          (f, i) => (
            <Button
              key={f}
              title={['预览小号', '预览中号', '预览大号'][i]}
              action={() => Widget.preview({ family: f })}
            />
          ),
        )}
        <Text font={11} foregroundStyle={palette.muted}>
          预览使用已保存连接；修改偏好后请先保存。
        </Text>
      </Section>
      {original.mode !== 'demo' ? (
        <Section header={<Text>当前已保存连接</Text>}>
          <NavigationLink destination={<IconDiagnostics />}>
            <Text>图标检查与重新加载</Text>
          </NavigationLink>
          <Text font={12} foregroundStyle={palette.muted}>
            {original.baseURL}
          </Text>
          <Button
            title="退出并移除凭证"
            action={() => logout()}
            disabled={busy}
          />
          <Button
            title="仅移除本机凭证和快照"
            action={() => logout(true)}
            disabled={busy}
          />
        </Section>
      ) : (
        <Section>
          <Button
            title="恢复虚构演示账本"
            action={async () => {
              if (
                await Dialog.confirm({
                  title: '重置演示？',
                  message: '清除本机演示账本的修改，不影响服务器数据。',
                })
              ) {
                resetDemo()
                setMessage('演示账本已恢复。')
              }
            }}
          />
        </Section>
      )}
      {(() => {
        try {
          const href = url.trim() ? normalizeURL(url) : ''
          return href ? (
            <Section>
              <Link url={href}>
                <Text foregroundStyle={palette.accent}>打开 Renewlet 网页 ↗</Text>
              </Link>
            </Section>
          ) : null
        } catch {
          return null
        }
      })()}
    </Form>
  )
}
