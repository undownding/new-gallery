import { viewer } from '@/lib/auth'
import { works } from '@/lib/db'
import Gallery from '@/components/gallery'
export default async function Page({ searchParams }: PageProps<'/'>) {
  const { view } = await searchParams
  const scope = view === 'mine' || view === 'saved' ? view : 'public'
  return <Gallery key={scope} items={await works(await viewer(), scope)} scope={scope} />
}
