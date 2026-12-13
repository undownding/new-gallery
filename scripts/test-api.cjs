// Loaded exclusively by compose.test.yaml. Return the existing banner as a fixture.
const undici = require('undici')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const request = undici.fetch
undici.fetch = async (url, init) => {
  if (!String(url).startsWith('https://api.openai.com/')) return request(url, init)
  assert.equal(init.headers.Authorization, 'Bearer local-test-placeholder')
  assert.ok(init.dispatcher instanceof undici.ProxyAgent)
  const edit = init.body instanceof undici.FormData
  const event = edit ? 'image_edit' : 'image_generation'
  assert.equal(String(url), 'https://api.openai.com/v1/images/' + (edit ? 'edits' : 'generations'))
  if (edit) {
    assert.ok(init.body.get('image[]').size)
    const prompt = init.body.get('prompt')
    if (prompt === 'Mock policy rejection') {
      assert.equal(init.body.get('model'), 'gpt-image-2.6-flare')
      assert.equal(init.body.get('size'), 'auto')
      assert.equal(init.body.get('quality'), 'auto')
      const error = {
        code: 'moderation_blocked',
        message:
          'Your request was rejected by our safety system. ' +
          prompt +
          ' sk-fake-key data:image/png;base64,ABCD'
      }
      return new undici.Response('event: error\ndata: ' + JSON.stringify({ type: 'error', error }), {
        headers: { 'content-type': 'text/event-stream', 'x-request-id': 'req_mock_policy' }
      })
    }
    if (prompt === 'Mock invalid quality')
      return undici.Response.json(
        { error: { code: 'invalid_value', param: 'quality', message: 'Unsupported image quality.' } },
        { status: 400 }
      )
    if (prompt === 'Mock invalid credentials')
      return undici.Response.json(
        { error: { code: 'invalid_api_key', message: 'Incorrect API key provided: test-sensitive-value' } },
        { status: 401 }
      )
    assert.equal(init.body.get('model'), 'gpt-image-2.6-sunburst')
  } else {
    assert.equal(JSON.parse(init.body).model, 'gpt-image-2.6-flare')
  }
  const b64_json = fs.readFileSync('public/horizon.webp').toString('base64')
  return new undici.Response(
    ['partial_image', 'completed']
      .map((type) => 'data: ' + JSON.stringify({ type: event + '.' + type, b64_json }) + '\n\n')
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } }
  )
}
