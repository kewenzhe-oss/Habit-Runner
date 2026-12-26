/** @jest-environment node */
import { getServerSession } from "next-auth/next"

import {
  deleteHabitCheckIn,
  recordHabitCheckIn,
  recordQuitStatus,
} from "@/lib/api/checkin"
import { CheckInMutationConflictError } from "@/lib/api/checkin-error"
import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import {
  DELETE as habitDelete,
  POST as habitPost,
} from "@/app/api/items/[itemId]/checkin/route"
import { POST as quitPost } from "@/app/api/items/[itemId]/quit-status/route"

jest.mock("next-auth/next", () => ({ getServerSession: jest.fn() }))
jest.mock("@/lib/auth", () => ({ authOptions: {} }))
jest.mock("@/lib/api/checkin", () => ({
  recordHabitCheckIn: jest.fn(),
  recordQuitStatus: jest.fn(),
  deleteHabitCheckIn: jest.fn(),
}))
jest.mock("@/lib/api/user-date", () => ({
  getUserTimeZone: jest.fn(),
  getUserToday: jest.fn(),
}))
const context = { params: Promise.resolve({ itemId: "item-1" }) }
describe.each([
  [
    "habit",
    habitPost,
    recordHabitCheckIn,
    { actualAmount: 1, date: "2026-10-21" },
  ],
  ["quit", quitPost, recordQuitStatus, { status: "KEPT", date: "2026-10-21" }],
] as const)("%s save timings", (_, post, save, body) => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(getUserTimeZone as jest.Mock).mockResolvedValue("Asia/Taipei")
    ;(getUserToday as jest.Mock).mockResolvedValue("2026-10-21")
  })
  it("reports timings and prevents caching private responses", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(save as jest.Mock).mockResolvedValue({ id: "record-1" })
    const response = await post(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      context
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("Server-Timing")).toMatch(
      /auth;dur=[\d.]+, user_timezone;dur=[\d.]+, user_date;dur=[\d.]+, save_and_streaks;dur=[\d.]+/
    )
    expect(response.headers.get("Server-Timing")).not.toContain("user-1")
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(await response.json()).toEqual({ id: "record-1" })
  })
  it("rejects unauthenticated writes before saving", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue(null)
    const response = await post(
      new Request("http://localhost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      context
    )
    expect(response.status).toBe(401)
    expect(save).not.toHaveBeenCalled()
  })

  it("returns 409 when an idempotency key was superseded", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(save as jest.Mock).mockRejectedValue(new CheckInMutationConflictError())
    const response = await post(
      new Request("http://localhost/api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "retry-habit-check-in-route-0001",
        },
        body: JSON.stringify(body),
      }),
      context
    )
    expect(response.status).toBe(409)
  })
})

describe("habit check-in DELETE undo", () => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(getUserTimeZone as jest.Mock).mockResolvedValue("Asia/Taipei")
    ;(getUserToday as jest.Mock).mockResolvedValue("2026-10-21")
  })

  it("deletes check-in with timing headers and private no-store cache", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(deleteHabitCheckIn as jest.Mock).mockResolvedValue({
      deleted: true,
      date: "2026-10-21",
      streaks: { actionStreak: 0, rhythmStreak: 0, maintainedDays: 0 },
    })

    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=2026-10-21", {
        method: "DELETE",
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("Server-Timing")).toMatch(
      /auth;dur=[\d.]+, user_timezone;dur=[\d.]+, user_date;dur=[\d.]+, save_and_streaks;dur=[\d.]+/
    )
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(deleteHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      { streakAsOfDate: "2026-10-21" }
    )
  })

  it("rejects unauthenticated DELETE requests", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue(null)
    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=2026-10-21", {
        method: "DELETE",
      }),
      context
    )
    expect(response.status).toBe(401)
    expect(deleteHabitCheckIn).not.toHaveBeenCalled()
  })

  it("returns 422 for malformed date query parameter", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=invalid", {
        method: "DELETE",
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(deleteHabitCheckIn).not.toHaveBeenCalled()
  })

  it("returns 422 for an impossible calendar date", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=2026-02-31", {
        method: "DELETE",
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(deleteHabitCheckIn).not.toHaveBeenCalled()
  })

  it("forwards an idempotency key so a retried DELETE can replay safely", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(deleteHabitCheckIn as jest.Mock).mockResolvedValue({
      deleted: true,
      date: "2026-10-21",
    })

    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=2026-10-21", {
        method: "DELETE",
        headers: {
          "Idempotency-Key": "retry-habit-delete-route-0001",
        },
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(deleteHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      {
        streakAsOfDate: "2026-10-21",
        mutationId: "retry-habit-delete-route-0001",
      }
    )
  })

  it("forwards the monotonic check-in version used by a guarded DELETE", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(deleteHabitCheckIn as jest.Mock).mockResolvedValue({
      deleted: true,
      date: "2026-10-21",
    })

    const response = await habitDelete(
      new Request(
        "http://localhost/api/items/item-1/checkin?expectedVersion=12",
        { method: "DELETE" }
      ),
      context
    )

    expect(response.status).toBe(200)
    expect(deleteHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      expect.objectContaining({ expectedVersion: 12 })
    )
  })

  it("forwards the check-in identity used by a guarded DELETE", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(deleteHabitCheckIn as jest.Mock).mockResolvedValue({
      deleted: true,
      date: "2026-10-21",
    })

    const response = await habitDelete(
      new Request(
        "http://localhost/api/items/item-1/checkin?date=2026-10-21&expectedCheckInId=check-in-1&expectedVersion=12",
        { method: "DELETE" }
      ),
      context
    )

    expect(response.status).toBe(200)
    expect(deleteHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      expect.objectContaining({
        expectedCheckInId: "check-in-1",
        expectedVersion: 12,
      })
    )
  })

  it("rejects malformed DELETE idempotency keys", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })

    const response = await habitDelete(
      new Request("http://localhost/api/items/item-1/checkin?date=2026-10-21", {
        method: "DELETE",
        headers: {
          "Idempotency-Key": "too short",
        },
      }),
      context
    )

    expect(response.status).toBe(422)
    expect(deleteHabitCheckIn).not.toHaveBeenCalled()
  })

  it("rejects a malformed DELETE check-in version", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })

    const response = await habitDelete(
      new Request(
        "http://localhost/api/items/item-1/checkin?expectedVersion=1.5",
        { method: "DELETE" }
      ),
      context
    )

    expect(response.status).toBe(422)
    expect(deleteHabitCheckIn).not.toHaveBeenCalled()
  })

  it("rejects future check-in writes", async () => {
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualAmount: 1,
          date: "2026-10-22",
        }),
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })
})

