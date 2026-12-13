import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
const random = () => randomBytes(24).toString('hex')
writeFileSync(
  '.env',
  [
    'POSTGRES_PASSWORD=' + random(),
    'RUSTFS_ACCESS_KEY=' + random().slice(0, 20),
    'RUSTFS_SECRET_KEY=' + random(),
    'GALLERY_PORT=3210',
    'BUILD_PROXY=',
    ''
  ].join('\n'),
  { mode: 0o600, flag: 'wx' }
)
