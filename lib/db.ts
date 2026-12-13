import 'server-only'
import postgres from 'postgres'
import { S3Client, GetObjectCommand, PutObjectCommand, HeadBucketCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import type { User, Asset, Work } from './types'
import { describe } from './labels'

export const sql = postgres({ max: 8, idle_timeout: 30, connect_timeout: 8 })
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID!,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY!
  }
})
const Bucket = process.env.S3_BUCKET!
export async function healthy() {
  await Promise.all([sql`SELECT 1 FROM article LIMIT 1`, s3.send(new HeadBucketCommand({ Bucket }))])
}
export async function currentId(kind: 'upload' | 'article', id: string) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return null
  const [row] = await sql`SELECT id FROM legacy WHERE kind=${kind} AND "oldId"=${id}`
  return String(row?.id || id)
}
type Details = Omit<Work, 'category' | 'rank' | 'label' | 'viewerCanEdit' | 'createdAt'> & {
  oldId: string | null
  createdAt: Date
}
export async function works(
  user: User | null,
  scope: 'public' | 'mine' | 'saved' | 'detail',
  id?: string,
  limit?: number
) {
  const uid = user?.id ?? null
  const filter =
    scope === 'mine'
      ? sql`a."authorId"=${uid}`
      : scope === 'detail'
        ? sql`a.id=${await currentId('article', id || '')} AND (a."isPublic"=1 OR a."authorId"=${uid})`
        : scope === 'saved'
          ? sql`(a."isPublic"=1 OR a."authorId"=${uid})`
          : sql`a."isPublic"=1 ${id ? sql`AND a.id<${await currentId('article', id)}` : sql``}`
  const assets = (
    table: string
  ) => sql`coalesce((SELECT json_agg(json_build_object('id',x.id,'width',x.width,'height',x.height,'mime',x.mime) ORDER BY j.position)
     FROM ${sql(table)} j JOIN upload x ON x.id=j."uploadId" WHERE j."articleId"=a.id),'[]')`
  const rows = await sql<Details[]>`SELECT a.id,a.title,a.text,a."isPublic",a."createdAt",l."oldId",
  json_build_object('id',u.id,'login',u.login,'name',u.name,'avatarUrl',u."avatarUrl",'isCreator',u."isCreator") AS author,
  json_build_object('id',t.id,'width',t.width,'height',t.height,'mime',t.mime) AS thumbnail,
  ${assets('article_media_assets')} AS media,${assets('article_source_assets')} AS sources
  FROM article a JOIN users u ON u.id=a."authorId" LEFT JOIN upload t ON t.id=a."thumbnailId"
  LEFT JOIN legacy l ON l.id=a.id WHERE ${filter} ORDER BY a.id DESC LIMIT ${limit ?? null}`
  return rows.map(({ oldId, createdAt, ...row }): Work => ({
    ...row,
    createdAt: createdAt.toISOString(),
    viewerCanEdit: row.author.id === uid,
    ...describe(oldId || '', row.title || '', row.text)
  }))
}
export type StoredAsset = Asset & { userId: string; key: string }
export async function assetFor(id: string, user: User | null) {
  const uid = user?.id ?? null
  const [file] = await sql<
    StoredAsset[]
  >`SELECT id,key,mime,width,height,"userId" FROM upload u WHERE id=${await currentId('upload', id)} AND (
   "userId"=${uid} OR EXISTS(SELECT 1 FROM article a WHERE (a."isPublic"=1 OR a."authorId"=${uid}) AND (
   a."thumbnailId"=u.id OR a.id IN (SELECT "articleId" FROM article_media_assets WHERE "uploadId"=u.id)
   OR a.id IN (SELECT "articleId" FROM article_source_assets WHERE "uploadId"=u.id))))`
  return file as StoredAsset | undefined
}
export async function readImage(asset: StoredAsset) {
  const result = await s3.send(new GetObjectCommand({ Bucket, Key: asset.key }))
  return Buffer.from(await result.Body!.transformToByteArray())
}
export async function storeImage(bytes: Buffer, owner: string, preview = false): Promise<StoredAsset> {
  const image = sharp(bytes, { limitInputPixels: 48_000_000 }).rotate()
  const { format } = await image.metadata()
  if (!format || !['png', 'jpeg', 'webp', 'avif', 'gif'].includes(format)) throw Error('Invalid image')
  if (preview) image.resize({ width: 720, height: 960, fit: 'inside', withoutEnlargement: true })
  const { data, info } = await image
    .webp({ quality: preview ? 84 : 94 })
    .toBuffer({ resolveWithObject: true })
  const [{ id }] = await sql<{ id: string }[]>`SELECT uuidv7() AS id`
  const key = 'local/' + id + '.webp'
  const { ETag } = await s3.send(
    new PutObjectCommand({ Bucket, Key: key, ContentType: 'image/webp', Body: data })
  )
  const [asset] = await sql<StoredAsset[]>`INSERT INTO upload(id,key,size,"eTag","userId",width,height,mime)
 VALUES (${id},${key},${data.length},${ETag || null},${owner},${info.width},${info.height},'image/webp')
 RETURNING id,key,"userId",width,height,mime`
  return asset
}
export async function createWork(
  owner: User,
  text: string,
  images: StoredAsset[],
  references: StoredAsset[],
  title: string | null = null
) {
  const preview = await storeImage(await readImage(images[0]), owner.id, true)
  return sql.begin(async (tx) => {
    const [{ id }] = await tx<
      { id: string }[]
    >`INSERT INTO article(title,text,"authorId","thumbnailId") VALUES(${title},${text},${owner.id},${preview.id}) RETURNING id`
    const rows = (files: Asset[]) =>
      files.map((file, position) => ({ articleId: id, uploadId: file.id, position }))
    await tx`INSERT INTO article_media_assets ${tx(rows(images))}`
    if (references.length) await tx`INSERT INTO article_source_assets ${tx(rows(references))}`
    return id
  })
}
