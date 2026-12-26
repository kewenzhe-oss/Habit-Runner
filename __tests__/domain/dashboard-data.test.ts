/** @jest-environment node */

import {
  deleteHabitCheckIn,
  getTodayDashboardData,
  recordHabitCheckIn,
} from "@/lib/api/checkin"
import { getUserItems } from "@/lib/api/items"
import { authOptions } from "@/lib/auth"
import { db } from "@/lib/db"

jest.mock("@/env.mjs", () => ({ env: { ENABLE_DEMO_LOGIN: "false" } }))

jest.mock("@/lib/db", () => {
  const mockDb: any = {
    dailyEnergyState: { findUnique: jest.fn() },
    checkIn: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    checkInMutation: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    item: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    user: { findUnique: jest.fn() },
  }
  mockDb.$transaction = jest.fn((ops: any) =>
    Array.isArray(ops) ? Promise.all(ops) : ops(mockDb)
  )
  return { db: mockDb }
})
jest.mock("@/lib/api/items", () => ({ getUserItems: jest.fn() }))

const item = {
  id: "habit",
  userId: "user",
  title: "Read",
  type: "HABIT",
  status: "ACTIVE",
  priority: "NORMAL",
  sortOrder: 0,
  layer: "LIFE",
  frequencyDays: null,
  createdAt: new Date("2026-10-01T00:00:00Z"),
  updatedAt: new Date("2026-10-01T00:00:00Z"),
  unitType: "COUNT",
  targetAmount: 10,
  unitLabel: "pages",
  actionPresets: [],
  toolLinks: [],
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue(undefined)
})

it("starts independent dashboard reads together and maps the week and yesterday correctly", async () => {
  let resolveEnergy!: (data: null) => void
  ;(db.dailyEnergyState.findUnique as jest.Mock).mockReturnValue(
    new Promise((yes) => {
      resolveEnergy = yes
    })
  )
  ;(getUserItems as jest.Mock).mockResolvedValue([item])
  ;(db.checkIn.findMany as jest.Mock)
    .mockResolvedValueOnce([
      {
        id: "today",
        itemId: "habit",
        date: "2026-10-20",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        updatedAt: new Date("2026-10-20T12:00:00Z"),
      },
      {
        id: "yesterday",
        itemId: "habit",
        date: "2026-10-19",
        status: "COMPLETED",
        nextIntent: "Read chapter 2",
      },
    ])
    .mockResolvedValueOnce([])
  const result = getTodayDashboardData("user", "2026-10-20")
  expect(getUserItems).toHaveBeenCalledWith(
    "user",
    expect.objectContaining({
      includeCheckInCount: false,
      completedTodoRange: {
        from: "2026-10-19",
        to: "2026-10-25",
      },
    })
  )
  expect(db.checkIn.findMany).toHaveBeenCalledTimes(2)
  resolveEnergy(null)
  const dashboard = await result
  expect(dashboard.items[0].tomorrowHint).toBe("Read chapter 2")
  expect(dashboard.items[0].todayCheckIn?.id).toBe("today")
  expect(dashboard.items[0].recent7Days?.[1]).toMatchObject({
    date: "2026-10-20",
    isToday: true,
    status: "COMPLETED",
  })
})

it("verifies habit ownership once and returns persisted check-in metrics", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.create as jest.Mock).mockResolvedValue({
    id: "saved",
    version: 1,
    status: "COMPLETED",
    actualEnergy: "LOW",
  })
  ;(db.checkIn.findUnique as jest.Mock)
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ version: 1 })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])
  const result = await recordHabitCheckIn("user", "habit", "2026-10-20", {
    actualAmount: 5,
  })
  expect(db.item.findFirst).toHaveBeenCalledTimes(1)
  expect(db.item.findFirst).toHaveBeenCalledWith({
    where: { id: "habit", userId: "user" },
  })
  expect(db.checkIn.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        actualAmount: 5,
        completionRate: 50,
      }),
    })
  )
  expect(result).toMatchObject({ id: "saved", streaks: { actionStreak: 0 } })
})

