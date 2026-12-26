/** @jest-environment node */

import type { Item } from "@prisma/client"

import { getItemTrendData } from "@/lib/api/trends"
import { db } from "@/lib/db"

jest.mock("@/lib/db", () => ({
  db: {
    item: {
      findFirst: jest.fn(),
    },
    checkIn: {
      findMany: jest.fn(),
    },
  },
}))

jest.mock("@/lib/api/user-date", () => ({
  getUserTimeZone: jest.fn().mockResolvedValue("UTC"),
}))

function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    id: "item_1",
    userId: "user_1",
    sourceId: null,
    categoryId: null,
    title: "Daily Reading",
    whyPrompt: "Keep learning",
    type: "HABIT",
    layer: "CRAFT",
    customCategory: null,
    status: "ACTIVE",
    unitType: "TIME",
    targetAmount: 20,
    unitLabel: "minutes",
    frequencyDays: "1,2,3,4,5,6,7",
    targetPerWeek: 7,
    dueDate: null,
    triggerCue: null,
    quitContext: null,
    highRiskWindow: null,
    todoRecurrence: null,
    sortOrder: 0,
    priority: "NORMAL",
    colorCode: "#10B981",
    createdAt: new Date("2026-10-01T00:00:00.000Z"),
    updatedAt: new Date("2026-10-10T00:00:00.000Z"),
    archivedAt: null,
    ...overrides,
  }
}

describe("getItemTrendData", () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-10-14T12:00:00.000Z"))
    jest.clearAllMocks()
    ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([])
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it("returns null for TODO items", async () => {
    const todo = makeItem({ type: "TODO" })
    const result = await getItemTrendData(todo.id, "user_1", 30, todo, "UTC")
    expect(result).toBeNull()
    expect(db.checkIn.findMany).not.toHaveBeenCalled()
  })

  it("clips startDate to item creation date and aggregates HABIT metrics", async () => {
    const habit = makeItem({
      createdAt: new Date("2026-10-10T08:00:00.000Z"),
    })
    ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([
      {
        date: "2026-10-10",
        status: "COMPLETED",
        actualEnergy: "HIGH",
        actionText: "Read 30 minutes",
        actualAmount: 30,
        completionRate: 150,
      },
      {
        date: "2026-10-11",
        status: "REST",
        actualEnergy: "REST",
        restReasonTag: "Travel",
        actualAmount: 0,
        completionRate: 0,
      },
      {
        date: "2026-10-12",
        status: "COMPLETED",
        actualEnergy: "NORMAL",
        actualAmount: 20,
      },
    ])

    const result = await getItemTrendData(habit.id, "user_1", 30, habit, "UTC")

    expect(result).not.toBeNull()
    expect(result!.startDate).toBe("2026-10-10")
    expect(result!.endDate).toBe("2026-10-14")
    expect(result!.dailyPoints).toHaveLength(5)
    expect(result!.weeklyPoints).toHaveLength(1)
    expect(result!.summary).toMatchObject({
      totalDays: 5,
      scheduledOpportunities: 5,
      recordedDays: 3,
      unloggedScheduledDays: 2,
      totalCompleted: 2,
      totalRestDays: 1,
      completionRate: 60,
      observationRate: 60,
      totalOutputAmount: 50,
    })
    expect(db.checkIn.findMany).toHaveBeenCalledWith({
      where: {
        itemId: habit.id,
        date: { gte: "2026-10-10", lte: "2026-10-14" },
      },
      orderBy: { date: "asc" },
    })
  })

  it("aggregates QUIT_HABIT kept/lapsed days and fullyObservedZeroWeeks", async () => {
    const quit = makeItem({
      type: "QUIT_HABIT",
      createdAt: new Date("2026-10-08T00:00:00.000Z"),
    })
    const weekCheckIns = [
      { date: "2026-10-08", status: "KEPT" },
      { date: "2026-10-09", status: "KEPT" },
      { date: "2026-10-10", status: "KEPT" },
      { date: "2026-10-11", status: "KEPT" },
      { date: "2026-10-12", status: "KEPT" },
      { date: "2026-10-13", status: "KEPT" },
      { date: "2026-10-14", status: "KEPT" },
    ]
    ;(db.checkIn.findMany as jest.Mock).mockResolvedValue(weekCheckIns)

    const result = await getItemTrendData(quit.id, "user_1", 7, quit, "UTC")

    expect(result!.summary).toMatchObject({
      totalDays: 7,
      recordedDays: 7,
      totalKeptDays: 7,
      totalOccurrences: 0,
      totalLapses: 0,
      fullyObservedZeroWeeks: 1,
      completionRate: 100,
      observationRate: 100,
    })
  })

  it("reuses preloadedItem.checkIns without querying DB when range is covered", async () => {
    const habit = makeItem({
      createdAt: new Date("2026-10-10T00:00:00.000Z"),
    })
    const preloadedItem = {
      ...habit,
      checkIns: [
        { date: "2026-10-14", status: "COMPLETED", actualAmount: 25 },
        { date: "2026-10-09", status: "COMPLETED", actualAmount: 10 },
      ],
    }

    const result = await getItemTrendData(
      habit.id,
      "user_1",
      30,
      preloadedItem,
      "UTC"
    )

    expect(db.checkIn.findMany).not.toHaveBeenCalled()
    expect(result!.summary.recordedDays).toBe(1)
    expect(result!.summary.totalOutputAmount).toBe(25)
  })
})
