import {
  CheckInStatus,
  EnergyLevel,
  TodayDashboardData,
  TodayItemDTO,
} from "@/types"

import { getUserItems } from "@/lib/api/items"
import { db } from "@/lib/db"
import {
  deriveHabitCheckIn,
  getHabitRecordingUnit,
  isRhythmCheckInStatus,
  normalizeUnitType,
  type HabitCheckInInput,
} from "@/lib/domain/checkin"
import {
  addCalendarDays,
  createdAtCalendarDate,
  getCalendarWeekDates,
} from "@/lib/domain/date"
import { isFlexibleSchedule, isScheduledDate } from "@/lib/domain/schedule"

type ItemStreakTarget = {
  createdAt: Date
  type?: string | null
  frequencyDays?: string | null
  targetPerWeek?: number | null
}

type CheckInRecordSlice = {
  date: string
  status: string
}

type StreakSummary = {
  actionStreak: number
  rhythmStreak: number
  longestActionStreak: number
  maintainedDays: number
}

const EMPTY_STREAKS: StreakSummary = {
  actionStreak: 0,
  rhythmStreak: 0,
  longestActionStreak: 0,
  maintainedDays: 0,
}

export function computeMaintainedDays(
  checkIns: CheckInRecordSlice[],
  todayStr: string
): number {
  const byDate = new Map(checkIns.map((checkIn) => [checkIn.date, checkIn]))
  let cursor = todayStr

  // The current day is still open. Start from yesterday when it has no record.
  if (!byDate.has(cursor)) {
    cursor = addCalendarDays(cursor, -1)
  }

  let maintainedDays = 0
  for (let index = 0; index < 120; index++) {
    const checkIn = byDate.get(cursor)
    if (!checkIn || checkIn.status !== "KEPT") break
    maintainedDays++
    cursor = addCalendarDays(cursor, -1)
  }
  return maintainedDays
}

function computeFlexibleStreaks(
  checkIns: CheckInRecordSlice[],
  todayStr: string,
  targetPerWeek: number | null | undefined,
  maintainedDays: number
): StreakSummary {
  let actionStreak = 0
  let rhythmStreak = 0
  let longestActionStreak = 0
  const target = Math.min(7, Math.max(1, targetPerWeek || 4))
  const byDate = new Map(checkIns.map((checkIn) => [checkIn.date, checkIn]))
  const currentWeekStart = getCalendarWeekDates(todayStr)[0]
  const earliestDate = addCalendarDays(todayStr, -119)

  for (let weekOffset = 0; weekOffset < 17; weekOffset++) {
    const weekStart = addCalendarDays(currentWeekStart, weekOffset * -7)
    if (weekStart < earliestDate) break

    const weekDates = getCalendarWeekDates(weekStart)
    let actionCount = 0
    let restCount = 0

    for (const date of weekDates) {
      const status = byDate.get(date)?.status
      if (status === "COMPLETED" || status === "KEPT") actionCount++
      if (status === "REST") restCount++
    }

    if (weekOffset > 0 && actionCount < target) break

    actionStreak += actionCount
    rhythmStreak += actionCount + restCount
    longestActionStreak = Math.max(longestActionStreak, actionStreak)
  }

  return {
    actionStreak,
    rhythmStreak,
    longestActionStreak,
    maintainedDays,
  }
}

function computeScheduledStreaks(
  item: ItemStreakTarget,
  checkInMap: Map<string, CheckInRecordSlice>,
  todayStr: string,
  maintainedDays: number
): StreakSummary {
  let actionStreak = 0
  let rhythmStreak = 0
  let longestActionStreak = 0
  let checkDateStr = todayStr

  // If today has no record yet, start checking from yesterday so we don't prematurely report 0
  if (!checkInMap.get(todayStr) && isScheduledDate(todayStr, item)) {
    checkDateStr = addCalendarDays(checkDateStr, -1)
  }

  let streakActive = true
  let rhythmActive = true
  let currentRun = 0

  for (let i = 0; i < 120; i++) {
    const dStr = checkDateStr
    checkDateStr = addCalendarDays(checkDateStr, -1)
    if (!isScheduledDate(dStr, item)) {
      continue
    }

    const c = checkInMap.get(dStr)
    if (c && (c.status === "COMPLETED" || c.status === "KEPT")) {
      if (streakActive) actionStreak++
      if (rhythmActive) rhythmStreak++
      currentRun++
      if (currentRun > longestActionStreak) longestActionStreak = currentRun
    } else if (c && c.status === "REST") {
      // Rest preserves Rhythm Streak, pauses Action Streak without resetting
      if (rhythmActive) rhythmStreak++
      currentRun = 0
    } else {
      streakActive = false
      rhythmActive = false
      currentRun = 0
    }
  }

  return {
    actionStreak,
    rhythmStreak,
    longestActionStreak: Math.max(longestActionStreak, actionStreak),
    maintainedDays,
  }
}

