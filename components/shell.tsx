'use client'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Bookmark,
  Compass,
  Images,
  Sun,
  Moon,
  Sparkles,
  UserRound,
  X,
  LogOut,
  ChevronDown,
  Menu,
  KeyRound,
  CircleCheck,
  CircleAlert
} from 'lucide-react'
import type { User } from '@/lib/types'
type Tone = 'info' | 'success' | 'error'
type Account = {
  user: User | null
  login: () => void
  saved: string[]
  toggle: (id: string) => void
  notify: (message: string, tone?: Tone) => void
}
const account = createContext<Account>(null!)
export const useAccount = () => useContext(account)
export function Avatar({ user }: { user: User }) {
  const [failed, fail] = useState(false)
  return user.avatarUrl && !failed ? (
    <img
      className="avatar"
      src={user.avatarUrl + '&s=72'}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => fail(true)}
    />
  ) : (
    <span className="avatar">{user.login[0].toUpperCase()}</span>
  )
}
export function Shell({ user, children }: { user: User | null; children: React.ReactNode }) {
  const [saved, setSaved] = useState<string[]>([])
  const [toast, setToast] = useState<{ message: string; tone: Tone } | null>(null)
  const [localAllowed, setLocalAllowed] = useState(false)
  const [light, setLight] = useState(false),
    [menu, setMenu] = useState(false),
    [mobile, setMobile] = useState(false)
  const modal = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState(''),
    [local, setLocal] = useState(false)
  const path = usePathname(),
    params = useSearchParams(),
    view = params.get('view') || 'public'
  const key = 'bookmarks:' + (user?.id || 'guest')
  function notify(message: string, tone: Tone = 'info') {
    setToast(message ? { message, tone } : null)
  }
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 5000 : 2400)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    setLocalAllowed(['localhost', '127.0.0.1'].includes(location.hostname) && location.protocol === 'http:')
    setLight(document.documentElement.dataset.theme === 'light')
    try {
      setSaved(JSON.parse(localStorage.getItem(key) || '[]'))
    } catch {}
    if (params.get('login')) notify('GitHub 登录失败，请检查授权与回调地址')
  }, [key])
  useEffect(() => {
    setMobile(false)
    setMenu(false)
  }, [path, params])
  const login = () => {
    setError('')
    setLocal(false)
    modal.current?.showModal()
  }
  function toggle(id: string) {
    const removed = saved.includes(id)
    const next = removed ? saved.filter((x) => x !== id) : [id, ...saved]
    setSaved(next)
    localStorage.setItem(key, JSON.stringify(next))
    notify(removed ? '已取消收藏' : '已添加到收藏')
  }
  const nav = [
    ['public', '发现', Compass],
    ['saved', '我的收藏', Bookmark],
    ['mine', '我的作品', Images]
  ] as const
  return (
    <account.Provider value={{ user, login, saved, toggle, notify }}>
      <header className="top">
        <div className="wrap flex h-full items-center">
          <Link className="brand flex items-center" href="/">
            <img src="/icon.svg" width="36" height="36" alt="" />
            AI Gallery
          </Link>
          <nav className={mobile ? 'opened' : ''}>
            {nav.map(([id, label, Icon]) => (
              <Link
                key={id}
                href={id === 'public' ? '/' : '/?view=' + id}
                className={path === '/' && view === id ? 'selected' : ''}
                onClick={() => setMobile(false)}
              >
                <Icon size={18} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center actions">
            <button
              className="icon theme"
              title={light ? '切换深色模式' : '切换浅色模式'}
              onClick={() => {
                const t = light ? 'dark' : 'light'
                document.documentElement.dataset.theme = t
                setLight(!light)
                localStorage.setItem('theme', t)
              }}
            >
              {light ? <Moon /> : <Sun />}
            </button>
            <Link className="btn primary" href="/generate">
              <Sparkles size={17} fill="currentColor" />
              开始创作
            </Link>
            {user ? (
              <div className="relative">
                <button title="账户菜单" className="flex items-center gap-1" onClick={() => setMenu(!menu)}>
                  <Avatar user={user} />
                  <ChevronDown size={14} />
                </button>
                {menu && (
                  <div className="popover">
                    <span>{user.name || user.login}</span>
                    <button
                      onClick={async () => {
                        await fetch('/api/logout', { method: 'POST' })
                        location.assign('/')
                      }}
                    >
                      <LogOut size={16} />
                      退出登录
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button className="btn signin" onClick={login}>
                <UserRound size={17} />
                <span>登录</span>
              </button>
            )}
            <button className="icon mobile" title="导航菜单" onClick={() => setMobile(!mobile)}>
              {mobile ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      {children}
      <dialog
        ref={modal}
        className="login-modal"
        onClick={(e) => {
          if (e.target === modal.current) modal.current.close()
        }}
      >
        <div className="p-8">
          <button className="icon absolute top-4 right-4" title="关闭" onClick={() => modal.current?.close()}>
            <X />
          </button>
          <img src="/icon.svg" width="44" height="44" alt="" />
          <h2 className="mt-5 mb-2 text-2xl font-bold">{local ? '本地创作者登录' : '登录 AI Gallery'}</h2>
          {!local ? (
            <>
              <p className="sub mb-6">登录后可创作、管理并发布自己的作品。</p>
              <a
                className="btn primary w-full"
                href={'/api/auth?to=' + encodeURIComponent(path + '?' + params.toString())}
              >
                使用 GitHub 登录
              </a>
              {localAllowed && (
                <button className="btn w-full mt-3" onClick={() => setLocal(true)}>
                  <KeyRound size={17} />
                  本地登录码
                </button>
              )}
            </>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                const res = await fetch('/api/local', {
                  method: 'POST',
                  body: String(new FormData(e.currentTarget).get('code'))
                })
                if (res.ok) location.reload()
                else setError('登录码不正确，请重新输入')
              }}
            >
              <p className="sub mb-5">输入本机项目 data/login-code 文件内的登录码。</p>
              <input
                className="field"
                aria-label="本地登录码"
                name="code"
                type="password"
                autoComplete="current-password"
                required
              />
              {error && <p className="warn">{error}</p>}
              <button className="btn primary mt-4 w-full">登录</button>
            </form>
          )}
        </div>
      </dialog>
      {toast && (
        <div role={toast.tone === 'error' ? 'alert' : 'status'} className={'toast ' + toast.tone}>
          {toast.tone === 'success' && <CircleCheck size={18} aria-hidden />}
          {toast.tone === 'error' && <CircleAlert size={18} aria-hidden />}
          <span>{toast.message}</span>
          {toast.tone === 'error' && (
            <button type="button" aria-label="关闭提示" onClick={() => setToast(null)}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
    </account.Provider>
  )
}
