import test from 'node:test'
import assert from 'node:assert/strict'
import { isTransientUploadError, withTransientRetry } from '../src/lib/uploadRetry.js'

test('only retries transient HTTP and network errors', () => {
  assert.equal(isTransientUploadError({ status: 503 }), true)
  assert.equal(isTransientUploadError({ statusCode: '429' }), true)
  assert.equal(isTransientUploadError({ status: 403, message: 'Not authorized' }), false)
  assert.equal(isTransientUploadError({ status: 400, message: 'Missing column' }), false)
  assert.equal(isTransientUploadError(new TypeError('Failed to fetch')), true)
})

test('retries transient failures but stops on permanent failures', async () => {
  let attempts = 0
  const result = await withTransientRetry(async () => {
    attempts += 1
    if (attempts < 3) throw { status: 503 }
    return 'saved'
  }, { baseDelayMs: 0 })

  assert.equal(result, 'saved')
  assert.equal(attempts, 3)

  attempts = 0
  await assert.rejects(withTransientRetry(async () => {
    attempts += 1
    throw { status: 403, message: 'Not authorized' }
  }, { baseDelayMs: 0 }))
  assert.equal(attempts, 1)
})