it("rejects archived items and dates before item creation", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue({
    ...item,
    status: "ARCHIVED",
  })
  await expect(
    recordHabitCheckIn("user", "habit", "2026-10-20", { actualAmount: 5 })
  ).rejects.toThrow("Archived")
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  await expect(
    recordHabitCheckIn("user", "habit", "2026-09-30", { actualAmount: 5 })
  ).rejects.toThrow("before item creation")
  expect(db.checkIn.create).not.toHaveBeenCalled()
})

it("keeps signed JWT identity without a profile database round trip", async () => {
  const token = { id: "user", email: "test@example.com", name: "Test" }
  const result = await authOptions.callbacks!.jwt!({ token } as never)
  expect(result).toEqual(token)
  expect(db.user.findUnique).not.toHaveBeenCalled()
})

it("rejects a habit belonging to another user before writing", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(null)
  await expect(
    recordHabitCheckIn("other", "habit", "2026-10-20", { actualAmount: 5 })
  ).rejects.toThrow("unauthorized")
  expect(db.checkIn.create).not.toHaveBeenCalled()
})

it("acknowledges a saved check-in even if optional streak loading fails", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.create as jest.Mock).mockResolvedValue({
    id: "persisted",
    version: 1,
    status: "COMPLETED",
  })
  ;(db.checkIn.findMany as jest.Mock).mockRejectedValue(
    new Error("Read temporarily unavailable")
  )
  await expect(
    recordHabitCheckIn("user", "habit", "2026-10-20", { actualAmount: 5 })
  ).resolves.toMatchObject({ id: "persisted" })
})

it("replays the exact acknowledged write when its version is still current", async () => {
  const committedUpdatedAt = new Date("2026-10-20T10:00:00.000Z")
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.create as jest.Mock).mockResolvedValue({
    id: "original",
    version: 3,
    status: "COMPLETED",
    actualAmount: 5,
    createdAt: new Date("2026-10-20T09:59:00.000Z"),
    updatedAt: committedUpdatedAt,
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 5 },
    { mutationId: "retry-habit-check-in-0001" }
  )

  const createdReceipt = (db.checkInMutation.create as jest.Mock).mock
    .calls[0][0].data
  expect(createdReceipt).toMatchObject({
    id: "retry-habit-check-in-0001",
    userId: "user",
    itemId: "habit",
    date: "2026-10-20",
    operation: "UPSERT",
  })
  const savedResult = (db.checkInMutation.update as jest.Mock).mock.calls[0][0]
    .data
  const receipt = {
    ...createdReceipt,
    ...savedResult,
    createdAt: new Date(),
  }
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(receipt)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "original",
    version: 3,
    status: "COMPLETED",
    actualAmount: 5,
    updatedAt: committedUpdatedAt,
  })
  ;(db.checkIn.create as jest.Mock).mockClear()

  const replay = await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 5 },
    { mutationId: "retry-habit-check-in-0001" }
  )

  expect(db.checkIn.create).not.toHaveBeenCalled()
  expect(replay).toMatchObject({ id: "original", actualAmount: 5 })
})

it("rejects an acknowledged write when another tab saved a newer version", async () => {
  const committedUpdatedAt = new Date("2026-10-20T10:00:00.000Z")
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.create as jest.Mock).mockResolvedValue({
    id: "original",
    version: 3,
    status: "COMPLETED",
    actualAmount: 5,
    createdAt: new Date("2026-10-20T09:59:00.000Z"),
    updatedAt: committedUpdatedAt,
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 5 },
    { mutationId: "retry-habit-check-in-0003" }
  )

  const createdReceipt = (db.checkInMutation.create as jest.Mock).mock
    .calls[0][0].data
  const savedResult = (db.checkInMutation.update as jest.Mock).mock.calls[0][0]
    .data
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue({
    ...createdReceipt,
    ...savedResult,
    createdAt: new Date(),
  })
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "newer",
    version: 4,
    status: "COMPLETED",
    actualAmount: 10,
    updatedAt: new Date("2026-10-20T10:01:00.000Z"),
  })

  await expect(
    recordHabitCheckIn(
      "user",
      "habit",
      "2026-10-20",
      { actualAmount: 5 },
      { mutationId: "retry-habit-check-in-0003" }
    )
  ).rejects.toThrow("superseded")
})

