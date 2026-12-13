'use client'
import { useEffect, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ImagePlus,
  X,
  Sparkles,
  LoaderCircle,
  Image as ImageIcon,
  Upload,
  ArrowUpRight,
  Square
} from 'lucide-react'
import { mediaUrl, models, sizes, quality, type Work, type Asset } from '@/lib/types'
import { useAccount } from './shell'
type StudioError = { error: string; detail?: string; diagnostics?: string }
export default function Studio({
  original,
  enabled,
  remix
}: {
  original?: Work
  enabled: boolean
  remix: boolean
}) {
  const { user, login, notify } = useAccount()
  const router = useRouter()
  const [prompt, setPrompt] = useState(remix ? '' : original?.text || ''),
    [refs, setRefs] = useState<Asset[]>((remix ? original?.media : original?.sources)?.slice(0, 8) || [])
  const [model, setModel] = useState<string>(models[0]),
    [size, setSize] = useState('auto'),
    [level, setLevel] = useState('auto')
  const [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState<StudioError | null>(null)
  const [draft, setDraft] = useState(false),
    [files, setFiles] = useState<Asset[]>([]),
    [preview, setPreview] = useState(''),
    [result, setResult] = useState<Work | null>(null)
  const abort = useRef<AbortController | null>(null)
  const errorPanel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (error && errorPanel.current && errorPanel.current.getBoundingClientRect().bottom > innerHeight) {
      errorPanel.current.scrollIntoView({ block: 'center' })
    }
  }, [error])
  const bucket = 'studio:' + locationKey(original, remix)
  useEffect(() => {
    const cached = sessionStorage.getItem(bucket)
    if (cached) setPrompt(cached)
  }, [bucket])
  function fail(problem: StudioError) {
    setError(problem)
    notify(problem.error, 'error')
  }
  async function upload(images: FileList | null, main: boolean) {
    if (!images?.length) return
    if (!user) {
      login()
      return
    }
    const length = main ? files.length : refs.length
    if (images.length + length > 8) {
      fail({ error: '最多上传 8 张图片' })
      return
    }
    setUploading(true)
    setError(null)
    try {
      for (const file of images) {
        if (file.size > 10 * 1024 * 1024) throw Error('单张图片不能超过 10 MB')
        const data = new FormData()
        data.append('file', file)
        const res = await fetch('/api/upload', { method: 'POST', body: data })
        if (!res.ok) throw Error('上传失败，请检查登录状态和图片格式（HTTP ' + res.status + '）')
        const asset = await res.json()
        ;(main ? setFiles : setRefs)((v) => [...v, asset])
      }
    } catch (e) {
      fail({ error: e instanceof Error ? e.message : '上传失败' })
    } finally {
      setUploading(false)
    }
  }
  function picker(main: boolean) {
    const list = main ? files : refs
    return (
      <div className="mb-5">
        <div className="block-title">
          <b>{main ? '作品图片' : '参考图'}</b>
          <small>{list.length} / 8</small>
        </div>
        <div className="thumbs">
          {list.map((ref) => (
            <button
              key={ref.id}
              disabled={busy || uploading}
              title="移除图片"
              onClick={() => (main ? setFiles : setRefs)((v) => v.filter((i) => i.id !== ref.id))}
            >
              <img alt="已选图片" src={mediaUrl(ref)} />
              <X size={16} />
            </button>
          ))}
          {list.length < 8 && (
            <label className="add" title="上传图片">
              <ImagePlus size={21} />
              <input
                disabled={busy || uploading}
                className="sr-only"
                aria-label={main ? '上传作品' : '上传参考图'}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const input = e.currentTarget
                  await upload(input.files, main)
                  input.value = ''
                }}
              />
            </label>
          )}
        </div>
      </div>
    )
  }
  async function submit() {
    if (!user) {
      login()
      return
    }
    setError(null)
    notify('')
    setBusy(true)
    setPreview('')
    setResult(null)
    const controller = new AbortController()
    abort.current = controller
    const sourcesId = refs.map((r) => r.id)
    try {
      const response = await fetch(draft ? '/api/articles' : '/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          draft
            ? { text: prompt, mediaId: files.map((f) => f.id), sourcesId }
            : { prompt, quality: level, model, size, references: sourcesId }
        ),
        signal: controller.signal
      })
      if (!response.ok) {
        const reasons: Record<number, string> = {
          400: '请检查提示词、图片和生成参数',
          401: '登录已失效，请重新登录',
          403: '请求被拒绝，请检查账号权限和访问域名',
          409: '已有任务生成中',
          413: '提交内容过大，请减少图片或缩短提示词',
          503: '服务器尚未配置 OpenAI 密钥和代理'
        }
        return fail({
          error: reasons[response.status] || (draft ? '作品保存失败' : '图片生成请求失败'),
          diagnostics: 'HTTP ' + response.status
        })
      }
      if (draft) {
        const item = await response.json()
        sessionStorage.removeItem(bucket)
        notify('作品已保存，仅自己可见', 'success')
        router.push('/article?id=' + item.id)
        return
      }
      const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += value
        const messages = buffer.split('\n\n')
        buffer = messages.pop()!
        for (const message of messages) {
          const evt = JSON.parse(message.slice(6))
          if (evt.error) return fail(evt)
          if (evt.preview) setPreview('data:image/png;base64,' + evt.preview)
          if (evt.id) {
            const res = await fetch('/api/articles/' + evt.id)
            if (!res.ok) throw Error('作品已保存，请在我的作品中查看')
            setResult(await res.json())
            notify('图片已生成并保存到「我的作品」', 'success')
            sessionStorage.removeItem(bucket)
            return
          }
        }
      }
      throw Error('连接中断，请到我的作品查看结果')
    } catch (e) {
      if (!controller.signal.aborted) fail({ error: e instanceof Error ? e.message : '网络错误' })
    } finally {
      setBusy(false)
      setPreview('')
    }
  }
  const disabled =
    busy || uploading || !prompt.trim() || (draft ? !files.length : !enabled || !user?.isCreator)
  const image = draft ? files[0] && mediaUrl(files[0]) : result ? mediaUrl(result.media[0]) : preview
  return (
    <main className="wrap studio">
      <div className="flex items-center gap-4 mb-6">
        <a href="/" className="icon" title="返回画廊">
          <ArrowLeft />
        </a>
        <h1 className="text-2xl font-bold">创作工作台</h1>
      </div>
      <div className="studio-grid">
        <section className="panel">
          <div className="modes">
            {['AI 生成', '上传作品'].map((text, i) => (
              <button
                key={text}
                disabled={busy || uploading}
                aria-pressed={draft === !!i}
                onClick={() => {
                  setDraft(!!i)
                  setError(null)
                  notify('')
                }}
              >
                {text}
              </button>
            ))}
          </div>
          {draft ? (
            picker(true)
          ) : (
            <label>
              生成模型
              <select
                className="field"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                disabled={busy}
              >
                {models.map((m, i) => (
                  <option value={m} key={m}>
                    GPT Image 2.6 {i ? 'Sunburst · 精细' : 'Flare · 快速'}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            提示词
            <textarea
              disabled={busy}
              className="field"
              placeholder={remix ? '描述希望对原作进行的修改…' : '描述画面的主体、环境、光线和风格…'}
              maxLength={32000}
              value={prompt}
              onChange={(e) => {
                setPrompt(e.target.value)
                sessionStorage.setItem(bucket, e.target.value)
              }}
            />
          </label>
          {picker(false)}
          {!draft && (
            <div className="grid grid-cols-2 gap-4">
              <label>
                画面比例与尺寸
                <select
                  className="field"
                  value={size}
                  onChange={(e) => setSize(e.target.value)}
                  disabled={busy}
                >
                  {Object.entries(sizes).map(([k, v]) => (
                    <option key={v} value={v}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                画质
                <select
                  className="field"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  disabled={busy}
                >
                  {Object.entries(quality).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {error && (
            <div className="warn studio-error" ref={errorPanel}>
              <strong>{error.error}</strong>
              {error.detail && <p>{error.detail}</p>}
              {error.diagnostics && <small>{error.diagnostics}</small>}
            </div>
          )}
          {!enabled && !draft ? (
            <p className="sub mb-4">尚未配置 OpenAI 密钥，可先上传已有作品。</p>
          ) : !draft && user && !user.isCreator ? (
            <p className="sub mb-4">当前账户没有生成权限。</p>
          ) : (
            <p className="sub mb-4">作品默认仅自己可见，可在详情页发布。</p>
          )}
          {busy ? (
            <button className="btn w-full" onClick={() => abort.current?.abort()}>
              <Square size={16} />
              停止
            </button>
          ) : (
            <button className="btn primary w-full" disabled={!!user && disabled} onClick={submit}>
              {draft ? <Upload size={17} /> : <Sparkles size={17} />}
              {!user ? '登录后创作' : uploading ? '上传中…' : draft ? '保存作品' : '生成图片'}
            </button>
          )}
        </section>
        <section className="canvas">
          {image ? (
            <img className="result" alt="创作预览" src={image} />
          ) : (
            <div className="empty">
              {busy ? <LoaderCircle className="animate-spin" /> : <ImageIcon />}
              <h2>{busy ? '正在生成图片…' : '作品预览'}</h2>
            </div>
          )}
          {result && !draft && (
            <a className="btn primary" href={'/article?id=' + result.id}>
              查看或发布作品
              <ArrowUpRight size={17} />
            </a>
          )}
        </section>
      </div>
    </main>
  )
}
function locationKey(work: Work | undefined, remix: boolean) {
  return (work?.id || 'new') + (remix ? '-remix' : '')
}
