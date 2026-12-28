import {
  CheckInStatus,
  EnergyLevel,
  ItemPriority,
  ItemStatus,
  ItemType,
  Layer,
  Prisma,
} from "@prisma/client"

import { db } from "@/lib/db"
import { BACKUP_LIMITS } from "@/lib/validations/data-sync"

const ITEM_CREATE_CHUNK_SIZE = 50
const BULK_INSERT_CHUNK_SIZE = 2000

export interface UserBackupData {
  version: "1.0" | "1.1"
  exportedAt: string
  userEmail: string
  categories: Array<{
    name: string
    colorCode?: string | null
    icon?: string | null
    sortOrder?: number
  }>
  items: Array<{
    itemRef?: string
    sourceId?: string | null
    title: string
    whyPrompt?: string | null
    type: ItemType
    layer?: Layer
    customCategory?: string | null
    status?: ItemStatus
    priority?: ItemPriority
    unitType?: string | null
    targetAmount?: number | null
    unitLabel?: string | null
    frequencyDays?: string | null
    targetPerWeek?: number | null
    dueDate?: string | null
    triggerCue?: string | null
    quitContext?: string | null
    highRiskWindow?: string | null
    todoRecurrence?: string | null
    sortOrder?: number
    colorCode?: string | null
    createdAt?: string
    updatedAt?: string
    archivedAt?: string | null
    actionPresets?: Array<{
      energyLevel: EnergyLevel
      actionText: string
      description?: string | null
    }>
    toolLinks?: Array<{
      title: string
      url: string
      energyLevel?: EnergyLevel | null
      description?: string | null
      sortOrder?: number
    }>
  }>
  checkIns: Array<{
    itemRef?: string
    itemTitle?: string
    itemType?: ItemType
    date: string
    status: CheckInStatus
    plannedEnergy?: EnergyLevel | null
    actualEnergy?: EnergyLevel | null
    actionText?: string | null
    actualAmount?: number | null
    completionRate?: number | null
    restReasonTag?: string | null
    notes?: string | null
    nextIntent?: string | null
    createdAt?: string
    updatedAt?: string
  }>
  dailyEnergyStates: Array<{
    date: string
    energyLevel: EnergyLevel
    note?: string | null
  }>
}

type DbClient = Prisma.TransactionClient | typeof db

export class BackupTooLargeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "BackupTooLargeError"
  }
}

export class BackupImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "BackupImportError"
  }
}