it("rejects an idempotency key reused for a different payload", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.create as jest.Mock).mockResolvedValue({
    id: "original",
    version: 1,
    status: "COMPLETED",
    actualAmount: 5,
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 5 },
    { mutationId: "retry-habit-check-in-0002" }
  )
  const receipt = (db.checkInMutation.create as jest.Mock).mock.calls[0][0].data
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(receipt)

  await expect(
    recordHabitCheckIn(
      "user",
      "habit",
      "2026-10-20",
      { actualAmount: 10 },
      { mutationId: "retry-habit-check-in-0002" }
    )
  ).rejects.toThrow("different check-in write")
})

it("rejects a stale record instead of overwriting a newer tab", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "saved",
    updatedAt: new Date("2026-10-20T10:00:00.000Z"),
  })
  ;(db.checkIn.updateMany as jest.Mock).mockResolvedValue({ count: 0 })

  await expect(
    recordHabitCheckIn(
      "user",
      "habit",
      "2026-10-20",
      { actualAmount: 5 },
      { expectedUpdatedAt: "2026-10-20T09:00:00.000Z" }
    )
  ).rejects.toThrow("superseded")
  expect(db.checkIn.updateMany).not.toHaveBeenCalled()
})

it("writes only when the supplied record version still matches", async () => {
  const expectedUpdatedAt = "2026-10-20T10:00:00.000Z"
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock)
    .mockResolvedValueOnce({
      id: "saved",
      updatedAt: new Date(expectedUpdatedAt),
    })
    .mockResolvedValueOnce({
      id: "saved",
      status: "COMPLETED",
      actualAmount: 6,
      updatedAt: new Date("2026-10-20T10:01:00.000Z"),
    })
  ;(db.checkIn.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 6 },
    { expectedUpdatedAt }
  )

  expect(db.checkIn.updateMany).toHaveBeenCalledWith({
    where: {
      itemId: "habit",
      date: "2026-10-20",
      updatedAt: new Date(expectedUpdatedAt),
    },
    data: expect.objectContaining({ actualAmount: 6 }),
  })
})

it("uses the monotonic check-in version instead of a millisecond timestamp", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock)
    .mockResolvedValueOnce({
      id: "saved",
      version: 7,
      updatedAt: new Date("2026-10-20T10:00:00.000Z"),
    })
    .mockResolvedValueOnce({
      id: "saved",
      version: 8,
      status: "COMPLETED",
      actualAmount: 6,
      updatedAt: new Date("2026-10-20T10:00:00.000Z"),
    })
  ;(db.checkIn.updateMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await recordHabitCheckIn(
    "user",
    "habit",
    "2026-10-20",
    { actualAmount: 6 },
    { expectedCheckInId: "saved", expectedVersion: 7 }
  )

  expect(db.checkIn.updateMany).toHaveBeenCalledWith({
    where: {
      itemId: "habit",
      date: "2026-10-20",
      id: "saved",
      version: 7,
    },
    data: expect.objectContaining({
      actualAmount: 6,
      version: { increment: 1 },
    }),
  })
})

it("rejects a stale monotonic check-in version", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "saved",
    version: 8,
  })

  await expect(
    recordHabitCheckIn(
      "user",
      "habit",
      "2026-10-20",
      { actualAmount: 6 },
      { expectedCheckInId: "saved", expectedVersion: 7 }
    )
  ).rejects.toThrow("superseded")
  expect(db.checkIn.updateMany).not.toHaveBeenCalled()
})

