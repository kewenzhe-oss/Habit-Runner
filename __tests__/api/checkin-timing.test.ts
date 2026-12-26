/** @jest-environment node */
import { getServerSession } from "next-auth/next"

import {
  deleteHabitCheckIn,
  recordHabitCheckIn,
  recordQuitStatus,
} from "@/lib/api/checkin"
import { getUserToday } from "@/lib/api/user-date"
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
jest.mock("@/lib/api/user-date", () => ({ getUserToday: jest.fn() }))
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
      /auth;dur=[\d.]+, user_date;dur=[\d.]+, save_and_streaks;dur=[\d.]+/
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
})

describe("habit check-in DELETE undo", () => {
  beforeEach(() => {
    jest.resetAllMocks()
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
      /auth;dur=[\d.]+, user_date;dur=[\d.]+, save_and_streaks;dur=[\d.]+/
    )
    expect(response.headers.get("Cache-Control")).toBe("private, no-store")
    expect(deleteHabitCheckIn).toHaveBeenCalledWith(
      "user-1",
      "item-1",
      "2026-10-21"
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
    ;(getUserToday as jest.Mock).mockResolvedValue("2026-10-21")
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
  })

  it("requires a JSON content type", async () => {
    const response = await habitPost(
      new Request("http://localhost/api/items/item-1/checkin", {
        method: "POST",
        body: JSON.stringify({ actualAmount: 1 }),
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
})
