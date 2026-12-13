import { healthy } from '@/lib/db'
export async function GET() {
  try {
    await healthy()
    return Response.json({ ok: true })
  } catch {
    return Response.json({ ok: false }, { status: 503 })
  }
}
