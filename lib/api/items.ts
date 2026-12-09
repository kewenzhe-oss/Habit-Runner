import { cache } from "react"
import { ItemStatus, ItemType, ItemWithDetails, Layer } from "@/types"
import { z } from "zod"

import { db } from "@/lib/db"
import { itemCreateSchema, itemUpdateSchema } from "@/lib/validations/item"

export class CategoryNotFoundError extends Error {
  constructor(message = "Category not found or unauthorized") {
    super(message)
    this.name = "CategoryNotFoundError"
  }
}

export async function getUserItems(
  userId: string,
  options?: {
    type?: ItemType
    layer?: Layer
    status?: ItemStatus | ItemStatus[]
    includeCheckInCount?: boolean
    includeActionPresets?: boolean
    includeToolLinks?: boolean
  }
): Promise<ItemWithDetails[]> {
  const where: any = {
    userId,
  }

  if (options?.type) {
    where.type = options.type
  }

  if (options?.layer) {
    where.layer = options.layer
  }

  if (options?.status) {
    where.status = Array.isArray(options.status)
      ? { in: options.status }
      : options.status
  } else {
    // Default to active items unless specified
    where.status = { not: "ARCHIVED" }
  }

  const items = await db.item.findMany({
    where,
    include: {
      category: true,
      ...(options?.includeActionPresets !== false
        ? { actionPresets: true }
        : {}),
      ...(options?.includeToolLinks !== false
        ? {
            toolLinks: {
              orderBy: { sortOrder: "asc" },
            },
          }
        : {}),
      _count:
        options?.includeCheckInCount === false
          ? undefined
          : {
              select: { checkIns: true },
            },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  })

  return items as ItemWithDetails[]
}

export const getUserItemById = cache(async function getUserItemById(
  itemId: string,
  userId: string
): Promise<ItemWithDetails | null> {
  const item = await db.item.findFirst({
    where: {
      id: itemId,
      userId,
    },
    include: {
      category: true,
      actionPresets: true,
      toolLinks: {
        orderBy: { sortOrder: "asc" },
      },
      checkIns: {
        orderBy: { date: "desc" },
        take: 365,
      },
    },
  })

  return item as ItemWithDetails | null
})

export async function createItem(
  userId: string,
  input: z.infer<typeof itemCreateSchema>
) {
  const { actionPresets, toolLinks, ...itemData } = input

  if (itemData.categoryId) {
    const category = await db.category.findFirst({
      where: { id: itemData.categoryId, userId },
    })
    if (!category) throw new CategoryNotFoundError()
    itemData.customCategory = category.name
  }

  return await db.item.create({
    data: {
      ...itemData,
      layer: itemData.layer ?? "LIFE",
      userId,
      actionPresets: actionPresets?.length
        ? {
            create: actionPresets.map((preset) => ({
              energyLevel: preset.energyLevel,
              actionText: preset.actionText,
              description: preset.description,
            })),
          }
        : undefined,
      toolLinks: toolLinks?.length
        ? {
            create: toolLinks.map((tool, idx) => ({
              title: tool.title,
              url: tool.url,
              energyLevel:
                tool.energyLevel && tool.energyLevel !== "ANY"
                  ? (tool.energyLevel as any)
                  : null,
              description: tool.description,
              sortOrder: idx,
            })),
          }
        : undefined,
    },
    include: {
      actionPresets: true,
      toolLinks: true,
    },
  })
}

export async function updateItem(
  itemId: string,
  userId: string,
  input: z.infer<typeof itemUpdateSchema>
) {
  const { actionPresets, toolLinks, ...itemData } = input

  return db.$transaction(async (tx) => {
    const existing = await tx.item.findFirst({
      where: { id: itemId, userId },
    })

    if (!existing) {
      return null
    }

    if (itemData.categoryId) {
      const category = await tx.category.findFirst({
        where: { id: itemData.categoryId, userId },
      })
      if (!category) throw new CategoryNotFoundError()
      itemData.customCategory = category.name
    }

    await tx.item.update({
      where: { id: itemId },
      data: {
        ...itemData,
        updatedAt: new Date(),
      },
    })

    if (actionPresets !== undefined) {
      await tx.energyActionPreset.deleteMany({
        where: { itemId },
      })

      if (actionPresets.length > 0) {
        await tx.energyActionPreset.createMany({
          data: actionPresets.map((preset) => ({
            itemId,
            energyLevel: preset.energyLevel,
            actionText: preset.actionText,
            description: preset.description,
          })),
        })
      }
    }

    if (toolLinks !== undefined) {
      await tx.toolLink.deleteMany({
        where: { itemId },
      })

      if (toolLinks.length > 0) {
        await tx.toolLink.createMany({
          data: toolLinks.map((tool, idx) => ({
            itemId,
            title: tool.title,
            url: tool.url,
            energyLevel:
              tool.energyLevel && tool.energyLevel !== "ANY"
                ? (tool.energyLevel as any)
                : null,
            description: tool.description,
            sortOrder: idx,
          })),
        })
      }
    }

    const updatedItem = await tx.item.findFirst({
      where: { id: itemId, userId },
      include: {
        category: true,
        actionPresets: true,
        toolLinks: {
          orderBy: { sortOrder: "asc" },
        },
        checkIns: {
          orderBy: { date: "desc" },
          take: 365,
        },
      },
    })

    return updatedItem as ItemWithDetails | null
  })
}

export async function archiveOrDeleteItem(
  itemId: string,
  userId: string,
  mode: "archive" | "delete" = "archive"
) {
  const existing = await db.item.findFirst({
    where: { id: itemId, userId },
  })

  if (!existing) {
    return false
  }

  if (mode === "delete") {
    await db.item.delete({
      where: { id: itemId },
    })
  } else {
    await db.item.update({
      where: { id: itemId },
      data: {
        status: "ARCHIVED",
        archivedAt: new Date(),
      },
    })
  }

  return true
}
