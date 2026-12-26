import { cache } from "react"
import {
  EnergyLevel,
  ItemStatus,
  ItemType,
  ItemWithDetails,
  Layer,
} from "@/types"
import { Prisma } from "@prisma/client"
import { z } from "zod"

import { db } from "@/lib/db"
import { itemCreateSchema, itemUpdateSchema } from "@/lib/validations/item"

export class CategoryNotFoundError extends Error {
  constructor(message = "Category not found or unauthorized") {
    super(message)
    this.name = "CategoryNotFoundError"
  }
}

type DbClient = Prisma.TransactionClient | typeof db

export async function getUserItems(
  userId: string,
  options?: {
    type?: ItemType | ItemType[]
    layer?: Layer
    status?: ItemStatus | ItemStatus[]
    includeCheckInCount?: boolean
    includeActionPresets?: boolean
    includeToolLinks?: boolean
    completedTodoRange?: { from: string; to: string }
  }
): Promise<ItemWithDetails[]> {
  const where: Prisma.ItemWhereInput = {
    userId,
  }

  if (options?.type) {
    where.type = Array.isArray(options.type)
      ? { in: options.type }
      : options.type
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

  if (options?.completedTodoRange) {
    where.AND = [
      {
        OR: [
          { type: { not: "TODO" } },
          { status: "ACTIVE" },
          {
            type: "TODO",
            status: "COMPLETED",
            checkIns: {
              some: {
                status: "COMPLETED",
                date: {
                  gte: options.completedTodoRange.from,
                  lte: options.completedTodoRange.to,
                },
              },
            },
          },
        ],
      },
    ]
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
        take: 120,
      },
      _count: {
        select: { checkIns: true },
      },
    },
  })

  return item as ItemWithDetails | null
})

export async function createItem(
  userId: string,
  input: z.infer<typeof itemCreateSchema>,
  client: DbClient = db,
  sourceId?: string | null
) {
  const { actionPresets, toolLinks, ...itemData } = input

  if (itemData.categoryId) {
    const category = await client.category.findFirst({
      where: { id: itemData.categoryId, userId },
    })
    if (!category) throw new CategoryNotFoundError()
    itemData.customCategory = category.name
  }

  return await client.item.create({
    data: {
      ...itemData,
      ...(sourceId !== undefined ? { sourceId } : {}),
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
                  ? (tool.energyLevel as EnergyLevel)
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
  input: z.infer<typeof itemUpdateSchema>,
  client?: DbClient
) {
  if (client) {
    return updateItemWithClient(client, itemId, userId, input)
  }

  return db.$transaction((tx) =>
    updateItemWithClient(tx, itemId, userId, input)
  )
}

async function updateItemWithClient(
  client: DbClient,
  itemId: string,
  userId: string,
  input: z.infer<typeof itemUpdateSchema>
) {
  const { actionPresets, toolLinks, ...itemData } = input

  const existing = await client.item.findFirst({
    where: { id: itemId, userId },
  })

  if (!existing) {
    return null
  }

  if (itemData.categoryId) {
    const category = await client.category.findFirst({
      where: { id: itemData.categoryId, userId },
    })
    if (!category) throw new CategoryNotFoundError()
    itemData.customCategory = category.name
  }

  await client.item.update({
    where: { id: itemId },
    data: {
      ...itemData,
      updatedAt: new Date(),
    },
  })

  if (actionPresets !== undefined) {
    await client.energyActionPreset.deleteMany({
      where: { itemId },
    })

    if (actionPresets.length > 0) {
      await client.energyActionPreset.createMany({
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
    await client.toolLink.deleteMany({
      where: { itemId },
    })

    if (toolLinks.length > 0) {
      await client.toolLink.createMany({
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

  const updatedItem = await client.item.findFirst({
    where: { id: itemId, userId },
    include: {
      category: true,
      actionPresets: true,
      toolLinks: {
        orderBy: { sortOrder: "asc" },
      },
      checkIns: {
        orderBy: { date: "desc" },
        take: 120,
      },
      _count: {
        select: { checkIns: true },
      },
    },
  })

  return updatedItem as ItemWithDetails | null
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
