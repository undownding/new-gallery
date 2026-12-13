import { fetch, ProxyAgent, FormData } from 'undici'
import { readImage } from './db'
import type { StoredAsset } from './db'

type Options = { model: string; prompt: string; quality: string; size: string }
export async function* render(options: Options, refs: StoredAsset[], signal: AbortSignal) {
  const proxy = process.env.OPENAI_PROXY || process.env.HTTPS_PROXY
  const apiKey = process.env.OPENAI_API_KEY
  if (!proxy || !apiKey) throw Error('configuration')
  const agent = new ProxyAgent({ uri: proxy, headersTimeout: 600000, bodyTimeout: 600000 })
  try {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + apiKey }
    const input = { ...options, output_format: 'png', stream: true, partial_images: 2 }
    let body: string | FormData
    if (refs.length) {
      body = new FormData()
      for (const [k, v] of Object.entries(input)) body.append(k, String(v))
      for (const ref of refs) {
        body.append(
          'image[]',
          new Blob([new Uint8Array(await readImage(ref))], { type: ref.mime }),
          ref.id + '.' + ref.mime.split('/')[1]
        )
      }
    } else {
      headers['Content-Type'] = 'application/json'
      body = JSON.stringify(input)
    }
    const result = await fetch(
      'https://api.openai.com/v1/images/' + (refs.length ? 'edits' : 'generations'),
      {
        method: 'POST',
        headers,
        body,
        dispatcher: agent,
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(600000)])
      }
    )
    if (!result.ok || !result.body) throw Error(String(result.status))
    if (result.headers.get('content-type')?.includes('application/json')) {
      const json = (await result.json()) as { data?: { b64_json: string }[] }
      if (json.data?.[0]?.b64_json) yield { done: true, data: json.data[0].b64_json }
      return
    }
    let buffer = ''
    const decoder = new TextDecoder()
    for await (const chunk of result.body) {
      buffer += decoder.decode(chunk, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        if (!line.startsWith('data:') || line.includes('[DONE]')) continue
        const evt = JSON.parse(line.slice(5))
        if (evt.error || evt.type === 'error') throw Error('generation')
        if (evt.b64_json) yield { done: evt.type?.endsWith('.completed'), data: evt.b64_json as string }
      }
    }
  } finally {
    await agent.close()
  }
}
