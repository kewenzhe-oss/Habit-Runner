/** @jest-environment node */

import {
  BackupImportError,
  importUserData,
  previewUserDataImport,
  type UserBackupData,
} from "@/lib/api/data-sync"
import { db } from "@/lib/db"
import { backupImportSchema } from "@/lib/validations/data-sync"

jest.mock("@/lib/db", () => {
  const mockDb: any = {
    category: {
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
    item: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    checkIn: {
      findMany: jest.fn(),
      createMany: jest.fn(),
    },
    dailyEnergyState: {
      createMany: jest.fn(),
    },
  }
  mockDb.$transaction = jest.fn(async (fn: any) => fn(mockDb))
  return { db: mockDb }
})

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

  it("batches categories, links categoryId, preserves nextIntent, and resolves cross-type check-ins", async () => {
    ;(db.category.findMany as jest.Mock)
      .mockResolvedValueOnce([{ id: "cat_existing", name: "已有分类" }])
      .mockResolvedValueOnce([
        { id: "cat_existing", name: "已有分类" },
        { id: "cat_new", name: "新分类" },
      ])
    ;(db.item.findMany as jest.Mock).mockResolvedValue([
      { id: "existing_habit", title: "阅读", type: "HABIT" },
    ])
    ;(db.item.create as jest.Mock).mockResolvedValueOnce({
      id: "new_todo",
      title: "阅读",
      type: "TODO",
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
        { title: "阅读", type: "HABIT", layer: "LIFE" },
        {
          title: "阅读",
          type: "TODO",
          layer: "BODY",
          customCategory: "新分类",
        },
      ],
      checkIns: [
        {
          itemTitle: "阅读",
          itemType: "HABIT",
          date: "2026-10-19",
          status: "COMPLETED",
          nextIntent: "明天继续",
        },
        {
          itemTitle: "阅读",
          itemType: "TODO",
          date: "2026-10-20",
          status: "COMPLETED",
        },
      ],
      dailyEnergyStates: [
        { date: "2026-10-20", energyLevel: "HIGH", note: "精力充沛" },
      ],
    }

    const result = await importUserData("user_1", backup)

    expect(db.$transaction).toHaveBeenCalledTimes(1)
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
    expect(db.item.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          categoryId: "cat_new",
          customCategory: "新分类",
        }),
      })
    )
    expect(db.checkIn.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId: "user_1",
          itemId: "existing_habit",
          date: "2026-10-19",
          status: "COMPLETED",
          nextIntent: "明天继续",
        }),
        expect.objectContaining({
          userId: "user_1",
          itemId: "new_todo",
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

  it("previews matching items and duplicate dates without writing", async () => {
    ;(db.item.findMany as jest.Mock).mockResolvedValue([
      { id: "saved", title: "阅读", type: "HABIT", sourceId: "backup:old" },
    ])
    ;(db.checkIn.findMany as jest.Mock).mockResolvedValue([
      { itemId: "saved", date: "2026-10-19" },
    ])
    const checkIn = {
      itemRef: "old",
      date: "2026-10-19",
      status: "COMPLETED" as const,
    }
    const backup: UserBackupData = {
      version: "1.1",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      items: [
        { itemRef: "old", title: "阅读", type: "HABIT" },
        { itemRef: "new", title: "散步", type: "HABIT" },
      ],
      categories: [],
      dailyEnergyStates: [],
      checkIns: [
        checkIn,
        { ...checkIn, itemRef: "new" },
        { ...checkIn, itemRef: "new" },
      ],
    }

    expect(await previewUserDataImport("user_1", backup)).toEqual({
      itemsAdded: 1,
      itemsMatched: 1,
      checkInsAdded: 1,
      checkInsSkipped: 2,
    })
    expect(db.item.create).not.toHaveBeenCalled()
    expect(db.checkIn.createMany).not.toHaveBeenCalled()
    expect(db.category.createMany).not.toHaveBeenCalled()
    expect(db.dailyEnergyState.createMany).not.toHaveBeenCalled()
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

  it("rejects orphan check-ins instead of silently dropping backup history", async () => {
    const backup: UserBackupData = {
      version: "1.0",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      categories: [],
      items: [],
      checkIns: [
        {
          itemTitle: "不存在的习惯",
          itemType: "HABIT",
          date: "2026-10-20",
          status: "COMPLETED",
        },
      ],
      dailyEnergyStates: [],
    }

    await expect(importUserData("user_1", backup)).rejects.toBeInstanceOf(
      BackupImportError
    )
    expect(db.checkIn.createMany).not.toHaveBeenCalled()
  })

  it("uses stable itemRefs so duplicate titles remain distinct", async () => {
    ;(db.item.create as jest.Mock)
      .mockResolvedValueOnce({
        id: "new_habit_a",
        title: "阅读",
        type: "HABIT",
      })
      .mockResolvedValueOnce({
        id: "new_habit_b",
        title: "阅读",
        type: "HABIT",
      })

    const backup: UserBackupData = {
      version: "1.1",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      categories: [],
      items: [
        {
          itemRef: "stable_a",
          title: "阅读",
          type: "HABIT",
          layer: "LIFE",
        },
        {
          itemRef: "stable_b",
          title: "阅读",
          type: "HABIT",
          layer: "LIFE",
        },
      ],
      checkIns: [
        {
          itemRef: "stable_a",
          date: "2026-10-19",
          status: "COMPLETED",
        },
        {
          itemRef: "stable_b",
          date: "2026-10-20",
          status: "REST",
        },
      ],
      dailyEnergyStates: [],
    }

    await importUserData("user_1", backup)

    expect(db.item.create).toHaveBeenCalledTimes(2)
    expect(db.checkIn.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          itemId: "new_habit_a",
          date: "2026-10-19",
        }),
        expect.objectContaining({
          itemId: "new_habit_b",
          date: "2026-10-20",
        }),
      ],
      skipDuplicates: true,
    })
  })

  it("rejects legacy title-only history when more than one item matches", async () => {
    ;(db.item.findMany as jest.Mock).mockResolvedValue([
      { id: "habit_a", title: "阅读", type: "HABIT" },
      { id: "habit_b", title: "阅读", type: "HABIT" },
    ])
    const backup: UserBackupData = {
      version: "1.0",
      exportedAt: "2026-10-20T00:00:00.000Z",
      userEmail: "user@example.com",
      categories: [],
      items: [],
      checkIns: [
        { itemTitle: "阅读", date: "2026-10-20", status: "COMPLETED" },
      ],
      dailyEnergyStates: [],
    }

    await expect(importUserData("user_1", backup)).rejects.toThrow(
      "could not be matched to a unique item"
    )
    expect(db.checkIn.createMany).not.toHaveBeenCalled()
  })

  it("rejects javascript: URLs and impossible calendar dates in backupImportSchema", () => {
    const xssPayload = {
      items: [
        {
          title: "Evil",
          type: "HABIT",
          toolLinks: [{ title: "XSS", url: "javascript:alert(1)" }],
        },
      ],
    }
    expect(backupImportSchema.safeParse(xssPayload).success).toBe(false)

    const badDatePayload = {
      items: [{ title: "Bad date", type: "TODO", dueDate: "2026-02-31" }],
    }
    expect(backupImportSchema.safeParse(badDatePayload).success).toBe(false)
  })

  it("rejects duplicate sourceIds before they reach the database", () => {
    const result = backupImportSchema.safeParse({
      items: [
        {
          itemRef: "first",
          sourceId: "shared-source",
          title: "First",
          type: "HABIT",
        },
        {
          itemRef: "second",
          sourceId: "shared-source",
          title: "Second",
          type: "HABIT",
        },
      ],
    })

    expect(result.success).toBe(false)
  })

  it("accepts completion rates produced by the check-in domain", () => {
    const result = backupImportSchema.safeParse({
      items: [{ itemRef: "tiny-goal", title: "Tiny goal", type: "HABIT" }],
      checkIns: [
        {
          itemRef: "tiny-goal",
          date: "2026-10-20",
          status: "COMPLETED",
          actualAmount: 101,
          completionRate: 10_100,
        },
      ],
    })

    expect(result.success).toBe(true)
  })
})
