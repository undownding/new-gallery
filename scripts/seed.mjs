import postgres from 'postgres'
import { DatabaseSync } from 'node:sqlite'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
  PutObjectCommand,
  GetObjectCommand
} from '@aws-sdk/client-s3'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const sql = postgres({ max: 1, onnotice: () => {} })
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY
  }
})
const Bucket = process.env.S3_BUCKET
const digest = (b) => createHash('sha256').update(b).digest('hex')
async function ensureBucket() {
  for (let n = 0; ; n++) {
    try {
      await s3.send(new HeadBucketCommand({ Bucket }))
      return
    } catch (err) {
      if (err.$metadata?.httpStatusCode === 404) {
        await s3.send(new CreateBucketCommand({ Bucket }))
        return
      }
      if (n === 20) throw err
      await sleep(1500)
    }
  }
}
async function seed() {
  await ensureBucket()
  await sql.file('scripts/postgres.sql')
  const [existing] = await sql`SELECT count(*)::int AS count FROM legacy`
  const verify = process.argv.includes('--verify')
  if (existing.count && !verify) {
    console.log('Existing migration detected, skipping import')
    return
  }
  const archive = '/import/gallery.db'
  if (!verify && !existsSync(archive)) {
    console.log('Schema and bucket ready. No legacy data to import.')
    return
  }
  const source = new DatabaseSync(archive, { readOnly: true })
  const tables = ['users', 'upload', 'article', 'article_media_assets', 'article_source_assets', 'legacy']
  const records = {}
  for (const t of tables) {
    records[t] = source
      .prepare('SELECT * FROM ' + t + ' ORDER BY rowid')
      .all()
      .map((row, idx) => (t.endsWith('assets') ? { ...row, position: idx } : { ...row }))
  }
  if (existing.count) assert.equal(existing.count, records.legacy.length)
  const queue = records.upload.slice()
  let bytes = 0
  async function worker() {
    while (queue.length) {
      const upload = queue.pop()
      const data = await readFile('/import/media/' + upload.id)
      assert.equal(data.length, upload.size)
      const key = { Bucket, Key: upload.key }
      if (!existing.count)
        await s3.send(new PutObjectCommand({ ...key, ContentType: upload.mime, Body: data }))
      const result = await s3.send(new GetObjectCommand(key))
      assert.equal(digest(await result.Body.transformToByteArray()), digest(data))
      bytes += data.length
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  console.log('Verified RustFS objects (SHA-256)', records.upload.length, bytes, 'bytes')
  await sql.begin(async (tx) => {
    for (const table of tables) {
      const rows = records[table]
      if (!existing.count && rows.length) await tx`INSERT INTO ${tx(table)} ${tx(rows)}`
      const all = await tx`SELECT * FROM ${tx(table)}`
      const key = (r) => r.id ?? r.articleId + '/' + r.uploadId
      const index = new Map(all.map((r) => [key(r), r]))
      for (const row of rows) {
        const actual = index.get(key(row))
        assert.ok(actual)
        for (const [k, value] of Object.entries(row)) {
          const same =
            actual[k] instanceof Date
              ? new Date(value).getTime() === actual[k].getTime()
              : actual[k] === value
          assert.ok(same, 'Mismatch in ' + table + '.' + k)
        }
      }
      console.log('Verified', table, rows.length)
    }
    const [check] = await tx`WITH entities AS (
    SELECT id,"createdAt" AS created FROM users UNION ALL SELECT id,"createdAt" FROM article UNION ALL SELECT id,"createdAt" FROM upload
   ), ordered AS (SELECT e.id,created,lag(e.id) over(order by created,l."oldId") AS prev FROM entities e JOIN legacy l USING(id))
   SELECT count(*)::int AS errors FROM ordered WHERE uuid_extract_version(id)<>7 OR id<=prev OR uuid_extract_timestamp(id)<>date_trunc('milliseconds',created)`
    assert.equal(check.errors, 0)
    console.log('Verified UUIDv7 timestamps, version and order')
  })
  source.close()
}
try {
  await seed()
} finally {
  s3.destroy()
  await sql.end()
}