export async function exportUserData(userId: string): Promise<UserBackupData> {
  const [itemCount, checkInCount, categoryCount, dailyEnergyCount] =
    await Promise.all([
      db.item.count({ where: { userId } }),
      db.checkIn.count({ where: { userId } }),
      db.category.count({ where: { userId } }),
      db.dailyEnergyState.count({ where: { userId } }),
    ])
  if (
    itemCount > BACKUP_LIMITS.items ||
    checkInCount > BACKUP_LIMITS.checkIns ||
    categoryCount > BACKUP_LIMITS.categories ||
    dailyEnergyCount > BACKUP_LIMITS.dailyEnergyStates
  ) {
    throw new BackupTooLargeError(
      "Backup exceeds the supported item or history limit"
    )
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    include: {
      categories: true,
      items: {
        include: {
          actionPresets: true,
          toolLinks: true,
        },
      },
      checkIns: {
        include: {
          item: {
            select: { title: true, type: true },
          },
        },
      },
      dailyEnergyStates: true,
    },
  })

  if (!user) {
    throw new Error("User not found")
  }

  const itemRefById = new Map(
    user.items.map((item) => [item.id, item.sourceId || item.id])
  )

  const backup: UserBackupData = {
    version: "1.1",
    exportedAt: new Date().toISOString(),
    userEmail: user.email || "",
    categories: user.categories.map((c) => ({
      name: c.name,
      colorCode: c.colorCode,
      icon: c.icon,
      sortOrder: c.sortOrder,
    })),
    items: user.items.map((i) => ({
      itemRef: itemRefById.get(i.id),
      sourceId: i.sourceId,
      title: i.title,
      whyPrompt: i.whyPrompt,
      type: i.type,
      layer: i.layer,
      customCategory: i.customCategory,
      status: i.status,
      priority: i.priority,
      unitType: i.unitType,
      targetAmount: i.targetAmount,
      unitLabel: i.unitLabel,
      frequencyDays: i.frequencyDays,
      targetPerWeek: i.targetPerWeek,
      dueDate: i.dueDate,
      triggerCue: i.triggerCue,
      quitContext: i.quitContext,
      highRiskWindow: i.highRiskWindow,
      todoRecurrence: i.todoRecurrence,
      sortOrder: i.sortOrder,
      colorCode: i.colorCode,
      createdAt: i.createdAt.toISOString(),
      updatedAt: i.updatedAt.toISOString(),
      archivedAt: i.archivedAt?.toISOString() ?? null,
      actionPresets: i.actionPresets.map((ap) => ({
        energyLevel: ap.energyLevel,
        actionText: ap.actionText,
        description: ap.description,
      })),
      toolLinks: i.toolLinks.map((tl) => ({
        title: tl.title,
        url: tl.url,
        energyLevel: tl.energyLevel,
        description: tl.description,
        sortOrder: tl.sortOrder,
      })),
    })),
    checkIns: user.checkIns.map((ci) => ({
      itemRef: itemRefById.get(ci.itemId),
      itemTitle: ci.item.title,
      itemType: ci.item.type,
      date: ci.date,
      status: ci.status,
      plannedEnergy: ci.plannedEnergy,
      actualEnergy: ci.actualEnergy,
      actionText: ci.actionText,
      actualAmount: ci.actualAmount,
      completionRate: ci.completionRate,
      restReasonTag: ci.restReasonTag,
      notes: ci.notes,
      nextIntent: ci.nextIntent,
      createdAt: ci.createdAt.toISOString(),
      updatedAt: ci.updatedAt.toISOString(),
    })),
    dailyEnergyStates: user.dailyEnergyStates.map((de) => ({
      date: de.date,
      energyLevel: de.energyLevel,
      note: de.note,
    })),
  }

  if (Buffer.byteLength(JSON.stringify(backup), "utf8") > BACKUP_LIMITS.bytes) {
    throw new BackupTooLargeError(
      "Backup exceeds the supported download size. Export a smaller date range before retrying."
    )
  }

  return backup
}

async function importCategories(
  tx: DbClient,
  userId: string,
  categories: UserBackupData["categories"]
): Promise<Map<string, string>> {
  const existingCategories = await tx.category.findMany({
    where: { userId },
    select: { id: true, name: true },
  })
  const categoryMap = new Map<string, string>(
    existingCategories
      .filter((c): c is { id: string; name: string } => Boolean(c.id))
      .map((c) => [c.name, c.id])
  )

  if (!categories.length) return categoryMap

  const existingNames = new Set(existingCategories.map((c) => c.name))
  const seenNewNames = new Set<string>()
  const missingCategories = categories.filter((cat) => {
    if (existingNames.has(cat.name) || seenNewNames.has(cat.name)) return false
    seenNewNames.add(cat.name)
    return true
  })

  if (missingCategories.length === 0) return categoryMap

  await tx.category.createMany({
    data: missingCategories.map((cat) => ({
      userId,
      name: cat.name,
      colorCode: cat.colorCode,
      icon: cat.icon,
      sortOrder: cat.sortOrder ?? 0,
    })),
    skipDuplicates: true,
  })

  const refreshedCategories = await tx.category.findMany({
    where: { userId },
    select: { id: true, name: true },
  })
  for (const cat of refreshedCategories) {
    if (cat.id) {
      categoryMap.set(cat.name, cat.id)
    }
  }

  return categoryMap
}

