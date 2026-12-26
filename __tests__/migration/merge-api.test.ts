import { createItem, updateItem } from "@/lib/api/items"
import { executeMigrationMerge } from "@/lib/api/migration"
import { db } from "@/lib/db"

jest.mock("@/lib/db", () => {
  const mockDb: any = {
    item: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    category: {
      findMany: jest.fn(),
    },
    checkIn: {
      createMany: jest.fn(),
      upsert: jest.fn(),
    },
  }
  mockDb.$transaction = jest.fn(async (fn: any) => fn(mockDb))
  return { db: mockDb }
})

jest.mock("@/lib/api/items", () => ({
  createItem: jest.fn(),
  updateItem: jest.fn(),
}))

describe("executeMigrationMerge", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(db.item.findMany as jest.Mock).mockResolvedValue([])
    ;(db.item.findUnique as jest.Mock).mockResolvedValue(null)
    ;(db.category.findMany as jest.Mock).mockResolvedValue([])
    ;(db.checkIn.createMany as jest.Mock).mockResolvedValue({ count: 0 })
    ;(db.checkIn.upsert as jest.Mock).mockResolvedValue({})
  })

  it("handles create, overwrite, keep_both, and skip operations with batched DB writes", async () => {
    const userId = "user_123"

    ;(createItem as jest.Mock).mockImplementation(async (_, input) => ({
      id: `created_${input.title}`,
      ...input,
    }))
    ;(db.item.findMany as jest.Mock).mockResolvedValue([
      {
        id: "cloud_item_1",
      },
    ])
    ;(db.category.findMany as jest.Mock).mockResolvedValue([
      {
        id: "cat_health",
        name: "健康",
      },
    ])
    ;(updateItem as jest.Mock).mockResolvedValue({
      id: "cloud_item_1",
      title: "更新后的习惯",
    })

    const input = {
      operations: [
        // 1. Create with customCategory resolution and checkIn
        {
          localId: "loc_1",
          action: "create" as const,
          itemData: {
            title: "早起晨练",
            type: "HABIT" as const,
            layer: "BODY" as const,
            customCategory: "健康",
            targetAmount: 30,
          },
          checkIns: [
            {
              date: "2026-08-28",
              status: "COMPLETED" as const,
            },
          ],
        },
        // 2. Keep Both
        {
          localId: "loc_2",
          action: "keep_both" as const,
          customTitleSuffix: " (本地导入)",
          itemData: {
            title: "同名习惯",
            type: "HABIT" as const,
            layer: "LIFE" as const,
          },
        },
        // 3. Overwrite with check-in upsert
        {
          localId: "loc_3",
          action: "overwrite" as const,
          targetCloudItemId: "cloud_item_1",
          itemData: {
            title: "已有习惯",
            type: "HABIT" as const,
            layer: "LIFE" as const,
            targetAmount: 45,
          },
          checkIns: [
            {
              date: "2026-08-29",
              status: "COMPLETED" as const,
              actualAmount: 45,
            },
          ],
        },
        // 4. Skip
        {
          localId: "loc_4",
          action: "skip" as const,
          itemData: {
            title: "跳过的事项",
            type: "HABIT" as const,
            layer: "LIFE" as const,
          },
        },
      ],
    }

    const result = await executeMigrationMerge(userId, input)

    expect(result.success).toBe(true)
    expect(result.mergedCount).toBe(2) // 1 create + 1 keep_both
    expect(result.overwrittenCount).toBe(1)
    expect(result.skippedCount).toBe(1)

    // Preload batched queries once
    expect(db.item.findMany).toHaveBeenCalledTimes(1)
    expect(db.item.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["cloud_item_1"] }, userId },
      select: { id: true },
    })
    expect(db.category.findMany).toHaveBeenCalledTimes(1)
    expect(db.category.findMany).toHaveBeenCalledWith({
      where: { userId },
      select: { id: true, name: true },
    })

    // Check create calls (with categoryId resolved from preloaded map)
    expect(createItem).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        title: "早起晨练",
        categoryId: "cat_health",
      }),
      db,
      "migration:loc_1"
    )
    expect(createItem).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({ title: "同名习惯 (本地导入)" }),
      db,
      "migration:loc_2"
    )

    // Check update calls
    expect(updateItem).toHaveBeenCalledWith(
      "cloud_item_1",
      userId,
      expect.objectContaining({ targetAmount: 45 }),
      db
    )

    // Check batched checkIn creation for created items
    expect(db.checkIn.createMany).toHaveBeenCalledTimes(1)
    expect(db.checkIn.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          userId,
          itemId: "created_早起晨练",
          date: "2026-08-28",
          status: "COMPLETED",
        }),
      ],
      skipDuplicates: true,
    })

    // Check checkIn upsert for overwritten items
    expect(db.checkIn.upsert).toHaveBeenCalledTimes(1)
    expect(db.checkIn.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          itemId_date: {
            itemId: "cloud_item_1",
            date: "2026-08-29",
          },
        },
      })
    )
  })

  it("reuses an existing migration sourceId when the same merge is retried", async () => {
    const userId = "user_123"
    ;(db.item.findUnique as jest.Mock).mockResolvedValue({
      id: "existing_migrated_item",
    })

    const result = await executeMigrationMerge(userId, {
      operations: [
        {
          localId: "stable_local_id",
          action: "create",
          itemData: {
            title: "阅读",
            type: "HABIT",
            layer: "LIFE",
          },
          checkIns: [
            {
              date: "2026-08-28",
              status: "COMPLETED",
            },
          ],
        },
      ],
    })

    expect(result.processedItemIds).toEqual(["existing_migrated_item"])
    expect(result.mergedCount).toBe(1)
    expect(createItem).not.toHaveBeenCalled()
    expect(db.checkIn.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          itemId: "existing_migrated_item",
          date: "2026-08-28",
        }),
      ],
      skipDuplicates: true,
    })
  })
})
