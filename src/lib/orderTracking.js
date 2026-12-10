const STATUS_TO_STAGE = {
  pending: 0,
  'pending verification': 0,
  'payment verified': 1,
  printing: 2,
  shipped: 3,
  completed: 4,
}

export function getOrderTrackingState(status) {
  const normalizedStatus = String(status || '').trim().toLowerCase()

  if (normalizedStatus === 'cancelled' || normalizedStatus === 'canceled') {
    return { type: 'cancelled' }
  }
  if (normalizedStatus === 'rejected') {
    return { type: 'rejected' }
  }

  const stageIndex = STATUS_TO_STAGE[normalizedStatus]
  return Number.isInteger(stageIndex)
    ? { type: 'active', stageIndex }
    : { type: 'unknown' }
}
