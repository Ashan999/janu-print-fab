import assert from 'node:assert/strict'
import test from 'node:test'
import { getOrderTrackingState } from '../src/lib/orderTracking.js'

test('maps existing order status values to the five customer tracking stages', () => {
  const statuses = [
    ['Pending Verification', 0],
    ['Payment Verified', 1],
    ['Printing', 2],
    ['Shipped', 3],
    ['Completed', 4],
  ]

  for (const [status, stageIndex] of statuses) {
    assert.deepEqual(getOrderTrackingState(status), { type: 'active', stageIndex })
  }
})

test('handles cancelled, rejected, and unknown statuses outside the active timeline', () => {
  assert.deepEqual(getOrderTrackingState('Cancelled'), { type: 'cancelled' })
  assert.deepEqual(getOrderTrackingState('canceled'), { type: 'cancelled' })
  assert.deepEqual(getOrderTrackingState('Rejected'), { type: 'rejected' })
  assert.deepEqual(getOrderTrackingState('unexpected'), { type: 'unknown' })
})
