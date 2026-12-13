'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  Bookmark,
  Check,
  ChevronDown,
  Grid2X2,
  Grid3X3,
  Images,
  LockKeyhole,
  Search,
  SearchX,
  X,
  ArrowUp
} from 'lucide-react'
import { categories, mediaUrl, type Work } from '@/lib/types'
import { useAccount } from './shell'
import Detail from './detail'
import { Save, CopyPrompt } from './actions'

const sorts = ['精选推荐', '最新发布', '最早发布']
function columnsFor(width: number, small: boolean) {
  return width < 680
    ? small
      ? 3
      : 2
    : width < 980
      ? small
        ? 4
        : 3
      : width < 1260
        ? small
          ? 5
          : 4
        : width < 1760
          ? small
            ? 6
            : 5
          : small
            ? 7
            : 6
}
function ratio(item: Work) {
  const { width, height } = item.thumbnail
  return Math.max(0.64, Math.min(1.62, height / width || 1))
}
export default function Gallery({ items, scope }: { items: Work[]; scope: 'public' | 'mine' | 'saved' }) {
  const { user, saved, login } = useAccount()
  const [edits, setEdits] = useState<Record<string, Work>>({})
  const [query, setQuery] = useState(''),
    [category, setCategory] = useState('全部'),
    [sort, setSort] = useState(scope === 'public' ? 0 : 1)
  const [small, setSmall] = useState(false),
    [width, setWidth] = useState(1440),
    [limit, setLimit] = useState(24)
  const [open, setOpen] = useState<Work | null>(null),
    [top, setTop] = useState(false)
  const [sortOpen, setSortOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null),
    sentinel = useRef<HTMLDivElement>(null)
  const count = columnsFor(width, small)
  const results = useMemo(() => {
    const search = query.trim().toLowerCase()
    const filtered = items
      .map((item) => edits[item.id] || item)
      .filter(
        (item) =>
          (scope !== 'public' || !!item.isPublic) &&
          (scope !== 'saved' || saved.includes(item.id)) &&
          (category === '全部' || item.category === category) &&
          (!search ||
            [item.label, item.text, item.author.login, item.author.name, item.category]
              .join(' ')
              .toLowerCase()
              .includes(search))
      )
    if (sort === 0) filtered.sort((a, b) => a.rank - b.rank)
    if (sort === 2) filtered.reverse()
    return filtered
  }, [items, scope, saved, category, sort, query, edits])
  const columns = useMemo(() => {
    const stacks = Array.from({ length: count }, () => [] as Work[])
    const heights = stacks.map(() => 0)
    for (const item of results.slice(0, limit)) {
      const index = heights.indexOf(Math.min(...heights))
      stacks[index].push(item)
      heights[index] += ratio(item) + 0.055
    }
    return stacks
  }, [results, count, limit])
  useEffect(() => {
    const resize = () => setWidth(window.innerWidth),
      scroll = () => setTop(window.scrollY > 700)
    const shortcuts = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !open &&
        !document.querySelector('dialog[open]') &&
        !['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName || '')
      ) {
        e.preventDefault()
        input.current?.focus()
      }
    }
    const back = () => {
      const i = new URL(location.href).searchParams.get('id')
      setOpen(items.find((x) => x.id === i) || null)
    }
    resize()
    scroll()
    setSmall(localStorage.getItem('compact') === '1')
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', scroll)
    window.addEventListener('keydown', shortcuts)
    window.addEventListener('popstate', back)
    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('keydown', shortcuts)
      window.removeEventListener('popstate', back)
    }
  }, [items, open])
  useEffect(() => {
    setLimit(24)
  }, [scope, category, query, sort])
  useEffect(() => {
    if (!sentinel.current || limit >= results.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((x) => x.isIntersecting)) setLimit((n) => n + 24)
      },
      { rootMargin: '600px' }
    )
    observer.observe(sentinel.current)
    return () => observer.disconnect()
  }, [limit, results])
  function show(item: Work, replace = false) {
    const url = '/article?id=' + item.id
    if (replace) history.replaceState(null, '', url)
    else history.pushState(null, '', url)
    setOpen(item)
  }
  const restricted = scope === 'mine' && !user
  return (
    <main className="wrap pb-12">
      <section className={'hero ' + (scope === 'public' ? '' : 'personal')}>
        <h1>
          {scope === 'public' ? '灵感画廊' : scope === 'mine' ? '我的作品' : '我的收藏'}
          <svg viewBox="0 0 43 39" aria-hidden="true">
            <path d="M16 3Q17 18 31 20Q17 22 16 37Q14 22 1 20Q14 18 16 3M34 0Q35 8 42 9Q35 10 34 18Q33 10 26 9Q33 8 34 0" />
          </svg>
        </h1>
        <div className="search">
          <Search size={21} />
          <input
            aria-label="搜索作品"
            ref={input}
            placeholder="搜索作品、提示词或创作者"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setQuery('')
                input.current?.blur()
              }
            }}
          />
          {query ? (
            <button
              title="清空搜索"
              onClick={() => {
                setQuery('')
                input.current?.focus()
              }}
            >
              <X size={19} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
      </section>
      <div className="filters flex items-center justify-between">
        <div className="chips">
          {categories.map((c) => (
            <button
              key={c}
              aria-pressed={category === c}
              onClick={(e) => {
                setCategory(c)
                e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              }}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="tools flex items-center">
          <div
            className="relative"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setSortOpen(false)
            }}
          >
            <button className="sort" aria-expanded={sortOpen} onClick={() => setSortOpen(!sortOpen)}>
              <ArrowDownWideNarrow size={18} />
              {sorts[sort]}
              <ChevronDown size={15} />
            </button>
            {sortOpen && (
              <div className="popover">
                {sorts.map((s, i) => (
                  <button
                    key={s}
                    onClick={() => {
                      setSort(i)
                      setSortOpen(false)
                    }}
                  >
                    {s}
                    {i === sort && <Check size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="density">
            {[Grid2X2, Grid3X3].map((Icon, i) => (
              <button
                key={i}
                title={i ? '紧凑视图' : '舒适视图'}
                aria-pressed={Number(small) === i}
                onClick={() => {
                  setSmall(!!i)
                  localStorage.setItem('compact', String(i))
                }}
              >
                <Icon size={18} />
              </button>
            ))}
          </div>
        </div>
      </div>
      {results.length > 0 ? (
        <div className={'wall ' + (small ? 'dense' : '')}>
          {columns.map((stack, i) => (
            <div className="stack" key={i}>
              {stack.map((item, j) => (
                <article key={item.id} className="tile" style={{ aspectRatio: String(1 / ratio(item)) }}>
                  <a
                    href={'/article?id=' + item.id}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey) {
                        e.preventDefault()
                        show(item)
                      }
                    }}
                  >
                    <img alt={item.label} loading={j < 2 ? 'eager' : 'lazy'} src={mediaUrl(item.thumbnail)} />
                    <div className="caption">
                      <span className="truncate">{item.label}</span>
                    </div>
                  </a>
                  <Save item={item} />
                  <CopyPrompt text={item.text} />
                  {!item.isPublic ? (
                    <span className="tag">
                      <LockKeyhole size={13} />
                      私有
                    </span>
                  ) : (
                    item.media.length > 1 && (
                      <span className="tag">
                        <Images size={13} />
                        {item.media.length}
                      </span>
                    )
                  )}
                </article>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">
          {restricted ? <LockKeyhole /> : scope === 'saved' && !saved.length ? <Bookmark /> : <SearchX />}
          <h2>
            {restricted
              ? '登录后查看自己的作品'
              : scope === 'saved' && !saved.length
                ? '还没有收藏作品'
                : !items.length
                  ? '还没有作品'
                  : '没有找到匹配的作品'}
          </h2>
          {restricted ? (
            <button className="btn primary" onClick={login}>
              登录
            </button>
          ) : query || category !== '全部' ? (
            <button
              className="btn"
              onClick={() => {
                setCategory('全部')
                setQuery('')
              }}
            >
              清除筛选
            </button>
          ) : (
            <a href={scope === 'mine' ? '/generate' : '/'} className="btn">
              {scope === 'mine' ? '开始创作' : '发现作品'}
            </a>
          )}
        </div>
      )}
      <div ref={sentinel} />
      {top && (
        <button
          className="icon totop"
          title="回到顶部"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp />
        </button>
      )}
      {open && (
        <Detail
          key={open.id}
          item={edits[open.id] || open}
          updated={(item) => setEdits((v) => ({ ...v, [item.id]: item }))}
          close={() => history.back()}
          move={
            results.length > 1
              ? (step) =>
                  show(
                    results[
                      (results.findIndex((i) => i.id === open.id) + step + results.length) % results.length
                    ],
                    true
                  )
              : undefined
          }
        />
      )}
    </main>
  )
}
