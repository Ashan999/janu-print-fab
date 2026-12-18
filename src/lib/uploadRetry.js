function getErrorStatus(error) {
  const status = Number(error?.status || error?.statusCode)
  return Number.isFinite(status) && status > 0 ? status : null
}

export function isTransientUploadError(error) {
  const status = getErrorStatus(error)
  if (status !== null) return status === 408 || status === 429 || status >= 500
  if (error instanceof TypeError) return true

  return /network|fetch failed|failed to fetch|timed?\s*out|connection (?:reset|lost|closed)|temporarily unavailable/i
    .test(String(error?.message || ''))
}

export async function withTransientRetry(operation, {
  attempts = 3,
  baseDelayMs = 500,
  maxDelayMs = 4000,
} = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      if (attempt + 1 >= attempts || !isTransientUploadError(error)) throw error
      const delay = Math.min(baseDelayMs * (2 ** attempt), maxDelayMs)
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}
