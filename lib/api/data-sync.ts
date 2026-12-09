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

const ITEM_CREATE_CHUNK_SIZE = 10
const BULK_INSERT_CHUNK_SIZE = 1000

export interface UserBackupData {
  version: "1.0"
  exportedAt: string
  userEmail: string
  categories: Array<{
    name: string
    colorCode?: string | null
    icon?: string | null
    sortOrder?: number
  }>
  items: Array<{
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
    itemTitle: string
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
  }>
  dailyEnergyStates: Array<{
    date: string
    energyLevel: EnergyLevel
    note?: string | null
  }>
}

type DbClient = Prisma.TransactionClient | typeof db

export async function exportUserData(userId: string): Promise<UserBackupData> {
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

  return {
    version: "1.0",
    exportedAt: new Date().toISOString(),
    userEmail: user.email || "",
    categories: user.categories.map((c) => ({
      name: c.name,
      colorCode: c.colorCode,
      icon: c.icon,
      sortOrder: c.sortOrder,
    })),
    items: user.items.map((i) => ({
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
    })),
    dailyEnergyStates: user.dailyEnergyStates.map((de) => ({
      date: de.date,
      energyLevel: de.energyLevel,
      note: de.note,
    })),
  }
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

async function importItems(
  tx: DbClient,
  userId: string,
  items: UserBackupData["items"],
  categoryMap: Map<string, string>
): Promise<{
  typedItemIdMap: Map<string, string>
  titleFallbackMap: Map<string, string>
  itemsImported: number
}> {
  const existingItems = await tx.item.findMany({
    where: { userId },
    select: { id: true, title: true, type: true },
  })
  const existingMap = new Map(
    existingItems.map((i) => [`${i.type}::${i.title}`, i.id])
  )
  const typedItemIdMap = new Map<string, string>()
  const titleFallbackMap = new Map<string, string>()
  const itemsToCreate: UserBackupData["items"] = []

  for (const item of items) {
    const key = `${item.type}::${item.title}`
    const existingId = existingMap.get(key)
    if (existingId) {
      typedItemIdMap.set(key, existingId)
      if (!titleFallbackMap.has(item.title)) {
        titleFallbackMap.set(item.title, existingId)
      }
    } else {
      existingMap.set(key, "__pending__")
      itemsToCreate.push(item)
    }
  }

  const createdItems: Array<{ id: string; title: string; type?: ItemType }> = []
  for (let i = 0; i < itemsToCreate.length; i += ITEM_CREATE_CHUNK_SIZE) {
    const chunk = itemsToCreate.slice(i, i + ITEM_CREATE_CHUNK_SIZE)
    const batchCreated = await Promise.all(
      chunk.map((item) => {
        const resolvedCategoryId = item.customCategory
          ? (categoryMap.get(item.customCategory) ?? null)
          : null

        return tx.item.create({
          data: {
            userId,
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

  for (let i = 0; i < createdItems.length; i++) {
    const created = createdItems[i]
    const resolvedType = created.type || itemsToCreate[i]?.type
    if (resolvedType) {
      typedItemIdMap.set(`${resolvedType}::${created.title}`, created.id)
    }
    if (!titleFallbackMap.has(created.title)) {
      titleFallbackMap.set(created.title, created.id)
    }
  }

  return {
    typedItemIdMap,
    titleFallbackMap,
    itemsImported: createdItems.length,
  }
}

async function importCheckIns(
  tx: DbClient,
  userId: string,
  checkIns: UserBackupData["checkIns"],
  typedItemIdMap: Map<string, string>,
  titleFallbackMap: Map<string, string>
): Promise<number> {
  const rows = checkIns.flatMap((checkIn) => {
    const targetItemId = checkIn.itemType
      ? typedItemIdMap.get(`${checkIn.itemType}::${checkIn.itemTitle}`)
      : titleFallbackMap.get(checkIn.itemTitle)
    if (!targetItemId) return []
    return [
      {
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
      },
    ]
  })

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

      const { typedItemIdMap, titleFallbackMap, itemsImported } =
        await importItems(tx, userId, backup.items || [], categoryMap)

      const checkInsImported = await importCheckIns(
        tx,
        userId,
        backup.checkIns || [],
        typedItemIdMap,
        titleFallbackMap
      )
      await importDailyEnergyStates(
        tx,
        userId,
        backup.dailyEnergyStates || []
      )

      return { itemsImported, checkInsImported }
    },
    { timeout: 30_000 }
  )
}
