import { viewer } from '@/lib/auth'
import { works } from '@/lib/db'
import Studio from '@/components/studio'
export default async function Page({ searchParams }: PageProps<'/generate'>) {
  const { articleId, mode } = await searchParams
  const work =
    typeof articleId === 'string' ? (await works(await viewer(), 'detail', articleId))[0] : undefined
  const enabled = !!(process.env.OPENAI_API_KEY && (process.env.OPENAI_PROXY || process.env.HTTPS_PROXY))
  return <Studio enabled={enabled} original={work} remix={mode === 'remix'} />
}
