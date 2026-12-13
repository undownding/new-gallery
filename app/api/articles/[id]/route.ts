import { viewer, sameOrigin } from '@/lib/auth'
import { sql, works } from '@/lib/db'
type Context = RouteContext<'/api/articles/[id]'>
export async function GET(req: Request, ctx: Context) {
  const work = (await works(await viewer(), 'detail', (await ctx.params).id))[0]
  return work ? Response.json(work) : new Response(null, { status: 404 })
}
export async function PATCH(req: Request, ctx: Context) {
  const user = await viewer()
  if (!user || !sameOrigin(req)) return new Response(null, { status: 401 })
  const work = (await works(user, 'detail', (await ctx.params).id))[0]
  if (!work?.viewerCanEdit) return new Response(null, { status: 403 })
  const body = await req.json().catch(() => null)
  if (
    !body ||
    (body.title !== undefined &&
      body.title !== null &&
      (typeof body.title !== 'string' || body.title.length > 255)) ||
    (body.isPublic !== undefined && typeof body.isPublic !== 'boolean')
  )
    return new Response(null, { status: 400 })
  const title = body.title === undefined ? work.title : body.title?.trim() || null
  await sql`UPDATE article SET title=${title},"isPublic"=${Number(body.isPublic ?? work.isPublic)},"updatedAt"=now() WHERE id=${work.id} AND "authorId"=${user.id}`
  return Response.json((await works(user, 'detail', work.id))[0])
}