class UniqueLookup {
  private readonly values = new Map<string, string>()
  private readonly ambiguous = new Set<string>()

  add(key: string, value: string) {
    if (this.ambiguous.has(key)) return
    const existing = this.values.get(key)
    if (existing && existing !== value) {
      this.values.delete(key)
      this.ambiguous.add(key)
      return
    }
    this.values.set(key, value)
  }

  get(key: string): string | undefined {
    return this.ambiguous.has(key) ? undefined : this.values.get(key)
  }
}

type ExistingBackupItem = {
  id: string
  title: string
  type: ItemType
  sourceId: string | null
}

function getBackupSourceId(item: UserBackupData["items"][number]) {
  return item.sourceId || (item.itemRef ? `backup:${item.itemRef}` : null)
}

function matchBackupItems(
  existingItems: ExistingBackupItem[],
  items: UserBackupData["items"]
) {
  const existingById = new Map(existingItems.map((item) => [item.id, item.id]))
  const existingBySourceId = new Map(
    existingItems.flatMap((item) =>
      item.sourceId ? [[item.sourceId, item.id] as const] : []
    )
  )
  const typedItemLookup = new UniqueLookup()
  const titleLookup = new UniqueLookup()
  for (const item of existingItems) {
    typedItemLookup.add(`${item.type}::${item.title}`, item.id)
    titleLookup.add(item.title, item.id)
  }

  const itemRefMap = new Map<string, string>()
  const itemsToCreate: Array<{
    input: UserBackupData["items"][number]
    sourceId: string | null
  }> = []

  const newSourceIds = new Set<string>()
  for (const item of items) {
    const sourceId = getBackupSourceId(item)
    const stableMatch =
      (item.sourceId ? existingBySourceId.get(item.sourceId) : undefined) ||
      (item.itemRef ? existingById.get(item.itemRef) : undefined) ||
      (sourceId ? existingBySourceId.get(sourceId) : undefined)
    const legacyMatch =
      !item.itemRef && !item.sourceId
        ? typedItemLookup.get(`${item.type}::${item.title}`)
        : undefined
    const matchedId = stableMatch || legacyMatch

    if (matchedId) {
      if (item.itemRef) itemRefMap.set(item.itemRef, matchedId)
      continue
    }

    if (sourceId) {
      if (newSourceIds.has(sourceId)) {
        throw new BackupImportError(
          "Backup items share the same source identity"
        )
      }
      newSourceIds.add(sourceId)
    }
    itemsToCreate.push({ input: item, sourceId })
  }

  return { itemsToCreate, itemRefMap, typedItemLookup, titleLookup }
}

type BackupItemLookup = Omit<
  ReturnType<typeof matchBackupItems>,
  "itemsToCreate"
>

function indexNewBackupItem(
  item: UserBackupData["items"][number],
  id: string,
  { itemRefMap, typedItemLookup, titleLookup }: BackupItemLookup
) {
  if (item.itemRef) itemRefMap.set(item.itemRef, id)
  typedItemLookup.add(`${item.type}::${item.title}`, id)
  titleLookup.add(item.title, id)
}

function readBackupItems(tx: DbClient, userId: string) {
  return tx.item.findMany({
    where: { userId },
    select: { id: true, title: true, type: true, sourceId: true },
  })
}

