import { cookies } from 'next/headers'
import { cookieFlags, origin, token } from '@/lib/auth'
import { redirect } from 'next/navigation'
export async function GET(request: Request) {
  const base = origin(request)
  if (!base) return new Response(null, { status: 400 })
  const client = process.env.GITHUB_CLIENT_ID
  if (!client || !process.env.GITHUB_CLIENT_SECRET) redirect('/?login=missing')
  const state = token(),
    jar = await cookies()
  const target = new URL(request.url).searchParams.get('to') || '/'
  jar.set('oauth_state', JSON.stringify({ state, target }), { ...cookieFlags(base), maxAge: 600 })
  const q = new URLSearchParams({
    client_id: client,
    redirect_uri: base + '/auth/github/callback',
    scope: 'read:user',
    state
  })
  redirect('https://github.com/login/oauth/authorize?' + q)
}
