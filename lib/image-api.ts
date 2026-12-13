import { fetch, ProxyAgent, FormData } from 'undici'
import { readImage } from './db'
import type { StoredAsset } from './db'

type Options = { model: string; prompt: string; quality: string; size: string }
export type ImageTrace = {
  stage: 'proxy' | 'reference' | 'request' | 'response' | 'save'
  status?: number
  requestId?: string
  code?: string
  param?: string
}

// Only structured identifiers belong in logs. Keep upstream text out of the trace.
function identifier(value: unknown) {
  if (typeof value === 'string' && /^(?!sk-)[a-zA-Z0-9_.-]{1,80}$/i.test(value)) return value
}
export class ImageRejection extends Error {}

function rejected(trace: ImageTrace, payload: unknown, prompt: string): never {
  const event = payload as { error?: unknown } | null
  const error = (event?.error && typeof event.error === 'object' ? event.error : event) as {
    code?: unknown
    type?: unknown
    param?: unknown
    message?: unknown
  } | null
  trace.code = identifier(error?.code) || identifier(error?.type) || 'upstream_error'
  trace.param = identifier(error?.param)
  const raw = error?.message ?? event?.error
  const message = typeof raw === 'string' ? raw : ''
  if (trace.status === 401 || /api[_ -]?key|authorization|bearer\s/i.test(message)) throw new ImageRejection()
  const text = prompt.trim()
  const detail = (text.length >= 4 ? message.replaceAll(text, '[提示词]') : message)
    .replace(/sk-[\w*.-]+|(?:org|proj|user)[-_][\w-]+/gi, '[已隐藏]')
    .replace(/https?:\/\/\S+|data:image\/\S+|[a-z0-9+/=_-]{90,}/gi, '[已隐藏]')
    .replace(/\s+/g, ' ')
    .trim()
  throw new ImageRejection(detail.length > 600 ? detail.slice(0, 600) + '…' : detail)
}

export function imageFailure(trace: ImageTrace, error: unknown) {
  const err = error as { code?: unknown; cause?: { code?: unknown }; name?: unknown } | null
  const code = trace.code || identifier(err?.cause?.code) || identifier(err?.code) || identifier(err?.name)
  trace.code = code
  if (trace.stage === 'save') return '图片已生成，但保存失败。请先检查「我的作品」，避免重复计费。'
  if (trace.stage === 'reference') return '无法读取参考图，请检查原图或重新上传。'
  if (
    /moderation_blocked|content_policy_violation|safety_violation/.test(code || '') ||
    (error instanceof ImageRejection &&
      /safety system|content policy|moderation blocked/i.test(error.message))
  )
    return 'OpenAI 内容审核未通过，请检查提示词和参考图。'
  if (code === 'insufficient_quota' || code === 'billing_hard_limit_reached')
    return 'OpenAI 可用额度不足，请检查余额和项目预算。'
  if (code === 'model_not_found') return 'OpenAI 未找到模型或当前项目无权使用该模型。'
  if (trace.status === 401) return 'OpenAI 密钥无效。'
  if (trace.status === 403) return 'OpenAI 拒绝访问，请检查项目权限和代理出口。'
  if (trace.status === 429) return 'OpenAI 请求受限，请检查调用频率和额度。'
  if (trace.status && trace.status >= 500) return '上游服务暂时不可用。'
  if (trace.status && trace.status >= 400) return 'OpenAI 拒绝了请求，请检查生成参数和参考图。'
  if (code?.toUpperCase().includes('TIMEOUT') || code === 'ETIMEDOUT') return '连接 OpenAI 超时。'
  if (trace.stage === 'proxy' || trace.stage === 'request') return '无法连接 OpenAI，请检查代理。'
  if (code === 'incomplete_stream') return '响应已结束，但未收到完整图片。'
  return 'OpenAI 图片响应异常或连接中断。'
}

export async function* render(options: Options, refs: StoredAsset[], signal: AbortSignal, trace: ImageTrace) {
  const proxy = process.env.OPENAI_PROXY || process.env.HTTPS_PROXY
  const apiKey = process.env.OPENAI_API_KEY
  if (!proxy || !apiKey) throw Error('configuration')
  const agent = new ProxyAgent({ uri: proxy, headersTimeout: 600000, bodyTimeout: 600000 })
  try {
    const headers: Record<string, string> = { Authorization: 'Bearer ' + apiKey }
    const input = { ...options, output_format: 'png', stream: true, partial_images: 2 }
    let body: string | FormData
    if (refs.length) {
      trace.stage = 'reference'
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
    trace.stage = 'request'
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
    trace.stage = 'response'
    trace.status = result.status
    trace.requestId = identifier(result.headers.get('x-request-id'))
    if (!result.ok || !result.body) rejected(trace, await result.json().catch(() => null), options.prompt)
    if (result.headers.get('content-type')?.includes('application/json')) {
      const json = (await result.json()) as { error?: unknown; data?: { b64_json: string }[] }
      if (json.error) rejected(trace, json, options.prompt)
      if (json.data?.[0]?.b64_json) yield { done: true, data: json.data[0].b64_json }
      return
    }
    let buffer = ''
    const decoder = new TextDecoder()
    const reader = result.body.getReader()
    try {
      while (true) {
        const { value, done } = await reader.read()
        buffer += done ? decoder.decode() + '\n' : decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) {
          if (!line.startsWith('data:') || line.includes('[DONE]')) continue
          const evt = JSON.parse(line.slice(5))
          if (evt.error || evt.type === 'error' || evt.type?.endsWith('.failed'))
            rejected(trace, evt, options.prompt)
          if (evt.b64_json) yield { done: evt.type?.endsWith('.completed'), data: evt.b64_json as string }
        }
        if (done) break
      }
    } finally {
      await reader.cancel().catch(() => {})
    }
  } finally {
    await agent.close()
  }
}
