import { getOrCreateClientMutation } from "@/lib/api/client-mutation-id"
import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { NetworkRequestError } from "@/lib/api/fetch-error"

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

it("bounds stalled transport attempts and retries once", async () => {
  jest.useFakeTimers()
  global.fetch = jest.fn(() => new Promise<Response>(() => {})) as jest.Mock

  const request = fetchWithNetworkRetry(
    "/api/items/example/checkin",
    { method: "POST" },
    { timeoutMs: 10, retryDelayMs: 5, retryCount: 1 }
  )
  const failure = expect(request).rejects.toBeInstanceOf(NetworkRequestError)

  await jest.runAllTimersAsync()
  await failure

  expect(global.fetch).toHaveBeenCalledTimes(2)
})

it("supports one bounded attempt for non-idempotent requests", async () => {
  jest.useFakeTimers()
  global.fetch = jest.fn(() => new Promise<Response>(() => {})) as jest.Mock

  const request = fetchWithNetworkRetry(
    "/api/items",
    { method: "POST" },
    { timeoutMs: 10, retryCount: 0 }
  )
  const failure = expect(request).rejects.toBeInstanceOf(NetworkRequestError)

  await jest.runAllTimersAsync()
  await failure

  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it("keeps the timeout active while a response body is still arriving", async () => {
  jest.useFakeTimers()
  const stalledResponse = {
    ok: true,
    status: 200,
    clone: () => ({
      arrayBuffer: () => new Promise<ArrayBuffer>(() => {}),
    }),
  } as unknown as Response
  global.fetch = jest.fn().mockResolvedValue(stalledResponse) as jest.Mock

  const request = fetchWithNetworkRetry(
    "/api/items/example/checkin",
    { method: "POST" },
    { timeoutMs: 10, retryDelayMs: 5, retryCount: 1 }
  )
  const failure = expect(request).rejects.toBeInstanceOf(NetworkRequestError)

  await jest.runAllTimersAsync()
  await failure

  expect(global.fetch).toHaveBeenCalledTimes(2)
})

it("reuses an idempotency key for a manual retry of the same submission", () => {
  const first = getOrCreateClientMutation(null, '{"amount":5}')
  const retry = getOrCreateClientMutation(first, '{"amount":5}')
  const changed = getOrCreateClientMutation(retry, '{"amount":6}')

  expect(retry.id).toBe(first.id)
  expect(changed.id).not.toBe(first.id)
})
