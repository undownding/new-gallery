import { cookies } from 'next/headers'
import { sql } from '@/lib/db'
import { hash, sameOrigin } from '@/lib/auth'
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const jar = await cookies()
  await sql`DELETE FROM sessions WHERE "tokenHash"=${hash(jar.get('gallery_session')?.value || '')}`
  jar.delete('gallery_session')
  return new Response(null, { status: 204 })
}
