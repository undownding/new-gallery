import { viewer, sameOrigin } from '@/lib/auth'
import { works, assetFor, createWork } from '@/lib/db'
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const limit = Math.max(1, Math.min(Math.floor(Number(params.get('limit'))) || 20, 100))
  const cursor = params.get('afterId') || ''
  const all = await works(await viewer(), 'public', cursor, limit + 1)
  const data = all.slice(0, limit),
    hasMore = all.length > limit
  return Response.json({ data, pageInfo: { hasMore, nextAfterId: hasMore ? data.at(-1)?.id : null } })
}
export async function POST(req: Request) {
  const user = await viewer()
  if (!user || !sameOrigin(req)) return new Response(null, { status: 401 })
  const body = await req.json().catch(() => null)
  if (
    typeof body?.text !== 'string' ||
    !body.text.trim() ||
    body.text.length > 32000 ||
    (body.title != null && (typeof body.title !== 'string' || body.title.length > 255))
  )
    return new Response(null, { status: 400 })
  const { mediaId, sourcesId = [] } = body
  if (
    !Array.isArray(mediaId) ||
    !mediaId.length ||
    !Array.isArray(sourcesId) ||
    [mediaId, sourcesId].some(
      (ids) => ids.length > 8 || ids.length !== new Set(ids).size || ids.some((id) => typeof id !== 'string')
    )
  )
    return new Response(null, { status: 400 })
  const media = await Promise.all(mediaId.map(async (id) => (await assetFor(id, user))!)),
    refs = await Promise.all(sourcesId.map(async (id) => (await assetFor(id, user))!))
  if (
    media.some((item) => item?.userId !== user.id) ||
    refs.some((item) => !item) ||
    [media, refs].some((files) => new Set(files.map((f) => f.id)).size !== files.length)
  )
    return new Response(null, { status: 403 })
  const id = await createWork(user, body.text.trim(), media, refs, body.title?.trim() || null)
  return Response.json((await works(user, 'detail', id))[0], { status: 201 })
}
