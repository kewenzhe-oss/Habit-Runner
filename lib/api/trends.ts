import { CheckInStatus, EnergyLevel, ItemType } from "@/types"
import type { Item } from "@prisma/client"

import { getUserTimeZone } from "@/lib/api/user-date"
import { db } from "@/lib/db"
import {
  addCalendarDays,
  createdAtCalendarDate,
  enumerateCalendarDates,
  formatDateInTimeZone,
} from "@/lib/domain/date"
import {
  countScheduledOpportunities,
  isScheduledDate,
} from "@/lib/domain/schedule"

export interface TrendDailyPoint {
  date: string
  dayOfWeek: number
  status?: CheckInStatus
  actualEnergy?: EnergyLevel
  actionText?: string
  actualAmount?: number
  completionRate?: number
  restReasonTag?: string
  notes?: string
  nextIntent?: string
  isScheduled: boolean
  isLogged: boolean
  isRest: boolean
  isCompleted: boolean
  isKept: boolean
  isLapsed: boolean
}

export interface TrendWeeklyPoint {
  weekLabel: string
  startDate: string
  endDate: string
  occurrenceCount: number | null
  lapseCount: number | null
  keptCount: number
  completedCount: number
  recordedDays: number
  scheduledDays: number
  unloggedDays: number
  isFullyObserved: boolean
  totalDaysInWeek: number
  completionRate: number | null
  totalActualAmount?: number
}

export interface ItemTrendData {
  itemId: string
  title: string
  whyPrompt?: string | null
  type: ItemType
  unitType?: string | null
  targetAmount?: number | null
  unitLabel?: string | null
  colorCode?: string | null
  rangeDays: number
  startDate: string
  endDate: string
  dailyPoints: TrendDailyPoint[]
  weeklyPoints: TrendWeeklyPoint[]
  summary: {
    totalDays: number
    scheduledOpportunities: number
    recordedDays: number
    unloggedScheduledDays: number
    fullyObservedZeroWeeks: number
    totalCompleted: number
    totalRestDays: number
    totalOccurrences: number
    totalLapses: number
    totalKeptDays: number
    completionRate: number
    observationRate: number
    totalOutputAmount?: number
  }
}

type TrendCheckInSlice = {
  date: string
  status: string
  actualEnergy?: string | null
  actionText?: string | null
  actualAmount?: number | null
  completionRate?: number | null
  restReasonTag?: string | null
  notes?: string | null
  nextIntent?: string | null
}

type PreloadedTrendItem = Item & {
  checkIns?: TrendCheckInSlice[]
}

function canReusePreloadedCheckIns(
  preloadedCheckIns: TrendCheckInSlice[] | undefined,
  startDateStr: string
): preloadedCheckIns is TrendCheckInSlice[] {
  if (!preloadedCheckIns) return false
  if (preloadedCheckIns.length < 365) return true
  let oldestDate = preloadedCheckIns[0]?.date
  for (const checkIn of preloadedCheckIns) {
    if (!oldestDate || checkIn.date < oldestDate) {
      oldestDate = checkIn.date
    }
  }
  return Boolean(oldestDate && oldestDate <= startDateStr)
}

function buildTrendDailyPoints(
  dates: string[],
  item: Item,
  checkIns: TrendCheckInSlice[]
): TrendDailyPoint[] {
  const checkInMap = new Map(checkIns.map((checkIn) => [checkIn.date, checkIn]))

  return dates.map((date) => {
    const checkIn = checkInMap.get(date)
    return {
      date,
      dayOfWeek: new Date(`${date}T00:00:00.000Z`).getUTCDay(),
      status: checkIn?.status as CheckInStatus | undefined,
      actualEnergy: checkIn?.actualEnergy as EnergyLevel | undefined,
      actionText: checkIn?.actionText || undefined,
      actualAmount: checkIn?.actualAmount ?? undefined,
      completionRate:
        checkIn?.completionRate ??
        (checkIn?.status === "COMPLETED" ? 100 : undefined),
      restReasonTag: checkIn?.restReasonTag || undefined,
      notes: checkIn?.notes || undefined,
      nextIntent: checkIn?.nextIntent || undefined,
      isScheduled: item.type === "HABIT" ? isScheduledDate(date, item) : true,
      isLogged: Boolean(checkIn),
      isRest: checkIn?.status === "REST",
      isCompleted: checkIn?.status === "COMPLETED",
      isKept: checkIn?.status === "KEPT",
      isLapsed: checkIn?.status === "LAPSED",
    }
  })
}

