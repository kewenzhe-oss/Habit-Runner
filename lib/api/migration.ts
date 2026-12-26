import { Prisma } from "@prisma/client"

import { createItem, updateItem } from "@/lib/api/items"
import { db } from "@/lib/db"
import {
  LocalCheckInInput,
  MigrationMergeInput,
  MigrationOperation,
} from "@/lib/validations/migration"

const ITEM_OP_CHUNK_SIZE = 5
const CHECKIN_UPSERT_CHUNK_SIZE = 25
const CHECKIN_CREATE_CHUNK_SIZE = 1_000

type DbClient = Prisma.TransactionClient | typeof db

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
  tx: DbClient,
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
      ? tx.item.findMany({
          where: { id: { in: overwriteIds }, userId },
          select: { id: true },
        })
      : Promise.resolve([]),
    needsCategories
      ? tx.category.findMany({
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

async function createCheckInsBatch(tx: DbClient, rows: CheckInBatchRow[]) {
  if (rows.length === 0) return

  for (let i = 0; i < rows.length; i += CHECKIN_CREATE_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHECKIN_CREATE_CHUNK_SIZE)
    await tx.checkIn.createMany({
      data: chunk.map(({ userId, itemId, checkIn }) => ({
        userId,
        itemId,
        date: checkIn.date,
        version: 1,
        status: checkIn.status,
        plannedEnergy: checkIn.plannedEnergy ?? null,
        actualEnergy: checkIn.actualEnergy ?? null,
        actionText: checkIn.actionText ?? null,
        actualAmount: checkIn.actualAmount ?? null,
        completionRate: checkIn.completionRate ?? null,
        restReasonTag: checkIn.restReasonTag ?? null,
        notes: checkIn.notes ?? null,
        nextIntent: checkIn.nextIntent ?? null,
      })),
      skipDuplicates: true,
    })
  }
}

async function upsertCheckInsBatch(tx: DbClient, rows: CheckInBatchRow[]) {
  if (rows.length === 0) return

  for (let i = 0; i < rows.length; i += CHECKIN_UPSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHECKIN_UPSERT_CHUNK_SIZE)
    await Promise.all(
      chunk.map(({ userId, itemId, checkIn }) =>
        tx.checkIn.upsert({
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
            version: 1,
            status: checkIn.status,
            plannedEnergy: checkIn.plannedEnergy ?? null,
            actualEnergy: checkIn.actualEnergy ?? null,
            actionText: checkIn.actionText ?? null,
            actualAmount: checkIn.actualAmount ?? null,
            completionRate: checkIn.completionRate ?? null,
            restReasonTag: checkIn.restReasonTag ?? null,
            notes: checkIn.notes ?? null,
            nextIntent: checkIn.nextIntent ?? null,
          },
          update: {
            version: { increment: 1 },
            status: checkIn.status,
            plannedEnergy: checkIn.plannedEnergy ?? null,
            actualEnergy: checkIn.actualEnergy ?? null,
            actionText: checkIn.actionText ?? null,
            actualAmount: checkIn.actualAmount ?? null,
            completionRate: checkIn.completionRate ?? null,
            restReasonTag: checkIn.restReasonTag ?? null,
            notes: checkIn.notes ?? null,
            nextIntent: checkIn.nextIntent ?? null,
          },
        })
      )
    )
  }
}

async function handleOverwriteOperation(
  tx: DbClient,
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

  const updated = await updateItem(
    op.targetCloudItemId,
    userId,
    op.itemData,
    tx
  )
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
  tx: DbClient,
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

  const sourceId = op.localId ? `migration:${op.localId}` : null
  if (sourceId) {
    const existing = await tx.item.findUnique({
      where: { userId_sourceId: { userId, sourceId } },
      select: { id: true },
    })
    if (existing) {
      return {
        itemId: existing.id,
        checkIns: (op.checkIns || []).map((checkIn) => ({
          userId,
          itemId: existing.id,
          checkIn,
        })),
      }
    }
  }

  const created = await createItem(userId, itemDataToCreate, tx, sourceId)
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

async function processInChunks<T, R>(
  items: T[],
  chunkSize: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = []
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize)
    const batch = await Promise.all(chunk.map(worker))
    results.push(...batch)
  }
  return results
}

/**
 * Executes migration merge operations for the authenticated user using bounded, transactional DB writes.
 */
export async function executeMigrationMerge(
  userId: string,
  input: MigrationMergeInput
): Promise<MigrationMergeResult> {
  return db.$transaction(
    async (tx) => {
      const context = await preloadMigrationContext(
        tx,
        userId,
        input.operations
      )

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

      const overwriteResults = await processInChunks(
        overwriteOps,
        ITEM_OP_CHUNK_SIZE,
        async (op) => {
          const res = await handleOverwriteOperation(tx, userId, op, context)
          if (res) return { kind: "overwritten" as const, ...res }
          const created = await handleCreateOperation(tx, userId, op, context)
          return created ? { kind: "merged" as const, ...created } : null
        }
      )

      const createResults = await processInChunks(
        createOps,
        ITEM_OP_CHUNK_SIZE,
        async (op) => {
          const created = await handleCreateOperation(tx, userId, op, context)
          return created ? { kind: "merged" as const, ...created } : null
        }
      )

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

      await createCheckInsBatch(tx, checkInsToCreate)
      await upsertCheckInsBatch(tx, checkInsToUpsert)

      return {
        success: true,
        mergedCount,
        overwrittenCount,
        skippedCount,
        processedItemIds,
      }
    },
    { timeout: 30_000 }
  )
}
