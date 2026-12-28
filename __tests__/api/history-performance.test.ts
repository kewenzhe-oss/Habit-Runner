/** @jest-environment node */

import { calculateItemStreaks } from "@/lib/api/checkin"
import { getActivityHistoryData } from "@/lib/api/history"
import { getUserItems } from "@/lib/api/items"
import { db } from "@/lib/db"

jest.mock("@/lib/db", () => ({
  db: {
    $queryRaw: jest.fn(),
    checkIn: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    item: {
      findMany: jest.fn(),
    },
  },
}))

jest.mock("@/lib/api/items", () => ({
  getUserItems: jest.fn(),
}))

jest.mock("@/lib/api/checkin", () => ({
  calculateItemStreaks: jest.fn(),
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

async function flushPromises() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const todayStr = "2026-10-21"
const habitItem = {
  id: "habit-1",
  userId: "user-1",
  title: "Read",
  type: "HABIT",
  layer: "LIFE",
  status: "ACTIVE",
  category: null,
  customCategory: null,
  colorCode: "#123456",
  createdAt: new Date("2026-09-01T00:00:00Z"),
  frequencyDays: null,
  targetPerWeek: null,
  actionPresets: [],
  toolLinks: [],
}

describe("getActivityHistoryData query scheduling", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(calculateItemStreaks as jest.Mock).mockResolvedValue({
      actionStreak: 3,
      rhythmStreak: 4,
      longestActionStreak: 5,
      maintainedDays: 0,
    })
  })

  it("starts stage-independent reads immediately and bounds follow-up history reads", async () => {
    const items = deferred<Array<typeof habitItem>>()
    const windowCheckIns = deferred<unknown[]>()
    const latestActions = deferred<unknown[]>()
    const activeDaysRows = deferred<Array<{ count: bigint | number }>>()
    const itemAllTimeCountRows =
      deferred<Array<{ itemId: string; count: bigint | number }>>()
    const totalActionCountRows = deferred<Array<{ count: bigint | number }>>()
    const completedTodos = deferred<unknown[]>()
    const earliestCheckIn = deferred<{ date: string } | null>()
    const batchCheckIns120 =
      deferred<Array<{ itemId: string; date: string; status: string }>>()

    ;(getUserItems as jest.Mock).mockReturnValue(items.promise)
    ;(db.$queryRaw as jest.Mock)
      .mockReturnValueOnce(activeDaysRows.promise)
      .mockReturnValueOnce(itemAllTimeCountRows.promise)
      .mockReturnValueOnce(totalActionCountRows.promise)
    ;(db.item.findMany as jest.Mock).mockReturnValue(completedTodos.promise)
    ;(db.checkIn.findFirst as jest.Mock).mockReturnValue(
      earliestCheckIn.promise
    )
    ;(db.checkIn.findMany as jest.Mock).mockImplementation((args: any) => {
      if (args.where?.date?.gte && args.include) return windowCheckIns.promise
      if (args.include?.item) return latestActions.promise
      return batchCheckIns120.promise
    })

    const historyPromise = getActivityHistoryData("user-1", todayStr)

    expect(getUserItems).toHaveBeenCalledTimes(1)
    expect(db.checkIn.findMany).toHaveBeenCalledTimes(1)
    expect(db.$queryRaw).toHaveBeenCalledTimes(3)
    expect(db.item.findMany).toHaveBeenCalledTimes(1)
    expect(db.checkIn.findFirst).toHaveBeenCalledTimes(1)

    items.resolve([habitItem])
    activeDaysRows.resolve([{ count: BigInt(15) }])
    earliestCheckIn.resolve({ date: "2026-09-01" })
    await flushPromises()

    expect(db.checkIn.findMany).toHaveBeenCalledTimes(3)
    expect(db.checkIn.findMany).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        item: {
          type: { in: ["HABIT", "QUIT_HABIT"] },
          status: "ACTIVE",
        },
        date: { gte: "2026-06-23", lte: todayStr },
      },
      select: { itemId: true, date: true, status: true },
      orderBy: { date: "desc" },
    })

    batchCheckIns120.resolve([
      { itemId: "habit-1", date: "2026-10-21", status: "COMPLETED" },
      { itemId: "habit-1", date: "2026-10-20", status: "COMPLETED" },
    ])
    windowCheckIns.resolve([
      {
        id: "check-in-today",
        itemId: "habit-1",
        date: "2026-10-21",
        status: "COMPLETED",
        actualEnergy: "HIGH",
        actualAmount: 20,
        actionText: "Completed 20 pages (100% · HIGH)",
        item: {
          id: "habit-1",
          title: "Read",
          type: "HABIT",
          unitType: "COUNT",
          unitLabel: "chapters",
        },
      },
      {
        id: "check-in-monday",
        itemId: "habit-1",
        date: "2026-10-19",
        status: "REST",
        actualEnergy: null,
        item: {
          id: "habit-1",
          title: "Read",
          type: "HABIT",
          layer: "LIFE",
        },
      },
    ])
    latestActions.resolve([
      {
        id: "action-1",
        itemId: "habit-1",
        date: "2026-10-21",
        status: "COMPLETED",
        actualEnergy: "HIGH",
        actionText: "Read 20 pages",
        item: {
          id: "habit-1",
          title: "Read",
          type: "HABIT",
        },
      },
    ])
    completedTodos.resolve([
      {
        id: "todo-1",
        title: "Renew passport",
        customCategory: null,
        colorCode: null,
        category: { name: "Admin" },
        checkIns: [{ date: "2026-10-20" }],
        updatedAt: new Date("2026-10-20T12:00:00Z"),
        dueDate: null,
      },
    ])
    itemAllTimeCountRows.resolve([{ itemId: "habit-1", count: BigInt(2) }])
    totalActionCountRows.resolve([{ count: BigInt(5) }])

    // Stage-independent data is ready, and only the bounded 120-day history
    // read is passed to streak calculation.
    await flushPromises()
    expect(calculateItemStreaks).toHaveBeenCalledTimes(1)

    const history = await historyPromise

    expect(history).toMatchObject({
      todayStr,
      stage: "MATURE",
      overview: {
        totalCheckIns: 5,
        activeDaysCount: 15,
        maxCurrentStreak: 4,
        activeHabitsCount: 1,
        effectiveSpanDays: 51,
        defaultWindowWeeks: 16,
      },
      recentActions: [
        {
          id: "action-1",
          title: "Read",
          date: "2026-10-21",
          status: "COMPLETED",
          actualEnergy: "HIGH",
          actionText: "Read 20 pages",
        },
      ],
      activeItems: [
        {
          id: "habit-1",
          title: "Read",
          actionStreak: 3,
          rhythmStreak: 4,
          longestActionStreak: 5,
          maintainedDays: 0,
          totalCompletedCount: 2,
        },
      ],
      completedTodos: [
        {
          id: "todo-1",
          title: "Renew passport",
          customCategory: "Admin",
          completedDate: "2026-10-20",
        },
      ],
    })
    expect(
      history.heatmapDays.find((day) => day.isToday)?.actions
    ).toMatchObject([{ actualAmount: 20, unitLabel: "pages" }])
    expect(history.heatmapDays).toHaveLength(112)
    expect(history.thisWeekDays.map((day) => day.dateStr)).toEqual([
      "2026-10-19",
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
      "2026-10-25",
    ])
    expect(history.activeItems[0].recent7Days[2]).toMatchObject({
      date: "2026-10-21",
      status: "COMPLETED",
      actualEnergy: "HIGH",
      isToday: true,
    })
    expect(calculateItemStreaks).toHaveBeenCalledWith("habit-1", todayStr, {
      item: habitItem,
      checkIns: [
        { itemId: "habit-1", date: "2026-10-21", status: "COMPLETED" },
        { itemId: "habit-1", date: "2026-10-20", status: "COMPLETED" },
      ],
    })
  })
})
