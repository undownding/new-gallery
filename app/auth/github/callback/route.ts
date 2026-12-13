import { cookies } from 'next/headers'
import { githubUser, session, origin } from '@/lib/auth'
import { redirect } from 'next/navigation'
import { fetch, ProxyAgent } from 'undici'
export async function GET(request: Request) {
  const jar = await cookies(),
    state = jar.get('oauth_state')?.value
  jar.delete('oauth_state')
  const q = new URL(request.url).searchParams,
    code = q.get('code')
  const base = origin(request)
  if (!base) return new Response(null, { status: 400 })
  let target = base + '/'
  try {
    const entry = JSON.parse(state || '{}')
    if (!entry.state || entry.state !== q.get('state') || !code) throw Error()
    const dest = new URL(entry.target, base)
    if (dest.origin === base) target = dest.href
    const proxy = process.env.HTTPS_PROXY
    const options = {
      signal: AbortSignal.timeout(30000),
      dispatcher: proxy ? new ProxyAgent(proxy) : undefined
    }
    const result = await fetch('https://github.com/login/oauth/access_token', {
      ...options,
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        redirect_uri: base + '/auth/github/callback'
      })
    })
    const { access_token } = (await result.json()) as { access_token?: string }
    if (!access_token) throw Error()
    const res = await fetch('https://api.github.com/user', {
      ...options,
      headers: { Authorization: 'Bearer ' + access_token, 'User-Agent': 'new-gallery' }
    })
    const profile = (await res.json()) as Parameters<typeof githubUser>[0]
    if (!res.ok || !profile.id || !profile.login) throw Error()
    await session(await githubUser(profile), base)
  } catch {
    redirect('/?login=failed')
  }
  redirect(target)
}
