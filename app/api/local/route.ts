import { session, hash, origin, sameOrigin } from '@/lib/auth'
import { sql } from '@/lib/db'
import { readFile } from 'node:fs/promises'
import { timingSafeEqual } from 'node:crypto'
export async function POST(req: Request) {
  const base = origin(req)
  if (!base?.startsWith('http://')) return new Response(null, { status: 404 })
  if (!sameOrigin(req)) return new Response(null, { status: 403 })
  const code = await readFile(process.env.GALLERY_LOGIN_FILE || 'data/login-code', 'utf8').catch(() => '')
  const input = await req.text()
  if (!code.trim() || !timingSafeEqual(Buffer.from(hash(input.trim())), Buffer.from(hash(code.trim()))))
    return new Response(null, { status: 401 })
  const [row] = await sql`INSERT INTO users("githubId",login,name,"lastLoginAt","isCreator")
 VALUES('local-creator','local','本地创作者',now(),1) ON CONFLICT("githubId") DO UPDATE SET "lastLoginAt"=now() RETURNING id`
  await session(String(row!.id), base)
  return new Response(null, { status: 204 })
}
