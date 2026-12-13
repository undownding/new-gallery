'use client'
import { useState } from 'react'
import { Bookmark, Copy, Check } from 'lucide-react'
import type { Work } from '@/lib/types'
import { useAccount } from './shell'
export function Save({ item }: { item: Work }) {
  const { toggle, saved } = useAccount()
  const added = saved.includes(item.id)
  return (
    <button
      title={added ? '取消收藏' : '收藏'}
      aria-pressed={added}
      className={'icon save ' + (added ? 'added' : '')}
      onClick={() => toggle(item.id)}
    >
      <Bookmark size={18} fill={added ? 'currentColor' : 'none'} />
    </button>
  )
}
export function CopyPrompt({ text, label = false }: { text: string; label?: boolean }) {
  const { notify } = useAccount()
  const [done, setDone] = useState(false)
  return (
    <button
      title="复制提示词"
      className={label ? 'copy-label' : 'icon copy'}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
          setTimeout(() => setDone(false), 1700)
          notify('提示词已复制')
        } catch {
          notify('复制失败，请在详情中选择提示词手动复制')
        }
      }}
    >
      {done ? <Check size={17} /> : <Copy size={17} />} {label && (done ? '已复制' : '复制')}
    </button>
  )
}
