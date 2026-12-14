import { request } from 'node:http'
import { chromium } from 'playwright-core'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
const db = existsSync('data/gallery.db') ? new DatabaseSync('data/gallery.db', { readOnly: true }) : null
const base = 'http://127.0.0.1:3211'
const code = (await readFile('data/login-code', 'utf8')).trim()
const project = 'new-gallery-check-' + randomBytes(5).toString('hex')
function compose(...args) {
  execFileSync(
    'docker',
    ['compose', '-p', project, '-f', 'compose.yaml', '-f', 'compose.test.yaml', ...args],
    { stdio: 'inherit' }
  )
}
function viaHost(path, host, origin) {
  return new Promise((resolve, reject) => {
    const req = request(
      base + path,
      {
        method: origin ? 'POST' : 'GET',
        headers: { host, 'x-forwarded-host': 'untrusted.example', ...(origin ? { origin } : {}) }
      },
      (res) => {
        res.resume()
        resolve(res)
      }
    )
    req.on('error', reject)
    req.end()
  })
}
let browser
try {
  compose('up', '-d', '--no-build', '--wait', '--wait-timeout', '120')
  const host = 'pic.undownding.dev'
  const publicOrigin = 'https://' + host
  const auth = await viaHost('/api/auth', host)
  assert.equal(
    new URL(auth.headers.location).searchParams.get('redirect_uri'),
    publicOrigin + '/auth/github/callback'
  )
  assert.match(auth.headers['set-cookie'][0], /; Secure/i)
  assert.equal((await viaHost('/api/auth', 'untrusted.example')).statusCode, 400)
  assert.equal((await viaHost('/api/logout', host, publicOrigin)).statusCode, 204)
  assert.equal((await viaHost('/api/logout', host, 'https://untrusted.example')).statusCode, 403)
  assert.equal((await viaHost('/api/local', host, publicOrigin)).statusCode, 404)
  console.log('Public origin, cross-origin, local login isolation and secure OAuth cookie passed')
  const privateWork = db?.prepare('SELECT id,thumbnailId FROM article WHERE isPublic=0 LIMIT 1').get()
  const original = db
    ?.prepare('SELECT oldId,id FROM legacy JOIN article USING(id) WHERE isPublic=1 LIMIT 1')
    .get()
  if (original) {
    const response = await fetch(base + '/api/articles/' + original.oldId)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).id, original.id)
  }
  if (privateWork) {
    assert.equal((await fetch(base + '/api/articles/' + privateWork.id)).status, 404)
    assert.equal((await fetch(base + '/media/' + privateWork.thumbnailId)).status, 404)
  }
  assert.equal((await fetch(base + '/api/articles', { method: 'POST' })).status, 401)
  assert.equal((await fetch(base + '/api/generate', { method: 'POST' })).status, 403)
  console.log('Access checks passed', { legacy: !!original, private: !!privateWork })
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    headless: true
  })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' })
  page.setDefaultTimeout(7000)
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.warn(err.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log(msg.text().slice(0, 200))
  })
  await page.route('https://avatars.githubusercontent.com/**', (route) =>
    route.fulfill({ path: 'app/icon.svg', contentType: 'image/svg+xml' })
  )
  await page.goto(base, { waitUntil: 'networkidle' })
  if (!original) {
    await page.getByText('还没有作品', { exact: true }).waitFor()
    assert.deepEqual((await (await fetch(base + '/api/articles')).json()).data, [])
    console.log('Empty gallery passed')
  } else {
    await page.screenshot({ path: '/tmp/gallery-desktop.jpg', quality: 90 })
    assert.equal(
      await page
        .locator('.tile img')
        .first()
        .evaluate((i) => i.naturalWidth > 0),
      true
    )
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(450)
    await page.screenshot({ path: '/tmp/gallery-mobile.jpg', quality: 92 })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1440, height: 960 })
    await page.locator('.tile .save').first().click()
    await page.getByText('我的收藏', { exact: true }).click()
    await page.waitForURL('**/?view=saved')
    await page.waitForTimeout(400)
    assert.equal(await page.locator('.tile').count(), 1)
    await page.getByText('发现', { exact: true }).click()
    await page.waitForURL(base + '/')
    const label = await page.locator('.tile img').first().getAttribute('alt')
    assert.ok(label)
    await page.getByLabel('搜索作品').fill(label)
    await page.getByAltText(label, { exact: true }).first().click()
    await page.locator('.detail').waitFor()
    await page.waitForTimeout(350)
    await page.screenshot({ path: '/tmp/gallery-detail.jpg', quality: 89 })
    await page.keyboard.press('Escape')
    await page.locator('.detail').waitFor({ state: 'hidden' })
    await page.getByTitle('清空搜索').click()
    await page.getByText('最新发布', { exact: true }).click()
    await page.getByText('精选推荐', { exact: true }).click()
    assert.equal(await page.locator('.sort').textContent(), '精选推荐')
    await page.getByTitle('紧凑视图').click()
    await page.getByTitle('切换浅色模式').click()
    await page.getByText('奇幻', { exact: true }).click()
    await page.waitForTimeout(300)
    console.log('Responsive layout, collection, search, detail, sorting and theme passed')
  }
  await page.getByText('登录', { exact: true }).click()
  await page.getByText('本地登录码', { exact: true }).click()
  await page.locator('input[name=code]').fill(code)
  await page.locator('form button').click()
  await page.getByTitle('账户菜单').waitFor()
  await page.getByText('开始创作').click()
  await page.waitForURL('**/generate')
  await page.waitForTimeout(300)
  await page.screenshot({ path: '/tmp/gallery-studio.jpg', quality: 88 })
  await page.getByText('上传作品', { exact: true }).click()
  await page.getByLabel('上传作品').setInputFiles('public/horizon.webp')
  await page.locator('textarea').fill('自动验收，仅限测试副本')
  await page.getByText('保存作品', { exact: true }).click()
  await page.waitForURL('**/article?id=*')
  await page.locator('.toast.success').getByText('作品已保存', { exact: false }).waitFor()
  await page.getByTitle('编辑标题').click()
  await page.getByLabel('作品标题').fill('测试')
  await page.getByText('保存', { exact: true }).click()
  await page.locator('.detail h2').waitFor()
  const id = new URL(page.url()).searchParams.get('id')
  assert.match(id, /^[0-9a-f-]{14}7/)
  assert.equal((await fetch(base + '/api/articles/' + id)).status, 404)
  await page.getByText('发布到画廊').click()
  await page.getByText('设为私有').waitFor()
  const published = await (await fetch(base + '/api/articles/' + id)).json()
  assert.equal(published.title, '测试')
  assert.equal((await fetch(base + '/media/' + published.media[0].id)).status, 200)
  const guest = await browser.newPage()
  await guest.goto(base, { waitUntil: 'domcontentloaded' })
  assert.equal(await guest.locator('.sort').textContent(), '最新发布')
  assert.equal(await guest.locator('.tile a').first().getAttribute('href'), '/article?id=' + id)
  await page.getByText('设为私有').click()
  await page.getByText('发布到画廊').waitFor()
  await guest.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(await guest.locator(`.tile a[href="/article?id=${id}"]`).count(), 0)
  await guest.close()
  assert.equal((await fetch(base + '/media/' + published.media[0].id)).status, 404)
  await page.getByText('做同款').click()
  await page.waitForURL('**/generate?articleId=*')
  assert.equal(await page.locator('textarea').inputValue(), '自动验收，仅限测试副本')
  assert.deepEqual(errors, [])
  console.log(
    'Local login, upload, private draft, title, publish, unpublish, media privacy, prompt reuse passed'
  )

  await page.getByText('生成图片', { exact: true }).click()
  const link = page.getByText('查看或发布作品')
  await link.or(page.locator('.warn')).first().waitFor()
  assert.equal(
    await page
      .locator('.warn')
      .textContent({ timeout: 100 })
      .catch(() => null),
    null
  )
  await page.locator('.toast.success').getByText('图片已生成', { exact: false }).waitFor()
  await link.click()
  await page.getByText('以图创作').click()
  await page.waitForURL('**/generate?articleId=*&mode=remix')
  await page.waitForLoadState('networkidle')
  await page.locator('select').first().selectOption('gpt-image-2.6-sunburst')
  await page.locator('textarea').fill('Test mock editing endpoint')
  await page.getByText('生成图片', { exact: true }).click()
  await link.or(page.locator('.warn')).first().waitFor()
  assert.equal(
    await page
      .locator('.warn')
      .textContent({ timeout: 100 })
      .catch(() => null),
    null
  )
  assert.deepEqual(errors, [])
  console.log('Mock OpenAI generation and reference editing passed')
  await link.click()
  await page.getByText('做同款').click()
  await page.waitForURL('**/generate?articleId=*&mode=reuse')
  await page.waitForLoadState('networkidle')
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.locator('.thumbs img').count(), 1)
  const inline = page.locator('.studio-error')
  for (const [prompt, summary, detail] of [
    ['Mock policy rejection', '内容审核未通过', /safety system.*moderation_blocked/],
    ['Mock invalid quality', '拒绝了请求', /Unsupported image quality.*HTTP 400.*invalid_value.*quality/],
    ['Mock invalid credentials', '密钥无效', /HTTP 401.*invalid_api_key/]
  ]) {
    await page.locator('textarea').fill(prompt)
    await page.getByText('生成图片', { exact: true }).click()
    const toast = page.locator('.toast.error')
    await toast.waitFor()
    assert.ok((await toast.textContent()).includes(summary))
    const message = await inline.textContent()
    assert.match(message, detail)
    assert.match(message, /诊断号 [a-f0-9]{8}/)
    assert.doesNotMatch(message, /sk-fake|data:image|Mock policy rejection|test-sensitive-value/)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert(
      await toast.evaluate(
        (el) => el.getBoundingClientRect().left >= 0 && el.getBoundingClientRect().right <= innerWidth
      )
    )
    if (prompt === 'Mock policy rejection')
      await page.screenshot({ path: '/tmp/gallery-studio-feedback.png' })
    await toast.getByRole('button', { name: '关闭提示' }).click()
    await toast.waitFor({ state: 'hidden' })
    assert.equal(await inline.textContent(), message)
  }
  await page.locator('select').first().selectOption('gpt-image-2.6-sunburst')
  await page.locator('textarea').fill('Test successful retry')
  await page.getByText('生成图片', { exact: true }).click()
  await link.waitFor()
  assert.equal(await inline.count(), 0)
  assert(await page.locator('.toast.success').isVisible())
  assert.deepEqual(errors, [])
  console.log(
    'Reuse, stream rejection, HTTP errors, redaction, persistent inline details and success toast passed'
  )
} finally {
  await browser?.close()
  db?.close()
  compose('down', '--timeout', '3')
}