function computeItemStreaks(
  item: ItemStreakTarget,
  checkIns: CheckInRecordSlice[],
  todayStr: string
): StreakSummary {
  if (checkIns.length === 0) {
    return { ...EMPTY_STREAKS }
  }

  const checkInMap = new Map<string, CheckInRecordSlice>()
  for (const c of checkIns) {
    checkInMap.set(c.date, c)
  }

  const sortedDesc = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))
  const maintainedDays =
    item.type === "QUIT_HABIT" ? computeMaintainedDays(sortedDesc, todayStr) : 0

  if (isFlexibleSchedule(item.frequencyDays)) {
    return computeFlexibleStreaks(
      sortedDesc,
      todayStr,
      item.targetPerWeek,
      maintainedDays
    )
  }

  return computeScheduledStreaks(item, checkInMap, todayStr, maintainedDays)
}

/**
 * Calculates Action Streak and Rhythm Streak for an item
 */
export async function calculateItemStreaks(
  itemId: string,
  todayStr: string,
  preloaded?: {
    item?: ItemStreakTarget
    checkIns?: CheckInRecordSlice[]
  }
): Promise<StreakSummary> {
  const item = preloaded?.item
    ? preloaded.item
    : await db.item.findUnique({
        where: { id: itemId },
        select: {
          createdAt: true,
          type: true,
          frequencyDays: true,
          targetPerWeek: true,
        },
      })
  if (!item) {
    return { ...EMPTY_STREAKS }
  }

  const checkIns = preloaded?.checkIns
    ? preloaded.checkIns
    : await db.checkIn.findMany({
        where: {
          itemId,
          date: { lte: todayStr },
        },
        orderBy: { date: "desc" },
        take: 120, // look back 120 checkin days
      })

  return computeItemStreaks(item, checkIns, todayStr)
}

/**
 * Record or update daily overall energy state
 */
export async function setDailyEnergy(
  userId: string,
  date: string,
  energyLevel: EnergyLevel,
  note?: string
) {
  return await db.dailyEnergyState.upsert({
    where: {
      userId_date: {
        userId,
        date,
      },
    },
    update: {
      energyLevel,
      note,
      updatedAt: new Date(),
    },
    create: {
      userId,
      date,
      energyLevel,
      note,
    },
  })
}

/**
 * Record or update CheckIn for an item (Dual-writing structured metrics & text fields)
 */
async function recordCheckIn(
  userId: string,
  itemId: string,
  date: string,
  data: {
    status: CheckInStatus
    plannedEnergy?: EnergyLevel
    actualEnergy?: EnergyLevel
    actionText?: string
    actualAmount?: number | null
    completionRate?: number | null
    restReasonTag?: string | null
    notes?: string | null
    nextIntent?: string | null
  }
) {
  return await db.checkIn.upsert({
    where: {
      itemId_date: {
        itemId,
        date,
      },
    },
    update: {
      status: data.status,
      plannedEnergy: data.plannedEnergy ?? null,
      actualEnergy: data.actualEnergy ?? null,
      actionText: data.actionText ?? null,
      actualAmount: data.actualAmount ?? null,
      completionRate: data.completionRate ?? null,
      restReasonTag: data.restReasonTag ?? null,
      notes: data.notes ?? null,
      nextIntent: data.nextIntent ?? null,
      updatedAt: new Date(),
    },
    create: {
      userId,
      itemId,
      date,
      status: data.status,
      plannedEnergy: data.plannedEnergy,
      actualEnergy: data.actualEnergy,
      actionText: data.actionText,
      actualAmount: data.actualAmount,
      completionRate: data.completionRate,
      restReasonTag: data.restReasonTag,
      notes: data.notes,
      nextIntent: data.nextIntent,
    },
  })
}

