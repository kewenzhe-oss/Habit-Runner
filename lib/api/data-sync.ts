import {
  CheckInStatus,
  EnergyLevel,
  ItemPriority,
  ItemStatus,
  ItemType,
  Layer,
} from "@prisma/client"

import { db } from "@/lib/db"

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
    layer: Layer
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
    date: string
    status: CheckInStatus
    plannedEnergy?: EnergyLevel | null
    actualEnergy?: EnergyLevel | null
    actionText?: string | null
    actualAmount?: number | null
    completionRate?: number | null
    restReasonTag?: string | null
    notes?: string | null
  }>
  dailyEnergyStates: Array<{
    date: string
    energyLevel: EnergyLevel
    note?: string | null
  }>
}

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
            select: { title: true },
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
      date: ci.date,
      status: ci.status,
      plannedEnergy: ci.plannedEnergy,
      actualEnergy: ci.actualEnergy,
      actionText: ci.actionText,
      actualAmount: ci.actualAmount,
      completionRate: ci.completionRate,
      restReasonTag: ci.restReasonTag,
      notes: ci.notes,
    })),
    dailyEnergyStates: user.dailyEnergyStates.map((de) => ({
      date: de.date,
      energyLevel: de.energyLevel,
      note: de.note,
    })),
  }
}

async function importCategories(
  userId: string,
  categories: UserBackupData["categories"]
) {
  if (!categories.length) return
  const existingCategories = await db.category.findMany({
    where: { userId },
    select: { name: true },
  })
  const existingNames = new Set(existingCategories.map((c) => c.name))
  const seenNewNames = new Set<string>()
  const missingCategories = categories.filter((cat) => {
    if (existingNames.has(cat.name) || seenNewNames.has(cat.name)) return false
    seenNewNames.add(cat.name)
    return true
  })

  if (missingCategories.length === 0) return

  await db.category.createMany({
    data: missingCategories.map((cat) => ({
      userId,
      name: cat.name,
      colorCode: cat.colorCode,
      icon: cat.icon,
      sortOrder: cat.sortOrder ?? 0,
    })),
    skipDuplicates: true,
  })
}

async function importItems(
  userId: string,
  items: UserBackupData["items"]
): Promise<{ itemIdMap: Map<string, string>; itemsImported: number }> {
  const existingItems = await db.item.findMany({
    where: { userId },
    select: { id: true, title: true, type: true },
  })
  const existingMap = new Map(
    existingItems.map((i) => [`${i.type}::${i.title}`, i.id])
  )
  const itemIdMap = new Map<string, string>()
  const itemsToCreate: UserBackupData["items"] = []

  for (const item of items) {
    const key = `${item.type}::${item.title}`
    const existingId = existingMap.get(key)
    if (existingId) {
      itemIdMap.set(item.title, existingId)
    } else {
      existingMap.set(key, "__pending__")
      itemsToCreate.push(item)
    }
  }

  const createdItems = await Promise.all(
    itemsToCreate.map((item) =>
      db.item.create({
        data: {
          userId,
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
              energyLevel: tl.energyLevel,
              description: tl.description,
              sortOrder: tl.sortOrder ?? 0,
            })),
          },
        },
        select: { id: true, title: true },
      })
    )
  )

  for (const created of createdItems) {
    itemIdMap.set(created.title, created.id)
  }

  return { itemIdMap, itemsImported: createdItems.length }
}

async function importCheckIns(
  userId: string,
  checkIns: UserBackupData["checkIns"],
  itemIdMap: Map<string, string>
): Promise<number> {
  const rows = checkIns.flatMap((checkIn) => {
    const targetItemId = itemIdMap.get(checkIn.itemTitle)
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
      },
    ]
  })

  if (rows.length === 0) return 0

  const result = await db.checkIn.createMany({
    data: rows,
    skipDuplicates: true,
  })
  return result.count
}

async function importDailyEnergyStates(
  userId: string,
  dailyEnergyStates: UserBackupData["dailyEnergyStates"]
) {
  if (!dailyEnergyStates.length) return

  await db.dailyEnergyState.createMany({
    data: dailyEnergyStates.map((energy) => ({
      userId,
      date: energy.date,
      energyLevel: energy.energyLevel,
      note: energy.note,
    })),
    skipDuplicates: true,
  })
}

export async function importUserData(
  userId: string,
  backup: UserBackupData
): Promise<{ itemsImported: number; checkInsImported: number }> {
  await importCategories(userId, backup.categories || [])

  const { itemIdMap, itemsImported } = await importItems(
    userId,
    backup.items || []
  )

  const [checkInsImported] = await Promise.all([
    importCheckIns(userId, backup.checkIns || [], itemIdMap),
    importDailyEnergyStates(userId, backup.dailyEnergyStates || []),
  ])

  return { itemsImported, checkInsImported }
}
