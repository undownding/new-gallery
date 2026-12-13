import './globals.css'
import './gallery.css'
import { viewer } from '@/lib/auth'
import { Shell } from '@/components/shell'
export const metadata = {
  title: 'AI Gallery · 灵感画廊',
  description: '探索 AI 作品，收藏灵感，分享提示词。'
}
export default async function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: "try{document.documentElement.dataset.theme=localStorage.getItem('theme')||'dark'}catch{}"
          }}
        />
        <Shell user={await viewer()}>{children}</Shell>
      </body>
    </html>
  )
}
