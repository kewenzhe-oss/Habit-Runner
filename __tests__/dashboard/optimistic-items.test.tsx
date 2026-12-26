import type { TodayItemDTO } from "@/types"
import { act, renderHook } from "@testing-library/react"

import { DashboardMutationConflictError } from "@/lib/domain/dashboard"
import { useDashboardItems } from "@/hooks/use-dashboard-items"

const todo: TodayItemDTO = {
  id: "one",
  title: "Read",
  type: "TODO",
  layer: "LIFE",
  priority: "NORMAL",
  status: "ACTIVE",
  sortOrder: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-20T10:00:00.000Z",
  actionPresets: [],
  toolLinks: [],
  actionStreak: 0,
  rhythmStreak: 0,
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

it("updates immediately, locks the item during a slow write, and accepts the server result", async () => {
  const save = deferred<Partial<TodayItemDTO>>()
  const request = jest.fn(() => save.promise)
  const rows = [todo]
  const { result } = renderHook(() => useDashboardItems(rows))
  let mutation!: Promise<void>
  act(() => {
    mutation = result.current.mutateItem(todo, { status: "COMPLETED" }, request)
  })
  expect(result.current.items[0].status).toBe("COMPLETED")
  expect(result.current.pendingIds.has(todo.id)).toBe(true)
  let duplicate!: Promise<void>
  act(() => {
    duplicate = result.current.mutateItem(
      todo,
      { status: "COMPLETED" },
      request
    )
  })
  expect(duplicate).toBe(mutation)
  expect(request).toHaveBeenCalledTimes(1)
  await act(async () => {
    save.resolve({ status: "COMPLETED", updatedAt: "2026-10-20T11:00:00.000Z" })
    await Promise.all([mutation, duplicate])
  })
  expect(result.current.pendingIds.size).toBe(0)
  expect(result.current.items[0].updatedAt).toBe("2026-10-20T11:00:00.000Z")
})

it("rolls back only the failed item while another write succeeds", async () => {
  const second = { ...todo, id: "two" }
  const initial = [todo, second]
  const save = deferred<Partial<TodayItemDTO>>()
  const { result } = renderHook(() => useDashboardItems(initial))
  let mutation!: Promise<void>
  let failure!: Promise<void>
  act(() => {
    mutation = result.current.mutateItem(
      todo,
      { status: "COMPLETED" },
      () => save.promise
    )
    failure = mutation.catch(() => undefined)
  })
  await act(async () => {
    await result.current.mutateItem(
      second,
      { status: "COMPLETED" },
      async () => ({ status: "COMPLETED" })
    )
    save.reject(new Error("Offline"))
    await failure
  })
  expect(result.current.items.map((row) => row.status)).toEqual([
    "ACTIVE",
    "COMPLETED",
  ])
  expect(result.current.pendingIds.size).toBe(0)
})

it("rejects a different mutation instead of silently dropping it", async () => {
  const save = deferred<Partial<TodayItemDTO>>()
  const firstRequest = jest.fn(() => save.promise)
  const secondRequest = jest.fn(async () => ({ dueDate: "2026-10-23" }))
  const rows = [todo]
  const { result } = renderHook(() => useDashboardItems(rows))

  let mutation!: Promise<void>
  act(() => {
    mutation = result.current.mutateItem(
      todo,
      { dueDate: "2026-10-21" },
      firstRequest
    )
  })

  let conflictingMutation!: Promise<void>
  act(() => {
    conflictingMutation = result.current.mutateItem(
      todo,
      { dueDate: "2026-10-23" },
      secondRequest
    )
  })

  await expect(conflictingMutation).rejects.toBeInstanceOf(
    DashboardMutationConflictError
  )
  expect(secondRequest).not.toHaveBeenCalled()

  await act(async () => {
    save.resolve({ dueDate: "2026-10-21" })
    await mutation
  })
})

it("accepts a newly created item without losing pending changes or a newer saved check-in", async () => {
  const initial = [todo]
  const created = { ...todo, id: "new", title: "New item" }
  const save = deferred<Partial<TodayItemDTO>>()
  const { result, rerender } = renderHook(
    ({ rows }) => useDashboardItems(rows),
    { initialProps: { rows: initial } }
  )
  let mutation!: Promise<void>
  act(() => {
    mutation = result.current.mutateItem(
      todo,
      { todayCheckIn: { id: "pending", status: "COMPLETED" } },
      () => save.promise
    )
  })
  rerender({ rows: [todo, created] })
  expect(result.current.items[0].todayCheckIn?.id).toBe("pending")
  await act(async () => {
    save.resolve({
      todayCheckIn: {
        id: "saved",
        status: "COMPLETED",
        updatedAt: "2026-10-20T11:00:00.000Z",
      },
    })
    await mutation
  })
  rerender({ rows: [{ ...todo }, created] })
  expect(result.current.items[0].todayCheckIn?.id).toBe("saved")
  expect(result.current.items[1].title).toBe("New item")
})

it("uses the check-in version before timestamps when a stale refresh arrives", async () => {
  const sharedTimestamp = "2026-10-20T11:00:00.000Z"
  const initial: TodayItemDTO = {
    ...todo,
    todayCheckIn: {
      id: "before",
      version: 4,
      status: "COMPLETED",
      updatedAt: sharedTimestamp,
    },
  }
  const { result, rerender } = renderHook(
    ({ rows }) => useDashboardItems(rows),
    { initialProps: { rows: [initial] } }
  )

  let mutation!: Promise<void>
  act(() => {
    mutation = result.current.mutateItem(
      initial,
      {
        todayCheckIn: {
          id: "saved",
          version: 5,
          status: "COMPLETED",
          updatedAt: sharedTimestamp,
        },
      },
      async () => ({
        todayCheckIn: {
          id: "saved",
          version: 5,
          status: "COMPLETED",
          updatedAt: sharedTimestamp,
        },
      })
    )
  })
  await act(async () => {
    await mutation
  })

  rerender({
    rows: [
      {
        ...initial,
        todayCheckIn: {
          id: "stale",
          version: 4,
          status: "COMPLETED",
          updatedAt: sharedTimestamp,
        },
      },
    ],
  })

  expect(result.current.items[0].todayCheckIn?.id).toBe("saved")
  expect(result.current.items[0].todayCheckIn?.version).toBe(5)
})

it("accepts a newer deletion instead of restoring a locally saved check-in", async () => {
  const initial: TodayItemDTO = {
    ...todo,
    todayCheckIn: {
      id: "saved",
      version: 4,
      status: "COMPLETED",
      updatedAt: "2026-10-20T10:00:00.000Z",
    },
  }
  const { result, rerender } = renderHook(
    ({ rows }) => useDashboardItems(rows),
    { initialProps: { rows: [initial] } }
  )

  await act(async () => {
    await result.current.mutateItem(
      initial,
      { todayCheckIn: null },
      async () => ({
        todayCheckIn: null,
        updatedAt: "2026-10-20T11:00:00.000Z",
      })
    )
  })
  expect(result.current.items[0].todayCheckIn).toBeNull()

  rerender({
    rows: [
      {
        ...initial,
        todayCheckIn: null,
        updatedAt: "2026-10-20T11:00:00.000Z",
      },
    ],
  })
  expect(result.current.items[0].todayCheckIn).toBeNull()
})

it("does not carry yesterday's committed check-in state into a refreshed date", async () => {
  const yesterday: TodayItemDTO = {
    ...todo,
    todayCheckIn: {
      id: "yesterday",
      version: 5,
      status: "COMPLETED",
      updatedAt: "2026-10-20T10:00:00.000Z",
    },
  }
  const today: TodayItemDTO = {
    ...todo,
    todayCheckIn: {
      id: "today",
      version: 1,
      status: "COMPLETED",
      updatedAt: "2026-10-21T08:00:00.000Z",
    },
  }
  const { result, rerender } = renderHook(
    ({ rows, date }) => useDashboardItems(rows, date),
    {
      initialProps: {
        rows: [yesterday],
        date: "2026-10-20",
      },
    }
  )

  await act(async () => {
    await result.current.mutateItem(
      yesterday,
      {
        todayCheckIn: {
          ...yesterday.todayCheckIn!,
          version: 6,
        },
      },
      async () => ({
        todayCheckIn: {
          ...yesterday.todayCheckIn!,
          version: 6,
        },
      })
    )
  })

  rerender({ rows: [today], date: "2026-10-21" })

  expect(result.current.items[0].todayCheckIn?.id).toBe("today")
  expect(result.current.items[0].todayCheckIn?.version).toBe(1)
})
