'use client'
import { useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Expand,
  Link2,
  Pencil,
  Sparkles,
  X,
  LockKeyhole,
  Globe,
  Blend
} from 'lucide-react'
import { mediaUrl, type Work } from '@/lib/types'
import { Avatar, useAccount } from './shell'
import { Save, CopyPrompt } from './actions'
export default function Detail({
  item,
  close,
  move,
  updated
}: {
  item: Work
  updated?: (item: Work) => void
  close?: () => void
  move?: (step: number) => void
}) {
  const [work, setWork] = useState(item),
    [image, setImage] = useState(item.media[0] || item.thumbnail)
  const [editing, setEditing] = useState(false),
    [title, setTitle] = useState(item.title || ''),
    [zoom, setZoom] = useState(false)
  const { notify } = useAccount()
  useEffect(() => {
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoom) setZoom(false)
        else if (editing) setEditing(false)
        else if (close) close()
        else location.assign('/')
      }
      if (editing || zoom) return
      if (e.key === 'ArrowLeft') move?.(-1)
      if (e.key === 'ArrowRight') move?.(1)
    }
    window.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = before
      window.removeEventListener('keydown', key)
    }
  }, [editing, zoom, close, move])
  async function update(changes: { title?: string; isPublic?: boolean }) {
    const res = await fetch('/api/articles/' + work.id, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(changes)
    })
    if (!res.ok) {
      notify('保存失败，请重新登录后重试')
      return
    }
    const value = await res.json()
    setWork(value)
    updated?.(value)
    setEditing(false)
    notify('已保存')
  }
  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label="作品详情"
      onClick={(e) => {
        if (e.currentTarget === e.target) close ? close() : location.assign('/')
      }}
    >
      <button
        className="icon close"
        autoFocus
        title="关闭详情"
        onClick={() => (close ? close() : location.assign('/'))}
      >
        <X />
      </button>
      {move && (
        <>
          <button className="icon prev" title="上一幅" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button className="icon next" title="下一幅" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </>
      )}
      <section className="detail">
        <div className="viewer">
          <button className="full-image" title="放大图片" onClick={() => setZoom(true)}>
            <img src={mediaUrl(image)} alt={work.label} />
          </button>
          <div className="view-actions">
            <button className="icon" onClick={() => setZoom(true)} title="查看大图">
              <Expand />
            </button>
            <a className="icon" title="下载图片" href={mediaUrl(image) + '?download'} download>
              <Download />
            </a>
          </div>
        </div>
        <aside>
          <div className="flex items-center gap-3">
            <Avatar user={work.author} />
            <div className="flex-1">
              <strong>{work.author.name || work.author.login}</strong>
              <p className="sub">
                @{work.author.login} ·{' '}
                {new Date(work.createdAt).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' })}
              </p>
            </div>
            <button
              className="icon"
              title="复制链接"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(location.origin + '/article?id=' + work.id)
                  notify('作品链接已复制')
                } catch {
                  notify('请复制浏览器地址')
                }
              }}
            >
              <Link2 />
            </button>
            <Save item={work} />
          </div>
          {editing ? (
            <form
              className="flex gap-2 mt-5"
              onSubmit={(e) => {
                e.preventDefault()
                update({ title })
              }}
            >
              <input
                autoFocus
                aria-label="作品标题"
                maxLength={255}
                className="field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <button className="btn">保存</button>
            </form>
          ) : (
            <h2 className="mt-6 text-2xl font-bold">
              {work.label}
              {work.viewerCanEdit && (
                <button className="ml-3" title="编辑标题" onClick={() => setEditing(true)}>
                  <Pencil size={16} />
                </button>
              )}
            </h2>
          )}
          <p className="sub mt-2">
            {image.width} × {image.height}　·　{work.category}
            {!work.isPublic ? '　·　仅自己可见' : ''}
          </p>
          <div className="block-title">
            <b>提示词</b>
            <CopyPrompt text={work.text} label />
          </div>
          <p className="prompt-text">{work.text}</p>
          {(work.sources.length > 0 || work.media.length > 1) && (
            <>
              <div className="block-title">
                <b>作品与参考图</b>
              </div>
              <div className="thumbs">
                {[...work.media, ...work.sources].map((file, index) => (
                  <button
                    key={index}
                    aria-pressed={file.id === image.id}
                    onClick={() => setImage(file)}
                    title={index < work.media.length ? '作品原图' : '参考图'}
                  >
                    <img src={mediaUrl(file)} alt={index < work.media.length ? '作品原图' : '参考图'} />
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-2 mt-6">
            <a className="btn primary" href={'/generate?articleId=' + work.id + '&mode=reuse'}>
              <Sparkles size={17} />
              做同款
            </a>
            <a className="btn" href={'/generate?articleId=' + work.id + '&mode=remix'}>
              <Blend size={17} />
              以图创作
            </a>
          </div>
          {work.viewerCanEdit && (
            <button className="btn mt-3 w-full" onClick={() => update({ isPublic: !work.isPublic })}>
              {work.isPublic ? (
                <>
                  <LockKeyhole size={16} />
                  设为私有
                </>
              ) : (
                <>
                  <Globe size={16} />
                  发布到画廊
                </>
              )}
            </button>
          )}
        </aside>
      </section>
      {zoom && (
        <button className="zoom" title="返回详情" onClick={() => setZoom(false)}>
          <img src={mediaUrl(image)} alt={work.label} />
          <X />
        </button>
      )}
    </div>
  )
}