export async function recordHabitCheckIn(
  userId: string,
  itemId: string,
  date: string,
  input: HabitCheckInInput
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "HABIT")
    throw new Error("Item type does not support habit check-ins")

  const needsMetricFallback =
    !item.unitType || !item.targetAmount || !item.unitLabel
  const metric = needsMetricFallback
    ? {
        ...item,
        ...getHabitRecordingUnit(
          {
            ...item,
            actionPresets: await db.energyActionPreset.findMany({
              where: { itemId, energyLevel: "NORMAL" },
              take: 1,
              select: {
                energyLevel: true,
                actionText: true,
                description: true,
              },
            }),
          },
          "zh"
        ),
      }
    : item
  if (
    normalizeUnitType(metric.unitType) !== "BINARY" &&
    input.actualAmount == null
  ) {
    throw new Error("Actual amount is required for measured habits")
  }
  const checkIn = await recordCheckIn(
    userId,
    itemId,
    date,
    deriveHabitCheckIn(metric, input)
  )
  // The write has succeeded. Optional display metrics must not turn a saved
  // record into a failed response if the follow-up read is unavailable.
  const streaks = await calculateItemStreaks(itemId, date, { item }).catch(
    () => undefined
  )
  return { ...checkIn, streaks }
}

export async function recordQuitStatus(
  userId: string,
  itemId: string,
  date: string,
  status: "KEPT" | "LAPSED",
  notes?: string
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "QUIT_HABIT") {
    throw new Error("Item type does not support quit-habit check-ins")
  }
  const checkIn = await recordCheckIn(userId, itemId, date, { status, notes })
  const streaks = await calculateItemStreaks(itemId, date, { item }).catch(
    () => undefined
  )
  return { ...checkIn, streaks }
}

export async function deleteHabitCheckIn(
  userId: string,
  itemId: string,
  date: string
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "HABIT" && item.type !== "QUIT_HABIT") {
    throw new Error("Item type does not support habit check-ins")
  }

  await db.$transaction([
    db.checkIn.deleteMany({
      where: { itemId, userId, date },
    }),
    db.item.update({
      where: { id: itemId },
      data: { updatedAt: new Date() },
    }),
  ])

  const streaks = await calculateItemStreaks(itemId, date, { item }).catch(
    () => undefined
  )
  return { deleted: true, date, streaks }
}

type DashboardCheckInRow = {
  id: string
  itemId: string
  date: string
  updatedAt: Date
  status: string
  actualEnergy: string | null
  actionText: string | null
  actualAmount: number | null
  completionRate: number | null
  restReasonTag: string | null
  notes: string | null
  nextIntent: string | null
}

function indexDashboardCheckIns(
  windowCheckIns: DashboardCheckInRow[],
  dateStr: string,
  mondayStr: string,
  sundayStr: string,
  yesterdayStr: string
) {
  const checkInMap = new Map<string, DashboardCheckInRow>()
  const recentCheckInMap = new Map<string, DashboardCheckInRow>()
  const nextIntentMap = new Map<string, string>()
  const completedThisWeekItemIds = new Set<string>()
  const weeklyCompletedCheckInMap = new Map<string, DashboardCheckInRow>()

  for (const c of windowCheckIns) {
    if (c.date >= mondayStr && c.date <= sundayStr) {
      recentCheckInMap.set(`${c.itemId}_${c.date}`, c)
      if (c.date === dateStr) {
        checkInMap.set(c.itemId, c)
      }
      if (c.status === "COMPLETED") {
        completedThisWeekItemIds.add(c.itemId)
        const existing = weeklyCompletedCheckInMap.get(c.itemId)
        if (!existing || c.date > existing.date) {
          weeklyCompletedCheckInMap.set(c.itemId, c)
        }
      }
    }
    if (c.date === yesterdayStr && c.nextIntent) {
      nextIntentMap.set(c.itemId, c.nextIntent)
    }
  }

  return {
    checkInMap,
    recentCheckInMap,
    nextIntentMap,
    completedThisWeekItemIds,
    weeklyCompletedCheckInMap,
  }
}

