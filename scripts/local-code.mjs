import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const dir = process.env.GALLERY_DATA || 'data'
mkdirSync(dir, { recursive: true, mode: 0o700 })
const file = join(dir, 'login-code')
writeFileSync(file, randomBytes(18).toString('base64url') + '\n', { mode: 0o600, flag: 'wx' })
console.log('本机登录码已保存至', file)
