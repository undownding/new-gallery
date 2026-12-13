import { viewer } from '@/lib/auth'
import { works } from '@/lib/db'
import Detail from '@/components/detail'
import { notFound } from 'next/navigation'
export default async function Page({ searchParams }: PageProps<'/article'>) {
  const id = (await searchParams).id
  const item = typeof id === 'string' && (await works(await viewer(), 'detail', id))[0]
  if (!item) notFound()
  return <Detail item={item} />
}