function filterVisibleDashboardItems(
  allItems: Awaited<ReturnType<typeof getUserItems>>,
  completedThisWeekItemIds: Set<string>,
  checkInMap: Map<string, DashboardCheckInRow>
) {
  return allItems.filter(
    (item) =>
      item.status === "ACTIVE" ||
      (item.type === "TODO" &&
        item.status === "COMPLETED" &&
        (completedThisWeekItemIds.has(item.id) ||
          checkInMap.get(item.id)?.status === "COMPLETED"))
  )
}

function groupCheckIns120ByItem(
  batchCheckIns120: Array<{ itemId: string; date: string; status: string }>
) {
  const grouped = new Map<string, CheckInRecordSlice[]>()
  for (const c of batchCheckIns120) {
    const list = grouped.get(c.itemId)
    if (list) {
      list.push(c)
    } else {
      grouped.set(c.itemId, [c])
    }
  }
  return grouped
}

function buildTodayItemDTO(
  item: Awaited<ReturnType<typeof getUserItems>>[number],
  ctx: {
    dateStr: string
    weekDates: string[]
    currentEnergy: EnergyLevel
    checkInMap: Map<string, DashboardCheckInRow>
    weeklyCompletedCheckInMap: Map<string, DashboardCheckInRow>
    recentCheckInMap: Map<string, DashboardCheckInRow>
    nextIntentMap: Map<string, string>
    item120CheckInsMap: Map<string, CheckInRecordSlice[]>
  }
): TodayItemDTO {
  const {
    dateStr,
    weekDates,
    currentEnergy,
    checkInMap,
    weeklyCompletedCheckInMap,
    recentCheckInMap,
    nextIntentMap,
    item120CheckInsMap,
  } = ctx

  let checkIn = checkInMap.get(item.id)
  if (!checkIn && item.type === "TODO") {
    if (item.todoRecurrence === "WEEKLY") {
      checkIn = weeklyCompletedCheckInMap.get(item.id)
    } else if (item.todoRecurrence === "MONTHLY") {
      const monthPrefix = dateStr.slice(0, 7)
      const weeklyMatch = weeklyCompletedCheckInMap.get(item.id)
      if (weeklyMatch && weeklyMatch.date.startsWith(monthPrefix)) {
        checkIn = weeklyMatch
      } else {
        const monthlySlice = (item120CheckInsMap.get(item.id) || []).find(
          (c) =>
            c.status === "COMPLETED" &&
            c.date.startsWith(monthPrefix) &&
            c.date <= dateStr
        )
        if (monthlySlice) {
          checkIn = {
            id: `monthly-${item.id}-${monthlySlice.date}`,
            itemId: item.id,
            date: monthlySlice.date,
            updatedAt: item.updatedAt,
            status: "COMPLETED",
            actualEnergy: "NORMAL",
            actionText: null,
            actualAmount: null,
            completionRate: 100,
            restReasonTag: null,
            notes: null,
            nextIntent: null,
          }
        }
      }
    }
  }
  const matchingPreset = item.actionPresets.find(
    (p) => p.energyLevel === currentEnergy
  )
  const normalPreset = item.actionPresets.find(
    (p) => p.energyLevel === "NORMAL"
  )
  const recommendedAction =
    matchingPreset?.actionText || normalPreset?.actionText || item.title

  const matchingTool =
    item.toolLinks.find((t) => t.energyLevel === currentEnergy) ||
    item.toolLinks.find((t) => !t.energyLevel) ||
    item.toolLinks[0] ||
    null

  const flexibleSchedule =
    item.type === "HABIT" && isFlexibleSchedule(item.frequencyDays)
  const weeklyTarget = flexibleSchedule
    ? Math.min(7, Math.max(1, item.targetPerWeek || 4))
    : null
  const weeklyCompletedCount = flexibleSchedule
    ? weekDates.reduce((count, date) => {
        const status = recentCheckInMap.get(`${item.id}_${date}`)?.status
        return status === "COMPLETED" || status === "KEPT" ? count + 1 : count
      }, 0)
    : null
  const isWeeklyTargetMet =
    weeklyTarget != null &&
    weeklyCompletedCount != null &&
    weeklyCompletedCount >= weeklyTarget
  const isScheduledToday =
    item.type !== "HABIT" || flexibleSchedule || isScheduledDate(dateStr, item)

  const streaks = computeItemStreaks(
    item,
    item120CheckInsMap.get(item.id) || [],
    dateStr
  )

  const recent7Days = weekDates.map((d, idx) => {
    const c = recentCheckInMap.get(`${item.id}_${d}`)
    return {
      date: d,
      dayOfWeek: idx + 1, // 1 is Mon, 7 is Sun
      status: (c?.status as CheckInStatus) || null,
      actualEnergy: (c?.actualEnergy as EnergyLevel) || null,
      isScheduled: isScheduledDate(d, item),
      isToday: d === dateStr,
      isFuture: d > dateStr,
    }
  })

  return {
    id: item.id,
    priority: item.priority,
    sortOrder: item.sortOrder,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    title: item.title,
    whyPrompt: item.whyPrompt,
    type: item.type,
    layer: item.layer,
    customCategory: item.category?.name || item.customCategory || null,
    status: item.status,
    colorCode: item.colorCode,
    dueDate: item.dueDate,
    todoRecurrence: item.todoRecurrence,
    unitType: item.unitType || null,
    targetAmount: item.targetAmount || null,
    unitLabel: item.unitLabel || null,
    frequencyDays: item.frequencyDays,
    targetPerWeek: item.targetPerWeek,
    isScheduledToday,
    weeklyCompletedCount,
    weeklyTarget,
    isWeeklyTargetMet,
    recommendedAction,
    actionPresets: item.actionPresets,
    recommendedTool: matchingTool,
    toolLinks: item.toolLinks,
    tomorrowHint: nextIntentMap.get(item.id) || null,
    todayCheckIn: checkIn
      ? {
          id: checkIn.id,
          updatedAt: checkIn.updatedAt.toISOString(),
          status: checkIn.status as CheckInStatus,
          actualEnergy: checkIn.actualEnergy as EnergyLevel,
          actionText: checkIn.actionText,
          actualAmount: checkIn.actualAmount ?? null,
          completionRate: checkIn.completionRate ?? null,
          restReasonTag: checkIn.restReasonTag ?? null,
          notes: checkIn.notes,
          nextIntent: checkIn.nextIntent || null,
        }
      : null,
    actionStreak: streaks.actionStreak,
    rhythmStreak: streaks.rhythmStreak,
    maintainedDays: streaks.maintainedDays,
    recent7Days,
  }
}

