import { assetFor, readImage } from '@/lib/db'
import { viewer } from '@/lib/auth'
export async function GET(req: Request, ctx: RouteContext<'/media/[id]'>) {
  const asset = await assetFor((await ctx.params).id, await viewer())
  if (!asset) return new Response(null, { status: 404 })
  const file = await readImage(asset).catch(() => null)
  if (!file) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(file), {
    headers: {
      'Content-Type': asset.mime,
      'Cache-Control': 'private, no-cache',
      'X-Content-Type-Options': 'nosniff',
      ...(new URL(req.url).searchParams.has('download')
        ? {
            'Content-Disposition': 'attachment; filename="' + asset.id + '.' + asset.mime.split('/')[1] + '"'
          }
        : {})
    }
  })
}
