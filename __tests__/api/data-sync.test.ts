/** @jest-environment node */

import { importUserData, type UserBackupData } from "@/lib/api/data-sync"
import { db } from "@/lib/db"

jest.mock("@/lib/db", () => ({
  db: {
    category: {
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
    item: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    checkIn: {
      createMany: jest.fn(),
    },
    dailyEnergyState: {
      createMany: jest.fn(),
    },
  },
}))

describe("importUserData", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(db.category.findMany as jest.Mock).mockResolvedValue([])
    ;(db.category.createMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(db.item.findMany as jest.Mock).mockResolvedValue([])
    ;(db.checkIn.createMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(db.dailyEnergyState.createMany as jest.Mock).mockResolvedValue({
      count: 0,
    })
  })

  it("batches categories, check-ins, and daily energy states with skipDuplicates", async () => {
    ;(db.category.findMany as jest.Mock).mockResolvedValue([{ name: "已有分类" }])
    ;(db.item.findMany as jest.Mock).mockResolvedValue([
      { id: "existing_item", title: "已有习惯", type: "HABIT" },
    ])
    ;(db.item.create as jest.Mock).mockResolvedValue({
      id: "new_item_1",
      title: "新习惯",
    })
    ;(db.checkIn.createMany as jest.Mock).mockResolvedValue({ count: 2 })

    const backup: UserBackupData = {
      version: "1.0",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      categories: [
        { name: "已有分类" },
        { name: "新分类", colorCode: "#10B981" },
        { name: "新分类", colorCode: "#10B981" },
      ],
      items: [
        { title: "已有习惯", type: "HABIT", layer: "LIFE" },
        { title: "新习惯", type: "HABIT", layer: "BODY" },
      ],
      checkIns: [
        { itemTitle: "已有习惯", date: "2026-10-19", status: "COMPLETED" },
        { itemTitle: "新习惯", date: "2026-10-20", status: "COMPLETED" },
        { itemTitle: "不存在的习惯", date: "2026-10-20", status: "COMPLETED" },
      ],
      dailyEnergyStates: [
        { date: "2026-10-20", energyLevel: "HIGH", note: "精力充沛" },
      ],
    }

    const result = await importUserData("user_1", backup)

    expect(result).toEqual({ itemsImported: 1, checkInsImported: 2 })
    expect(db.category.createMany).toHaveBeenCalledTimes(1)
    expect(db.category.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "user_1",
          name: "新分类",
          colorCode: "#10B981",
          icon: undefined,
          sortOrder: 0,
        },
      ],
      skipDuplicates: true,
    })
    expect(db.item.create).toHaveBeenCalledTimes(1)
    expect(db.checkIn.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: "user_1",
          itemId: "existing_item",
          date: "2026-10-19",
          status: "COMPLETED",
        }),
        expect.objectContaining({
          userId: "user_1",
          itemId: "new_item_1",
          date: "2026-10-20",
          status: "COMPLETED",
        }),
      ],
      skipDuplicates: true,
    })
    expect(db.dailyEnergyState.createMany).toHaveBeenCalledWith({
      data: [
        {
          userId: "user_1",
          date: "2026-10-20",
          energyLevel: "HIGH",
          note: "精力充沛",
        },
      ],
      skipDuplicates: true,
    })
  })

  it("skips bulk insert calls when backup arrays are empty", async () => {
    const backup: UserBackupData = {
      version: "1.0",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      categories: [],
      items: [],
      checkIns: [],
      dailyEnergyStates: [],
    }

    const result = await importUserData("user_1", backup)

    expect(result).toEqual({ itemsImported: 0, checkInsImported: 0 })
    expect(db.category.createMany).not.toHaveBeenCalled()
    expect(db.item.create).not.toHaveBeenCalled()
    expect(db.checkIn.createMany).not.toHaveBeenCalled()
    expect(db.dailyEnergyState.createMany).not.toHaveBeenCalled()
  })
})
