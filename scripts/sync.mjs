import { DatabaseSync } from 'node:sqlite'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, rename, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { createHash } from 'node:crypto'

process.umask(0o077)
const base = process.env.GALLERY_DATA || 'data'
const db = new DatabaseSync(join(base, 'gallery.db'))
const dir = join(base, 'media')
await mkdir(dir, { recursive: true })
const queue = db
  .prepare(
    `SELECT id,key,eTag,size FROM upload WHERE id IN (SELECT id FROM legacy WHERE kind='upload')
ORDER BY id IN (SELECT thumbnailId FROM article WHERE isPublic) ASC,id ASC`
  )
  .all()
const update = db.prepare('UPDATE upload SET width=?,height=?,mime=?,size=coalesce(size,?) WHERE id=?')
let completed = 0,
  errors = 0
async function worker() {
  while (queue.length) {
    const { id, key, eTag, size } = queue.pop()
    const file = join(dir, id),
      temp = file + '.part'
    try {
      const exists = await stat(file).catch(() => false)
      if (!exists) {
        const origin = process.env.GALLERY_MEDIA_ORIGIN
        if (!origin) throw Error('Set GALLERY_MEDIA_ORIGIN to the original media base URL')
        const url = origin.replace(/\/+$/, '') + '/' + key.split('/').map(encodeURIComponent).join('/')
        await promisify(execFile)('curl', [
          '-fsS',
          '--max-time',
          '75',
          '--retry',
          '2',
          '--max-filesize',
          '52428800',
          '-o',
          temp,
          url
        ])
      }
      const bytes = await readFile(exists ? file : temp)
      const { width, height, format } = await sharp(bytes).metadata()
      if (!width || !height || !['jpeg', 'png', 'webp', 'gif', 'avif'].includes(format))
        throw Error('unsupported file')
      if (size && size !== bytes.length) throw Error('size mismatch')
      const hash = eTag?.replaceAll('"', '')
      if (/^[0-9a-f]{32}$/.test(hash) && createHash('md5').update(bytes).digest('hex') !== hash)
        throw Error('etag mismatch')
      if (!exists) await rename(temp, file)
      update.run(width, height, 'image/' + format, bytes.length, id)
      if (++completed % 50 === 0) console.log('Synced', completed)
    } catch (error) {
      errors++
      console.warn(id, error.message.split('\n').at(-1) || error.message.split('\n')[1])
      await unlink(temp).catch(() => {})
    }
  }
}
await Promise.all(Array.from({ length: 8 }, worker))
console.log({ completed, errors })
if (errors) process.exitCode = 1
