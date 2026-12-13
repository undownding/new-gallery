import { viewer, sameOrigin } from '@/lib/auth'
import { assetFor, createWork, storeImage } from '@/lib/db'
import { render, imageFailure, ImageRejection, type ImageTrace } from '@/lib/image-api'
import { models, sizes, quality } from '@/lib/types'
export const maxDuration = 660
const running = new Set<string>()
export async function POST(req: Request) {
  const user = await viewer()
  if (!user?.isCreator || !sameOrigin(req)) return new Response(null, { status: 403 })
  if (!process.env.OPENAI_API_KEY || !(process.env.OPENAI_PROXY || process.env.HTTPS_PROXY))
    return new Response(null, { status: 503 })
  const body = await req.json().catch(() => null)
  if (
    !body ||
    !models.includes(body.model) ||
    !Object.values(sizes).includes(body.size) ||
    !Object.keys(quality).includes(body.quality) ||
    typeof body.prompt !== 'string' ||
    !body.prompt.trim() ||
    body.prompt.length > 32000 ||
    !Array.isArray(body.references) ||
    body.references.length > 8 ||
    body.references.some((id: unknown) => typeof id !== 'string')
  )
    return new Response(null, { status: 400 })
  const ids: string[] = body.references
  const refs = await Promise.all(ids.map(async (id) => (await assetFor(id, user))!))
  if (refs.some((ref) => !ref) || new Set(refs.map((r) => r.id)).size !== ids.length)
    return new Response(null, { status: 400 })
  if (running.has(user.id)) return new Response(null, { status: 409 })
  running.add(user.id)
  const { model, prompt, size } = body
  const started = Date.now()
  const trace: ImageTrace = { stage: 'proxy' }
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) =>
        controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(event) + '\n\n'))
      try {
        send({ status: 'started' })
        for await (const frame of render(
          { model, prompt, size, quality: body.quality },
          refs,
          req.signal,
          trace
        )) {
          if (!frame.done) {
            send({ preview: frame.data })
            continue
          }
          trace.stage = 'save'
          const asset = await storeImage(Buffer.from(frame.data, 'base64'), user.id)
          const id = await createWork(user, prompt, [asset], refs)
          send({ id })
          return
        }
        trace.code = 'incomplete_stream'
        throw Error('No final image')
      } catch (error) {
        if (req.signal.aborted) return
        const message = imageFailure(trace, error)
        const id = crypto.randomUUID().slice(0, 8)
        console.error(
          'image_generation_failed',
          JSON.stringify({
            id,
            ...trace,
            endpoint: refs.length ? 'edits' : 'generations',
            model,
            size,
            quality: body.quality,
            references: refs.length,
            elapsedMs: Date.now() - started
          })
        )
        const details = [
          trace.status && trace.status >= 400 ? 'HTTP ' + trace.status : null,
          trace.code,
          trace.param && '参数 ' + trace.param,
          '诊断号 ' + id
        ].filter(Boolean)
        send({
          error: message,
          detail: error instanceof ImageRejection ? error.message : undefined,
          diagnostics: details.join(' · ')
        })
      } finally {
        running.delete(user.id)
        controller.close()
      }
    }
  })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no'
    }
  })
}