it("rejects a blind overwrite when a record already exists", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "existing",
    version: 1,
    updatedAt: new Date("2026-10-20T10:00:00.000Z"),
  })

  await expect(
    recordHabitCheckIn("user", "habit", "2026-10-20", { actualAmount: 6 })
  ).rejects.toThrow("superseded")

  expect(db.checkIn.create).not.toHaveBeenCalled()
  expect(db.checkIn.updateMany).not.toHaveBeenCalled()
})

it("does not let a stale tab overwrite a deleted-and-recreated record with the same version", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "replacement",
    version: 1,
    updatedAt: new Date("2026-10-20T10:05:00.000Z"),
  })

  await expect(
    recordHabitCheckIn(
      "user",
      "habit",
      "2026-10-20",
      { actualAmount: 6 },
      { expectedCheckInId: "deleted", expectedVersion: 1 }
    )
  ).rejects.toThrow("superseded")

  expect(db.checkIn.updateMany).not.toHaveBeenCalled()
})

it("deletes a habit check-in after ownership verification and recomputes streaks", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.deleteMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.item.update as jest.Mock).mockResolvedValue({
    ...item,
    updatedAt: new Date("2026-10-20T12:00:00Z"),
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([
    { date: "2026-10-19", status: "COMPLETED" },
  ])

  const result = await deleteHabitCheckIn("user", "habit", "2026-10-20")
  expect(db.checkIn.deleteMany).toHaveBeenCalledWith({
    where: { itemId: "habit", userId: "user", date: "2026-10-20" },
  })
  expect(result).toMatchObject({
    deleted: true,
    date: "2026-10-20",
    updatedAt: "2026-10-20T12:00:00.000Z",
    streaks: { actionStreak: 1, rhythmStreak: 1 },
  })
})

it("does not delete a recreated record through a stale check-in identifier", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "replacement",
  })
  ;(db.checkIn.deleteMany as jest.Mock).mockResolvedValue({ count: 0 })

  await expect(
    deleteHabitCheckIn("user", "habit", "2026-10-20", {
      expectedCheckInId: "deleted",
      expectedVersion: 1,
    })
  ).rejects.toThrow("superseded")

  expect(db.item.update).not.toHaveBeenCalled()
})

it("rejects a blind delete when a record already exists", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({ id: "existing" })

  await expect(
    deleteHabitCheckIn("user", "habit", "2026-10-20")
  ).rejects.toThrow("superseded")

  expect(db.checkIn.deleteMany).not.toHaveBeenCalled()
  expect(db.item.update).not.toHaveBeenCalled()
})

it("replays a committed DELETE without treating the lost response as a conflict", async () => {
  const deletedAt = new Date("2026-10-20T12:00:00Z")
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.deleteMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.item.update as jest.Mock).mockResolvedValue({
    ...item,
    updatedAt: deletedAt,
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  const first = await deleteHabitCheckIn("user", "habit", "2026-10-20", {
    mutationId: "retry-habit-delete-0001",
  })
  const createdReceipt = (db.checkInMutation.create as jest.Mock).mock
    .calls[0][0].data
  const savedResult = (db.checkInMutation.update as jest.Mock).mock.calls[0][0]
    .data
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue({
    ...createdReceipt,
    ...savedResult,
    createdAt: new Date(),
  })
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.item.findUnique as jest.Mock).mockResolvedValue({
    updatedAt: deletedAt,
  })
  ;(db.checkIn.deleteMany as jest.Mock).mockClear()
  ;(db.item.update as jest.Mock).mockClear()

  const replay = await deleteHabitCheckIn("user", "habit", "2026-10-20", {
    mutationId: "retry-habit-delete-0001",
  })

  expect(db.checkIn.deleteMany).not.toHaveBeenCalled()
  expect(db.item.update).not.toHaveBeenCalled()
  expect(db.item.findUnique).not.toHaveBeenCalled()
  expect(replay).toMatchObject(first)
})