function buildTrendWeeklyPoints(
  dailyPoints: TrendDailyPoint[],
  item: Item
): TrendWeeklyPoint[] {
  const weeklyPoints: TrendWeeklyPoint[] = []

  for (let index = 0; index < dailyPoints.length; index += 7) {
    const weekSlice = dailyPoints.slice(index, index + 7)
    if (!weekSlice.length) continue

    const scheduledDays =
      item.type === "HABIT"
        ? countScheduledOpportunities(
            weekSlice[0].date,
            weekSlice[weekSlice.length - 1].date,
            item
          )
        : weekSlice.length
    const recordedDays = weekSlice.filter(
      (day) => day.isLogged && (item.type !== "HABIT" || day.isScheduled)
    ).length
    const occurrenceCount = weekSlice.filter((day) => day.isLapsed).length
    const keptCount = weekSlice.filter((day) => day.isKept).length
    const completedCount = weekSlice.filter(
      (day) => day.isCompleted || day.isRest
    ).length
    const connectedCount = weekSlice.filter(
      (day) =>
        day.isScheduled &&
        (item.type === "QUIT_HABIT"
          ? day.isKept
          : day.isCompleted || day.isRest)
    ).length
    const totalActualAmount = weekSlice.reduce(
      (total, day) => total + (day.actualAmount || 0),
      0
    )

    weeklyPoints.push({
      weekLabel: `W${weeklyPoints.length + 1} (${weekSlice[0].date.slice(5)})`,
      startDate: weekSlice[0].date,
      endDate: weekSlice[weekSlice.length - 1].date,
      occurrenceCount: recordedDays ? occurrenceCount : null,
      lapseCount: recordedDays ? occurrenceCount : null,
      keptCount,
      completedCount,
      recordedDays,
      scheduledDays,
      unloggedDays: Math.max(0, scheduledDays - recordedDays),
      isFullyObserved: recordedDays >= scheduledDays,
      totalDaysInWeek: weekSlice.length,
      completionRate:
        scheduledDays > 0
          ? Math.min(100, Math.round((connectedCount / scheduledDays) * 100))
          : null,
      totalActualAmount,
    })
  }

  return weeklyPoints
}

function buildTrendSummary(
  dates: string[],
  startDateStr: string,
  endDateStr: string,
  item: Item,
  dailyPoints: TrendDailyPoint[],
  weeklyPoints: TrendWeeklyPoint[]
): ItemTrendData["summary"] {
  let totalCompleted = 0
  let totalRestDays = 0
  let totalOccurrences = 0
  let totalKeptDays = 0
  let recordedDays = 0
  let totalOutputAmount = 0

  for (const day of dailyPoints) {
    if (day.isCompleted) totalCompleted++
    if (day.isRest) totalRestDays++
    if (day.isLapsed) totalOccurrences++
    if (day.isKept) totalKeptDays++
    if (day.isLogged && (item.type !== "HABIT" || day.isScheduled)) {
      recordedDays++
    }
    totalOutputAmount += day.actualAmount || 0
  }

  const scheduledOpportunities =
    item.type === "HABIT"
      ? countScheduledOpportunities(startDateStr, endDateStr, item)
      : dates.length
  const positiveDays =
    item.type === "QUIT_HABIT" ? totalKeptDays : totalCompleted + totalRestDays

  return {
    totalDays: dates.length,
    scheduledOpportunities,
    recordedDays,
    unloggedScheduledDays: Math.max(0, scheduledOpportunities - recordedDays),
    fullyObservedZeroWeeks: weeklyPoints.filter(
      (week) => week.isFullyObserved && week.occurrenceCount === 0
    ).length,
    totalCompleted,
    totalRestDays,
    totalOccurrences,
    totalLapses: totalOccurrences,
    totalKeptDays,
    completionRate:
      scheduledOpportunities > 0
        ? Math.min(
            100,
            Math.round((positiveDays / scheduledOpportunities) * 100)
          )
        : 0,
    observationRate:
      scheduledOpportunities > 0
        ? Math.min(
            100,
            Math.round((recordedDays / scheduledOpportunities) * 100)
          )
        : 0,
    totalOutputAmount,
  }
}

/** Aggregate an item's history without inventing failures before creation. */
export async function getItemTrendData(
  itemId: string,
  userId: string,
  rangeDays: number = 30,
  preloadedItem?: PreloadedTrendItem,
  preloadedTimeZone?: string
): Promise<ItemTrendData | null> {
  const item =
    preloadedItem ||
    (await db.item.findFirst({ where: { id: itemId, userId } }))
  if (!item || item.type === "TODO") return null

  const timeZone = preloadedTimeZone || (await getUserTimeZone(userId))
  const endDateStr = formatDateInTimeZone(new Date(), timeZone)
  const requestedStart = addCalendarDays(endDateStr, -(rangeDays - 1))
  const createdDate = createdAtCalendarDate(item.createdAt, timeZone)
  const startDateStr =
    requestedStart > createdDate ? requestedStart : createdDate
  const dates = enumerateCalendarDates(startDateStr, endDateStr)

  const checkIns = canReusePreloadedCheckIns(
    preloadedItem?.checkIns,
    startDateStr
  )
    ? preloadedItem.checkIns
        .filter((c) => c.date >= startDateStr && c.date <= endDateStr)
        .sort((a, b) => a.date.localeCompare(b.date))
    : await db.checkIn.findMany({
        where: { itemId, date: { gte: startDateStr, lte: endDateStr } },
        orderBy: { date: "asc" },
      })

  const dailyPoints = buildTrendDailyPoints(dates, item, checkIns)
  const weeklyPoints = buildTrendWeeklyPoints(dailyPoints, item)

  return {
    itemId: item.id,
    title: item.title,
    whyPrompt: item.whyPrompt,
    type: item.type as ItemType,
    unitType: item.unitType,
    targetAmount: item.targetAmount,
    unitLabel: item.unitLabel,
    colorCode: item.colorCode,
    rangeDays,
    startDate: startDateStr,
    endDate: endDateStr,
    dailyPoints,
    weeklyPoints,
    summary: buildTrendSummary(
      dates,
      startDateStr,
      endDateStr,
      item,
      dailyPoints,
      weeklyPoints
    ),
  }
}
