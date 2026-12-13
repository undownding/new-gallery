import { viewer, sameOrigin } from '@/lib/auth'
import { storeImage } from '@/lib/db'
export async function POST(req: Request) {
  const user = await viewer()
  if (!user || !sameOrigin(req)) return new Response(null, { status: 401 })
  const max = 10 * 1024 * 1024
  if (Number(req.headers.get('content-length')) > max + 65536) return new Response(null, { status: 413 })
  try {
    const file = (await req.formData()).get('file')
    if (!(file instanceof File) || !file.type.startsWith('image/') || file.size > max) throw Error()
    const { id, width, height, mime } = await storeImage(Buffer.from(await file.arrayBuffer()), user.id)
    return Response.json({ id, width, height, mime })
  } catch {
    return new Response(null, { status: 400 })
  }
}
