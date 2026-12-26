import { NetworkRequestError } from "./fetch-error"

const DEFAULT_NETWORK_TIMEOUT_MS = 10_000
const DEFAULT_NETWORK_RETRY_DELAY_MS = 350

interface NetworkRetryOptions {
  timeoutMs?: number
  retryDelayMs?: number
  retryCount?: number
}

function createAbortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError")
}

function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", handleAbort)
      resolve()
    }, ms)
    const handleAbort = () => {
      clearTimeout(timer)
      reject(createAbortError())
    }
    signal?.addEventListener("abort", handleAbort, { once: true })
  })
}

async function fetchAttempt(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number
): Promise<Response> {
  const sourceSignal = init?.signal
  if (sourceSignal?.aborted) throw createAbortError()

  const controller = new AbortController()
  const handleAbort = () => controller.abort()
  sourceSignal?.addEventListener("abort", handleAbort, { once: true })

  let timeout: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort()
      reject(new NetworkRequestError("Network request timed out"))
    }, timeoutMs)
  })
  const rejectOnAbort = () => rejectAbort()
  let rejectAbort!: () => void
  const abortPromise = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(createAbortError())
    if (sourceSignal?.aborted) {
      rejectAbort()
      return
    }
    sourceSignal?.addEventListener("abort", rejectOnAbort, { once: true })
  })

  try {
    const response = await Promise.race([
      fetch(input, { ...init, signal: controller.signal }),
      timeoutPromise,
      abortPromise,
    ])

    // A fetch promise can resolve as soon as headers arrive. Drain a clone
    // while the same deadline is active so callers can never hang in json(),
    // text(), or blob() on a stalled response body.
    if (typeof response.clone === "function") {
      await Promise.race([
        response.clone().arrayBuffer(),
        timeoutPromise,
        abortPromise,
      ])
    }

    return response
  } finally {
    if (timeout !== undefined) clearTimeout(timeout)
    sourceSignal?.removeEventListener("abort", handleAbort)
    sourceSignal?.removeEventListener("abort", rejectOnAbort)
  }
}

/**
 * Bound each transport attempt and replay one failed request. Habit check-ins
 * are date-based upserts, so replaying the same request can recover the common
 * case where the server committed but the response was lost.
 */
export async function fetchWithNetworkRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  options: NetworkRetryOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_NETWORK_TIMEOUT_MS
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_NETWORK_RETRY_DELAY_MS
  const retryCount = Math.max(0, options.retryCount ?? 1)

  for (let attempt = 0; attempt <= retryCount; attempt += 1) {
    try {
      return await fetchAttempt(input, init, timeoutMs)
    } catch {
      if (init?.signal?.aborted) throw createAbortError()
      if (attempt < retryCount) {
        await wait(retryDelayMs, init?.signal)
      }
    }
  }

  throw new NetworkRequestError("Network request failed")
}