export function computeOverallStreakBeforeToday(
  items: Awaited<ReturnType<typeof getUserItems>>,
  batchCheckIns120: Array<{ itemId: string; date: string; status: string }>,
  todayStr: string,
  timeZone: string = "UTC"
): number {
  const habitItems = items.filter(
    (item) => item.type === "HABIT" || item.type === "QUIT_HABIT"
  )
  if (habitItems.length === 0) return 0

  const statusByItemDate = new Map<string, string>()
  for (const c of batchCheckIns120) {
    statusByItemDate.set(`${c.itemId}_${c.date}`, c.status)
  }

  let streak = 0
  for (let i = 1; i <= 119; i++) {
    const dStr = addCalendarDays(todayStr, -i)
    const eligible = habitItems.filter((item) => {
      if (isFlexibleSchedule(item.frequencyDays)) return false
      const createdDate =
        item.createdAt instanceof Date
          ? createdAtCalendarDate(item.createdAt, timeZone)
          : String(item.createdAt).slice(0, 10)
      return createdDate <= dStr && isScheduledDate(dStr, item)
    })

    if (eligible.length === 0) {
      const anyPositive = habitItems.some((item) => {
        const status = statusByItemDate.get(`${item.id}_${dStr}`)
        return isRhythmCheckInStatus(status)
      })
      if (anyPositive) {
        streak++
        continue
      }
      break
    }

    const allSatisfied = eligible.every((item) => {
      const status = statusByItemDate.get(`${item.id}_${dStr}`)
      return isRhythmCheckInStatus(status)
    })

    if (allSatisfied) {
      streak++
    } else {
      break
    }
  }

  return streak
}