describe("check-in request validation", () => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(getUserTimeZone as jest.Mock).mockResolvedValue("Asia/Taipei")
    ;(getUserToday as jest.Mock).mockResolvedValue("2026-10-21")
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
  })

  it("requires a JSON content type", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        body: JSON.stringify({
          actualAmount: 1,
          expectedUpdatedAt: "2026-10-21T08:00:00.000Z",
        }),
      }),
      context
    )
    expect(response.status).toBe(415)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("rejects malformed JSON", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: '{"actualAmount":',
      }),
      context
    )
    expect(response.status).toBe(400)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("rejects malformed idempotency keys before saving", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "too short",
        },
        body: JSON.stringify({ actualAmount: 1 }),
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("rejects a malformed check-in version", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualAmount: 1,
          expectedVersion: 1.5,
        }),
      }),
      context
    )
    expect(response.status).toBe(422)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("forwards a valid idempotency key to the persistence layer", async () => {
    ;(recordHabitCheckIn as jest.Mock).mockResolvedValue({ id: "saved" })
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "retry-habit-check-in-route-0002",
        },
        body: JSON.stringify({
          actualAmount: 1,
          expectedCheckInId: "check-in-1",
          expectedVersion: 5,
          expectedUpdatedAt: "2026-10-21T08:00:00.000Z",
        }),
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(recordHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      expect.objectContaining({ actualAmount: 1 }),
      expect.objectContaining({
        mutationId: "retry-habit-check-in-route-0002",
        expectedCheckInId: "check-in-1",
        expectedVersion: 5,
        expectedUpdatedAt: "2026-10-21T08:00:00.000Z",
      })
    )
  })

  it("forwards a monotonic version for quit-habit updates", async () => {
    ;(recordQuitStatus as jest.Mock).mockResolvedValue({ id: "saved" })
    const response = await quitPost(
      new Request("http://localhost/api/items/item-1/quit-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "KEPT",
          expectedVersion: 12,
        }),
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(recordQuitStatus).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21",
      "KEPT",
      undefined,
      expect.objectContaining({ expectedVersion: 12 })
    )
  })

  it("rejects cross-site mutation attempts", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ actualAmount: 1 }),
      }),
      context
    )
    expect(response.status).toBe(403)
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("returns a structured conflict when the displayed date is no longer today", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualAmount: 1,
          date: "2026-10-20",
        }),
      }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "DATE_CHANGED" })
    expect(recordHabitCheckIn).not.toHaveBeenCalled()
  })

  it("returns a structured conflict for a quit update from the previous day", async () => {
    const response = await quitPost(
      new Request("http://localhost/api/items/item-1/quit-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "KEPT",
          date: "2026-10-20",
        }),
      }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "DATE_CHANGED" })
    expect(recordQuitStatus).not.toHaveBeenCalled()
  })
})