it("rejects a DELETE replay when another tab recreated the record", async () => {
  const deletedAt = new Date("2026-10-20T12:00:00Z")
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue(null)
  ;(db.checkIn.deleteMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.item.update as jest.Mock).mockResolvedValue({
    ...item,
    updatedAt: deletedAt,
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await deleteHabitCheckIn("user", "habit", "2026-10-20", {
    mutationId: "retry-habit-delete-0002",
  })
  const createdReceipt = (db.checkInMutation.create as jest.Mock).mock
    .calls[0][0].data
  const savedResult = (db.checkInMutation.update as jest.Mock).mock.calls[0][0]
    .data
  ;(db.checkInMutation.findUnique as jest.Mock).mockResolvedValue({
    ...createdReceipt,
    ...savedResult,
    createdAt: new Date(),
  })
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({
    id: "recreated",
  })
  ;(db.item.findUnique as jest.Mock).mockResolvedValue({
    updatedAt: deletedAt,
  })

  await expect(
    deleteHabitCheckIn("user", "habit", "2026-10-20", {
      mutationId: "retry-habit-delete-0002",
    })
  ).rejects.toThrow("superseded")
})

it("deletes against the monotonic check-in version", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(item)
  ;(db.checkIn.findUnique as jest.Mock).mockResolvedValue({ id: "saved" })
  ;(db.checkIn.deleteMany as jest.Mock).mockResolvedValue({ count: 1 })
  ;(db.item.update as jest.Mock).mockResolvedValue({
    ...item,
    updatedAt: new Date("2026-10-20T12:00:00Z"),
  })
  ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])

  await deleteHabitCheckIn("user", "habit", "2026-10-20", {
    expectedCheckInId: "saved",
    expectedVersion: 9,
  })

  expect(db.checkIn.deleteMany).toHaveBeenCalledWith({
    where: {
      itemId: "habit",
      userId: "user",
      date: "2026-10-20",
      id: "saved",
      version: 9,
    },
  })
})

it("rejects deleting a check-in owned by another user", async () => {
  ;(db.item.findFirst as jest.Mock).mockResolvedValue(null)
  await expect(
    deleteHabitCheckIn("other", "habit", "2026-10-20")
  ).rejects.toThrow("unauthorized")
  expect(db.checkIn.deleteMany).not.toHaveBeenCalled()
})

it("computes overall streakBeforeToday from consecutive completed days ending yesterday", async () => {
  ;(db.dailyEnergyState.findUnique as jest.Mock).mockResolvedValue(null)
  ;(getUserItems as jest.Mock).mockResolvedValue([item])
  ;(db.checkIn.findMany as jest.Mock)
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      { itemId: "habit", date: "2026-10-19", status: "COMPLETED" },
      { itemId: "habit", date: "2026-10-18", status: "REST" },
      { itemId: "habit", date: "2026-10-16", status: "COMPLETED" },
    ])

  const dashboard = await getTodayDashboardData("user", "2026-10-20")
  expect(dashboard.stats.streakBeforeToday).toBe(2)
})

it("keeps WEEKLY recurring TODO completed across days in the same week", async () => {
  const weeklyTodo = {
    ...item,
    id: "weekly-todo",
    type: "TODO",
    todoRecurrence: "WEEKLY",
  }
  ;(db.dailyEnergyState.findUnique as jest.Mock).mockResolvedValue(null)
  ;(getUserItems as jest.Mock).mockResolvedValue([weeklyTodo])
  ;(db.checkIn.findMany as jest.Mock)
    .mockResolvedValueOnce([
      {
        id: "mon-checkin",
        itemId: "weekly-todo",
        date: "2026-10-19",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        updatedAt: new Date("2026-10-19T12:00:00Z"),
      },
    ])
    .mockResolvedValueOnce([])

  const dashboard = await getTodayDashboardData("user", "2026-10-20", "UTC")
  expect(dashboard.items[0].todayCheckIn).toMatchObject({
    id: "mon-checkin",
    status: "COMPLETED",
  })
})
