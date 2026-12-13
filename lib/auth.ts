import 'server-only'
import { cookies } from 'next/headers'
import { createHash, randomBytes } from 'node:crypto'
import { sql } from './db'
import type { User } from './types'

export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const token = () => randomBytes(32).toString('base64url')
export function cookieFlags(base: string) {
  return { httpOnly: true, sameSite: 'lax', path: '/', secure: base.startsWith('https://') } as const
}
export async function viewer() {
  const key = (await cookies()).get('gallery_session')?.value
  if (!key) return null
  const [user] = await sql<
    User[]
  >`SELECT u.id,login,name,"avatarUrl","isCreator" FROM users u JOIN sessions s ON s."userId"=u.id WHERE "tokenHash"=${hash(key)} AND expires>now()`
  return user ? { ...user } : null
}
export async function session(id: string, base: string) {
  const value = token(),
    maxAge = 30 * 86400
  await sql`DELETE FROM sessions WHERE expires<=now()`
  await sql`INSERT INTO sessions VALUES (${hash(value)},${id},now()+interval '30 days')`
  ;(await cookies()).set('gallery_session', value, { ...cookieFlags(base), maxAge })
}
export async function githubUser(profile: {
  id: number
  login: string
  name: string | null
  avatar_url: string
}) {
  const [result] = await sql`INSERT INTO users("githubId",login,name,"avatarUrl","lastLoginAt")
    VALUES(${String(profile.id)},${profile.login},${profile.name},${profile.avatar_url},now())
    ON CONFLICT("githubId") DO UPDATE SET login=excluded.login,name=excluded.name,
    "avatarUrl"=excluded."avatarUrl","lastLoginAt"=excluded."lastLoginAt" RETURNING id`
  return String(result.id)
}
// Use only explicitly configured browser origins. Forwarded headers are not an allowlist.
export function origin(request: Request) {
  const host = request.headers.get('host')?.toLowerCase()
  if (!host) return null
  if (/^(127\.0\.0\.1|localhost):[0-9]{1,5}$/.test(host)) return 'http://' + host
  const expected = process.env.GALLERY_PUBLIC_ORIGIN
  return expected && expected === 'https://' + host ? expected : null
}
export function sameOrigin(request: Request) {
  const base = origin(request)
  return !!base && request.headers.get('origin') === base
}
