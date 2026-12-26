/** @jest-environment node */
import { getServerSession } from "next-auth/next"

import { getUserTimeZone, getUserToday } from "@/lib/api/user-date"
import { db } from "@/lib/db"
import { PATCH as updateTodoStatus } from "@/app/api/items/[itemId]/todo-status/route"

jest.mock("next-auth/next", () => ({ getServerSession: jest.fn() }))
jest.mock("@/lib/auth", () => ({ authOptions: {} }))
jest.mock("@/lib/api/user-date", () => ({
  getUserTimeZone: jest.fn(),
  getUserToday: jest.fn(),
}))
jest.mock("@/lib/db", () => ({
  db: {
    $transaction: jest.fn(),
    checkInMutation: {
      findUnique: jest.fn(),
    },
  },
}))

const context = { params: Promise.resolve({ itemId: "todo-1" }) }
const baseItem = {
  id: "todo-1",
  userId: "user-1",
  title: "提交报告",
  type: "TODO",
  status: "ACTIVE",
  todoRecurrence: "ONCE",
  createdAt: new Date("2026-10-01T00:00:00.000Z"),
  updatedAt: new Date("2026-10-21T08:00:00.000Z"),
}

function createTransaction() {
  const tx = {
    checkInMutation: {
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      update: jest.fn().mockResolvedValue({}),
    },
    item: {
      findFirst: jest.fn().mockResolvedValue(baseItem),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: "todo-1",
        status: "ACTIVE",
        updatedAt: new Date("2026-10-21T08:01:00.000Z"),
      }),
    },
    checkIn: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: "checkin-1",
        date: "2026-10-21",
        version: 1,
        updatedAt: new Date("2026-10-21T08:01:00.000Z"),
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        notes: null,
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  }
  const transaction = db.$transaction as jest.Mock
  transaction.mockImplementation(async (callback) => callback(tx))
  return tx
}

function request(body: Record<string, unknown>) {
  return new Request("http://localhost/api/items/todo-1/todo-status", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "todo-status-route-0001",
    },
    body: JSON.stringify(body),
  })
}

describe("PATCH /api/items/[itemId]/todo-status", () => {
  beforeEach(() => {
    jest.resetAllMocks()
    ;(getServerSession as jest.Mock).mockResolvedValue({
      user: { id: "user-1" },
    })
    ;(getUserTimeZone as jest.Mock).mockResolvedValue("Asia/Taipei")
    ;(getUserToday as jest.Mock).mockResolvedValue("2026-10-21")
  })

  it("writes the displayed date and check-in baseline atomically", async () => {
    const tx = createTransaction()

    const response = await updateTodoStatus(
      request({
        status: "COMPLETED",
        date: "2026-10-21",
        expectedItemStatus: "ACTIVE",
        expectedItemUpdatedAt: "2026-10-21T08:00:00.000Z",
        expectedCheckInId: null,
        expectedCheckInVersion: null,
        expectedCheckInUpdatedAt: null,
        expectedCheckInDate: null,
        locale: "zh",
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(tx.item.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: "ACTIVE",
          updatedAt: new Date("2026-10-21T08:00:00.000Z"),
        }),
      })
    )
    expect(tx.checkIn.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        itemId: "todo-1",
        date: "2026-10-21",
        version: 1,
      }),
    })
    expect(tx.checkInMutation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: "todo-status-route-0001",
        operation: "TODO_COMPLETE",
        date: "2026-10-21",
      }),
    })
  })

  it("rejects stale item revisions without updating the row", async () => {
    const tx = createTransaction()

    const response = await updateTodoStatus(
      request({
        status: "COMPLETED",
        date: "2026-10-21",
        expectedItemStatus: "COMPLETED",
        expectedItemUpdatedAt: "2026-10-20T08:00:00.000Z",
      }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "STALE_REVISION" })
    expect(tx.item.updateMany).not.toHaveBeenCalled()
    expect(tx.checkIn.create).not.toHaveBeenCalled()
  })

  it("rejects an explicit stale occurrence even when its date matches", async () => {
    const tx = createTransaction()
    tx.checkIn.findFirst.mockResolvedValue({
      id: "replacement-checkin",
      date: "2026-10-21",
      version: 1,
      updatedAt: new Date("2026-10-21T08:02:00.000Z"),
    })

    const response = await updateTodoStatus(
      request({
        status: "ACTIVE",
        date: "2026-10-21",
        expectedItemStatus: "ACTIVE",
        expectedItemUpdatedAt: "2026-10-21T08:00:00.000Z",
        expectedCheckInId: "stale-checkin",
        expectedCheckInVersion: 1,
        expectedCheckInDate: "2026-10-21",
      }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "STALE_REVISION" })
    expect(tx.item.updateMany).not.toHaveBeenCalled()
    expect(tx.checkIn.deleteMany).not.toHaveBeenCalled()
  })

  it("matches a synthetic monthly occurrence by date without weakening explicit IDs", async () => {
    const tx = createTransaction()
    tx.item.findFirst.mockResolvedValue({
      ...baseItem,
      todoRecurrence: "MONTHLY",
    })
    tx.checkIn.findFirst.mockResolvedValue({
      id: "actual-monthly-checkin",
      date: "2026-10-21",
      version: 2,
      updatedAt: new Date("2026-10-21T08:02:00.000Z"),
    })

    const response = await updateTodoStatus(
      request({
        status: "ACTIVE",
        date: "2026-10-21",
        expectedItemStatus: "ACTIVE",
        expectedItemUpdatedAt: "2026-10-21T08:00:00.000Z",
        expectedCheckInId: "monthly-todo-1-2026-10-21",
        expectedCheckInVersion: null,
        expectedCheckInDate: "2026-10-21",
      }),
      context
    )

    expect(response.status).toBe(200)
    expect(tx.checkIn.deleteMany).toHaveBeenCalledWith({
      where: {
        id: "actual-monthly-checkin",
        version: 2,
      },
    })
  })

  it("rejects writes from a dashboard that predates midnight", async () => {
    const response = await updateTodoStatus(
      request({ status: "COMPLETED", date: "2026-10-20" }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({ code: "DATE_CHANGED" })
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  it("does not resurrect an archived task", async () => {
    const tx = createTransaction()
    tx.item.findFirst.mockResolvedValue({
      ...baseItem,
      status: "ARCHIVED",
    })

    const response = await updateTodoStatus(
      request({
        status: "ACTIVE",
        date: "2026-10-21",
        expectedItemStatus: "ARCHIVED",
      }),
      context
    )

    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      code: "ITEM_NOT_EDITABLE",
    })
    expect(tx.item.updateMany).not.toHaveBeenCalled()
  })
})