async function importItems(
  tx: DbClient,
  userId: string,
  items: UserBackupData["items"],
  categoryMap: Map<string, string>
) {
  const { itemsToCreate, ...lookup } = matchBackupItems(
    await readBackupItems(tx, userId),
    items
  )

  const createdItems: Array<{ id: string; title: string; type: ItemType }> = []
  for (let i = 0; i < itemsToCreate.length; i += ITEM_CREATE_CHUNK_SIZE) {
    const chunk = itemsToCreate.slice(i, i + ITEM_CREATE_CHUNK_SIZE)
    const batchCreated = await Promise.all(
      chunk.map(({ input: item, sourceId }) => {
        const resolvedCategoryId = item.customCategory
          ? categoryMap.get(item.customCategory) ?? null
          : null

        return tx.item.create({
          data: {
            userId,
            sourceId,
            categoryId: resolvedCategoryId,
            title: item.title,
            whyPrompt: item.whyPrompt,
            type: item.type,
            layer: item.layer || "LIFE",
            customCategory: item.customCategory,
            status: item.status || "ACTIVE",
            priority: item.priority ?? "NORMAL",
            unitType: item.unitType,
            targetAmount: item.targetAmount,
            unitLabel: item.unitLabel,
            frequencyDays: item.frequencyDays,
            targetPerWeek: item.targetPerWeek,
            dueDate: item.dueDate,
            triggerCue: item.triggerCue,
            quitContext: item.quitContext,
            highRiskWindow: item.highRiskWindow,
            todoRecurrence: item.todoRecurrence,
            sortOrder: item.sortOrder ?? 0,
            colorCode: item.colorCode,
            createdAt: item.createdAt ? new Date(item.createdAt) : undefined,
            updatedAt: item.updatedAt ? new Date(item.updatedAt) : undefined,
            archivedAt: item.archivedAt ? new Date(item.archivedAt) : undefined,
            actionPresets: {
              create: (item.actionPresets || []).map((ap) => ({
                energyLevel: ap.energyLevel,
                actionText: ap.actionText,
                description: ap.description,
              })),
            },
            toolLinks: {
              create: (item.toolLinks || []).map((tl) => ({
                title: tl.title,
                url: tl.url,
                energyLevel:
                  tl.energyLevel && (tl.energyLevel as string) !== "ANY"
                    ? tl.energyLevel
                    : null,
                description: tl.description,
                sortOrder: tl.sortOrder ?? 0,
              })),
            },
          },
          select: { id: true, title: true, type: true },
        })
      })
    )
    createdItems.push(...batchCreated)
  }

  createdItems.forEach((created, index) => {
    indexNewBackupItem(itemsToCreate[index].input, created.id, lookup)
  })

  return { ...lookup, itemsImported: createdItems.length }
}

function resolveBackupCheckIns(
  userId: string,
  checkIns: UserBackupData["checkIns"],
  { itemRefMap, typedItemLookup, titleLookup }: BackupItemLookup
) {
  const rows: Prisma.CheckInCreateManyInput[] = []
  const unresolved: string[] = []
  for (const checkIn of checkIns) {
    const targetItemId = checkIn.itemRef
      ? itemRefMap.get(checkIn.itemRef)
      : checkIn.itemType && checkIn.itemTitle
        ? typedItemLookup.get(`${checkIn.itemType}::${checkIn.itemTitle}`)
        : checkIn.itemTitle
          ? titleLookup.get(checkIn.itemTitle)
          : undefined
    if (!targetItemId) {
      unresolved.push(checkIn.itemRef || checkIn.itemTitle || "(unknown item)")
      continue
    }
    rows.push({
      userId,
      itemId: targetItemId,
      date: checkIn.date,
      status: checkIn.status,
      plannedEnergy: checkIn.plannedEnergy,
      actualEnergy: checkIn.actualEnergy,
      actionText: checkIn.actionText,
      actualAmount: checkIn.actualAmount,
      completionRate: checkIn.completionRate,
      restReasonTag: checkIn.restReasonTag,
      notes: checkIn.notes,
      nextIntent: checkIn.nextIntent,
      createdAt: checkIn.createdAt ? new Date(checkIn.createdAt) : undefined,
      updatedAt: checkIn.updatedAt ? new Date(checkIn.updatedAt) : undefined,
    })
  }

  if (unresolved.length > 0) {
    throw new BackupImportError(
      `Check-ins could not be matched to a unique item: ${unresolved
        .slice(0, 5)
        .join(", ")}`
    )
  }

  return rows
}

