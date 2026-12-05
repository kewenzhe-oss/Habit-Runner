import { createItem, updateItem } from "@/lib/api/items"
import { db } from "@/lib/db"
import {
  LocalCheckInInput,
  MigrationMergeInput,
  MigrationOperation,
} from "@/lib/validations/migration"

export interface MigrationMergeResult {
  success: boolean
  mergedCount: number
  overwrittenCount: number
  skippedCount: number
  processedItemIds: string[]
}

interface MigrationContext {
  ownedItemIds: Set<string>
  categoryMap: Map<string, string>
}

interface CheckInBatchRow {
  userId: string
  itemId: string
  checkIn: LocalCheckInInput
}

async function preloadMigrationContext(
  userId: string,
  operations: MigrationOperation[]
): Promise<MigrationContext> {
  const overwriteIds = operations
    .filter((op) => op.action === "overwrite" && op.targetCloudItemId)
    .map((op) => op.targetCloudItemId!)

  const needsCategories = operations.some(
    (op) =>
      op.action !== "skip" &&
      op.itemData.customCategory &&
      !op.itemData.categoryId
  )

  const [ownedItems, categories] = await Promise.all([
    overwriteIds.length > 0
      ? db.item.findMany({
          where: { id: { in: overwriteIds }, userId },
          select: { id: true },
        })
      : Promise.resolve([]),
    needsCategories
      ? db.category.findMany({
          where: { userId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ])

  return {
    ownedItemIds: new Set(ownedItems.map((i) => i.id)),
    categoryMap: new Map(categories.map((c) => [c.name, c.id])),
  }
}

async function createCheckInsBatch(rows: CheckInBatchRow[]) {
  if (rows.length === 0) return

  await db.checkIn.createMany({
    data: rows.map(({ userId, itemId, checkIn }) => ({
      userId,
      itemId,
      date: checkIn.date,
      status: checkIn.status,
      plannedEnergy: checkIn.plannedEnergy ?? null,
      actualEnergy: checkIn.actualEnergy ?? null,
      actionText: checkIn.actionText ?? null,
      actualAmount: checkIn.actualAmount ?? null,
      notes: checkIn.notes ?? null,
    })),
    skipDuplicates: true,
  })
}

async function upsertCheckInsBatch(rows: CheckInBatchRow[]) {
  if (rows.length === 0) return

  await Promise.all(
    rows.map(({ userId, itemId, checkIn }) =>
      db.checkIn.upsert({
        where: {
          itemId_date: {
            itemId,
            date: checkIn.date,
          },
        },
        create: {
          userId,
          itemId,
          date: checkIn.date,
          status: checkIn.status,
          plannedEnergy: checkIn.plannedEnergy ?? null,
          actualEnergy: checkIn.actualEnergy ?? null,
          actionText: checkIn.actionText ?? null,
          actualAmount: checkIn.actualAmount ?? null,
          notes: checkIn.notes ?? null,
        },
        update: {
          status: checkIn.status,
          actualEnergy: checkIn.actualEnergy ?? undefined,
          actionText: checkIn.actionText ?? undefined,
          actualAmount: checkIn.actualAmount ?? undefined,
        },
      })
    )
  )
}

async function handleOverwriteOperation(
  userId: string,
  op: MigrationOperation,
  context: MigrationContext
): Promise<{ itemId: string; checkIns: CheckInBatchRow[] } | null> {
  if (
    !op.targetCloudItemId ||
    !context.ownedItemIds.has(op.targetCloudItemId)
  ) {
    return null
  }

  const updated = await updateItem(op.targetCloudItemId, userId, op.itemData)
  if (!updated) return null

  const itemId = op.targetCloudItemId
  return {
    itemId,
    checkIns: (op.checkIns || []).map((checkIn) => ({
      userId,
      itemId,
      checkIn,
    })),
  }
}

async function handleCreateOperation(
  userId: string,
  op: MigrationOperation,
  context: MigrationContext
): Promise<{ itemId: string; checkIns: CheckInBatchRow[] } | null> {
  const itemDataToCreate = { ...op.itemData }
  if (op.action === "keep_both" && op.customTitleSuffix) {
    itemDataToCreate.title = `${itemDataToCreate.title}${op.customTitleSuffix}`
  }

  if (itemDataToCreate.customCategory && !itemDataToCreate.categoryId) {
    const existingCatId = context.categoryMap.get(
      itemDataToCreate.customCategory
    )
    if (existingCatId) {
      itemDataToCreate.categoryId = existingCatId
    }
  }

  const created = await createItem(userId, itemDataToCreate)
  if (!created) return null

  return {
    itemId: created.id,
    checkIns: (op.checkIns || []).map((checkIn) => ({
      userId,
      itemId: created.id,
      checkIn,
    })),
  }
}

/**
 * Executes migration merge operations for the authenticated user using batched DB writes.
 */
export async function executeMigrationMerge(
  userId: string,
  input: MigrationMergeInput
): Promise<MigrationMergeResult> {
  const context = await preloadMigrationContext(userId, input.operations)

  let skippedCount = 0
  const overwriteOps: MigrationOperation[] = []
  const createOps: MigrationOperation[] = []

  for (const op of input.operations) {
    if (op.action === "skip") {
      skippedCount++
    } else if (op.action === "overwrite") {
      overwriteOps.push(op)
    } else {
      createOps.push(op)
    }
  }

  const [overwriteResults, createResults] = await Promise.all([
    Promise.all(
      overwriteOps.map(async (op) => {
        const res = await handleOverwriteOperation(userId, op, context)
        if (res) return { kind: "overwritten" as const, ...res }
        // Fallback to creating a new item if target cloud item was not owned/found
        const created = await handleCreateOperation(userId, op, context)
        return created ? { kind: "merged" as const, ...created } : null
      })
    ),
    Promise.all(
      createOps.map(async (op) => {
        const created = await handleCreateOperation(userId, op, context)
        return created ? { kind: "merged" as const, ...created } : null
      })
    ),
  ])

  let mergedCount = 0
  let overwrittenCount = 0
  const processedItemIds: string[] = []
  const checkInsToUpsert: CheckInBatchRow[] = []
  const checkInsToCreate: CheckInBatchRow[] = []

  for (const res of [...overwriteResults, ...createResults]) {
    if (!res) continue
    processedItemIds.push(res.itemId)
    if (res.kind === "overwritten") {
      overwrittenCount++
      checkInsToUpsert.push(...res.checkIns)
    } else {
      mergedCount++
      checkInsToCreate.push(...res.checkIns)
    }
  }

  await Promise.all([
    createCheckInsBatch(checkInsToCreate),
    upsertCheckInsBatch(checkInsToUpsert),
  ])

  return {
    success: true,
    mergedCount,
    overwrittenCount,
    skippedCount,
    processedItemIds,
  }
}