function computeDashboardStats(
  itemDTOs: TodayItemDTO[],
  streakBeforeToday: number
) {
  let totalActiveHabits = 0
  let totalActiveQuits = 0
  let totalPendingTodos = 0
  let completedTodayCount = 0
  let restTodayCount = 0

  for (const item of itemDTOs) {
    if (item.type === "HABIT") {
      totalActiveHabits++
    } else if (item.type === "QUIT_HABIT") {
      totalActiveQuits++
    } else if (
      item.type === "TODO" &&
      (!item.todayCheckIn || item.todayCheckIn.status !== "COMPLETED")
    ) {
      totalPendingTodos++
    }

    const status = item.todayCheckIn?.status
    if (status === "COMPLETED" || status === "KEPT") {
      completedTodayCount++
    } else if (status === "REST") {
      restTodayCount++
    }
  }

  return {
    totalActiveHabits,
    totalActiveQuits,
    totalPendingTodos,
    completedTodayCount,
    restTodayCount,
    streakBeforeToday,
  }
}

/**
 * Aggregates Today Dashboard data with dynamic action text
 */
export async function getTodayDashboardData(
  userId: string,
  dateStr: string,
  timeZone: string = "UTC"
): Promise<TodayDashboardData> {
  const weekDates = getCalendarWeekDates(dateStr)
  const mondayStr = weekDates[0]
  const sundayStr = weekDates[6]
  const yesterdayStr = addCalendarDays(dateStr, -1)
  const earliestLookbackDate = addCalendarDays(dateStr, -120)

  // These reads have no dependency on each other. Keep long-history rows
  // narrow, and combine the week + yesterday reads into a single round trip.
  const [dailyEnergyState, allItems, windowCheckIns, batchCheckIns120] =
    await Promise.all([
      db.dailyEnergyState.findUnique({
        where: { userId_date: { userId, date: dateStr } },
      }),
      getUserItems(userId, {
        status: ["ACTIVE", "COMPLETED"],
        includeCheckInCount: false,
        completedTodoRange: { from: mondayStr, to: sundayStr },
      }),
      db.checkIn.findMany({
        where: {
          userId,
          item: { status: { in: ["ACTIVE", "COMPLETED"] } },
          OR: [
            { date: { gte: mondayStr, lte: sundayStr } },
            { date: yesterdayStr, nextIntent: { not: null } },
          ],
        },
      }),
      db.checkIn.findMany({
        where: {
          userId,
          item: { status: { in: ["ACTIVE", "COMPLETED"] } },
          date: { gte: earliestLookbackDate, lte: dateStr },
        },
        select: { itemId: true, date: true, status: true },
        orderBy: { date: "desc" },
      }),
    ])

  const currentEnergy: EnergyLevel = dailyEnergyState?.energyLevel || "NORMAL"
  const {
    checkInMap,
    recentCheckInMap,
    nextIntentMap,
    completedThisWeekItemIds,
    weeklyCompletedCheckInMap,
  } = indexDashboardCheckIns(
    windowCheckIns as DashboardCheckInRow[],
    dateStr,
    mondayStr,
    sundayStr,
    yesterdayStr
  )

  const items = filterVisibleDashboardItems(
    allItems,
    completedThisWeekItemIds,
    checkInMap
  )
  const item120CheckInsMap = groupCheckIns120ByItem(batchCheckIns120)

  const itemDTOs = items.map((item) =>
    buildTodayItemDTO(item, {
      dateStr,
      weekDates,
      currentEnergy,
      checkInMap,
      weeklyCompletedCheckInMap,
      recentCheckInMap,
      nextIntentMap,
      item120CheckInsMap,
    })
  )

  const streakBeforeToday = computeOverallStreakBeforeToday(
    items,
    batchCheckIns120,
    dateStr,
    timeZone
  )

  return {
    date: dateStr,
    dailyEnergy: dailyEnergyState?.energyLevel || null,
    dailyEnergyNote: dailyEnergyState?.note,
    items: itemDTOs,
    stats: computeDashboardStats(itemDTOs, streakBeforeToday),
  }
}