async function importCheckIns(
  tx: DbClient,
  rows: Prisma.CheckInCreateManyInput[]
) {
  if (rows.length === 0) return 0

  let totalInserted = 0
  for (let i = 0; i < rows.length; i += BULK_INSERT_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + BULK_INSERT_CHUNK_SIZE)
    const result = await tx.checkIn.createMany({
      data: chunk,
      skipDuplicates: true,
    })
    totalInserted += result.count
  }
  return totalInserted
}

async function importDailyEnergyStates(
  tx: DbClient,
  userId: string,
  dailyEnergyStates: UserBackupData["dailyEnergyStates"]
) {
  if (!dailyEnergyStates.length) return

  for (let i = 0; i < dailyEnergyStates.length; i += BULK_INSERT_CHUNK_SIZE) {
    const chunk = dailyEnergyStates.slice(i, i + BULK_INSERT_CHUNK_SIZE)
    await tx.dailyEnergyState.createMany({
      data: chunk.map((energy) => ({
        userId,
        date: energy.date,
        energyLevel: energy.energyLevel,
        note: energy.note,
      })),
      skipDuplicates: true,
    })
  }
}

export interface BackupImportPreview {
  itemsAdded: number
  itemsMatched: number
  checkInsAdded: number
  checkInsSkipped: number
}

export async function previewUserDataImport(
  userId: string,
  backup: UserBackupData
): Promise<BackupImportPreview> {
  return db.$transaction(
    async (tx) => {
      const items = backup.items ?? []
      const existingItems = await readBackupItems(tx, userId)
      const { itemsToCreate, ...lookup } = matchBackupItems(
        existingItems,
        items
      )
      const existingIds = new Set(existingItems.map(({ id }) => id))
      let previewId = 0
      for (const { input } of itemsToCreate) {
        while (existingIds.has(`preview:${previewId}`)) previewId++
        indexNewBackupItem(input, `preview:${previewId++}`, lookup)
      }

      const rows = resolveBackupCheckIns(userId, backup.checkIns ?? [], lookup)
      const existingTargetIds = new Set<string>()
      let firstDate: string | undefined
      let lastDate: string | undefined
      for (const { itemId, date } of rows) {
        if (!existingIds.has(itemId)) continue
        existingTargetIds.add(itemId)
        if (!firstDate || date < firstDate) firstDate = date
        if (!lastDate || date > lastDate) lastDate = date
      }
      const existingCheckIns = existingTargetIds.size
        ? await tx.checkIn.findMany({
            where: {
              userId,
              itemId: { in: Array.from(existingTargetIds) },
              date: { gte: firstDate, lte: lastDate },
            },
            select: { itemId: true, date: true },
          })
        : []
      const seen = new Set(
        existingCheckIns.map(({ itemId, date }) => `${itemId}:${date}`)
      )
      let checkInsAdded = 0
      for (const { itemId, date } of rows) {
        const key = `${itemId}:${date}`
        if (seen.has(key)) continue
        seen.add(key)
        checkInsAdded++
      }
      return {
        itemsAdded: itemsToCreate.length,
        itemsMatched: items.length - itemsToCreate.length,
        checkInsAdded,
        checkInsSkipped: rows.length - checkInsAdded,
      }
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
  )
}

export async function importUserData(
  userId: string,
  backup: UserBackupData
): Promise<{ itemsImported: number; checkInsImported: number }> {
  return db.$transaction(
    async (tx) => {
      const categoryMap = await importCategories(
        tx,
        userId,
        backup.categories || []
      )

      const { itemsImported, ...lookup } = await importItems(
        tx,
        userId,
        backup.items || [],
        categoryMap
      )

      const rows = resolveBackupCheckIns(userId, backup.checkIns || [], lookup)
      const checkInsImported = await importCheckIns(tx, rows)
      await importDailyEnergyStates(tx, userId, backup.dailyEnergyStates || [])

      return { itemsImported, checkInsImported }
    },
    { maxWait: 10_000, timeout: 60_000 }
  )
}
