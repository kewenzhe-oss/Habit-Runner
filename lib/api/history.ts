import { CheckInStatus, EnergyLevel, ItemType, Layer } from "@/types"

import { calculateItemStreaks } from "@/lib/api/checkin"
import { getUserItems } from "@/lib/api/items"
import { db } from "@/lib/db"
import { getHabitRecordingUnit } from "@/lib/domain/checkin"
import {
  addCalendarDays,
  calendarDayOfWeek,
  calendarDaysInclusive,
  createdAtCalendarDate,
  enumerateCalendarDates,
  getCalendarWeekDates,
} from "@/lib/domain/date"

export type HistoryStage = "STARTER" | "FORMING" | "MATURE"

export type HistoryActionDetail = {
  status: CheckInStatus
  actualEnergy?: EnergyLevel | null
  actualAmount?: number | null
  unitLabel?: string | null
}

export type GlobalHeatmapDay = {
  dateStr: string
  dayOfWeek: number // 1 is Mon, ..., 7 is Sun
  isToday: boolean
  isFuture: boolean
  totalCount: number
  hasRest: boolean
  primaryEnergy: EnergyLevel | null
  statusSummary: CheckInStatus | null
  actions: Array<HistoryActionDetail & { title: string; type: ItemType }>
}

export type RecentActionRecord = HistoryActionDetail & {
  id: string
  itemId: string
  title: string
  date: string
  dayOfWeekZh: string
  dayOfWeekEn: string
  actionText?: string | null
}

export type HistoryItemSummary = {
  id: string
  title: string
  type: ItemType
  layer: Layer
  customCategory: string | null
  colorCode: string | null
  actionStreak: number
  rhythmStreak: number
  longestActionStreak: number
  maintainedDays: number
  totalCompletedCount: number
  recent7Days: Array<{
    date: string
    dayOfWeek: number
    status: CheckInStatus | null
    actualEnergy?: EnergyLevel | null
    isToday: boolean
    isFuture: boolean
  }>
}

export type CompletedTodoSummary = {
  id: string
  title: string
  customCategory: string | null
  categoryIcon?: string | null
  colorCode: string | null
  completedDate: string | null
  dueDate: string | null
}

export type ActivityHistoryData = {
  todayStr: string
  stage: HistoryStage
  overview: {
    totalCheckIns: number
    activeDaysCount: number
    maxCurrentStreak: number
    activeHabitsCount: number
    effectiveSpanDays: number
    defaultWindowWeeks: 4 | 8 | 16
  }
  thisWeekDays: GlobalHeatmapDay[]
  recentActions: RecentActionRecord[]
  heatmapDays: GlobalHeatmapDay[]
  activeItems: HistoryItemSummary[]
  completedTodos: CompletedTodoSummary[]
}

const WEEKDAY_NAMES_ZH = [
  "周日",
  "周一",
  "周二",
  "周三",
  "周四",
  "周五",
  "周六",
]
const WEEKDAY_NAMES_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

const historyItemSelection = {
  id: true,
  title: true,
  type: true,
  unitType: true,
  targetAmount: true,
  unitLabel: true,
  actionPresets: {
    where: { energyLevel: "NORMAL" as const },
    select: { energyLevel: true, actionText: true, description: true },
  },
} as const

type HistoryCheckInRow = {
  id: string
  itemId: string
  date: string
  status: CheckInStatus
  actualEnergy: EnergyLevel | null
  actualAmount?: number | null
  actionText?: string | null
  item: {
    id: string
    title: string
    type: ItemType
    unitType?: string | null
    targetAmount?: number | null
    unitLabel?: string | null
    actionPresets?: NonNullable<
      Parameters<typeof getHabitRecordingUnit>[0]
    >["actionPresets"]
  }
}

function getActionDetail(row: HistoryCheckInRow): HistoryActionDetail {
  const { item, status, actualEnergy, actualAmount, actionText } = row
  const detail = { status, actualEnergy }
  if (item.type !== "HABIT" || status !== "COMPLETED" || actualAmount == null) {
    return detail
  }

  // Generated measurement text keeps the unit that was in use when this was recorded.
  const saved = actionText?.match(
    /^(?:完成|Completed) (\S+) (.+) \(\d+%(?: ·)? (?:HIGH|NORMAL|LOW)\)$/
  )
  if (saved && Number(saved[1]) === actualAmount) {
    return { ...detail, actualAmount, unitLabel: saved[2].trim() }
  }
  if (actionText && /^(?:已完成|Completed)[:：]/.test(actionText)) return detail

  const unit = getHabitRecordingUnit(
    { ...item, actionPresets: item.actionPresets ?? [] },
    "zh"
  )
  return unit.unitType === "BINARY"
    ? detail
    : { ...detail, actualAmount, unitLabel: unit.unitLabel }
}

type CompletedTodoRow = {
  id: string
  title: string
  customCategory: string | null
  colorCode: string | null
  updatedAt: Date
  dueDate: string | null
  category: { name: string; icon: string | null } | null
  checkIns: Array<{ date: string }>
}

function indexWindowCheckIns(windowCheckIns: HistoryCheckInRow[]) {
  const dateCheckInsMap = new Map<string, HistoryCheckInRow[]>()
  const itemCheckInCountMap = new Map<string, number>()
  const itemRecentMap = new Map<string, Map<string, HistoryCheckInRow>>()

  for (const c of windowCheckIns) {
    const list = dateCheckInsMap.get(c.date)
    if (list) {
      list.push(c)
    } else {
      dateCheckInsMap.set(c.date, [c])
    }

    if (c.status === "COMPLETED" || c.status === "KEPT") {
      itemCheckInCountMap.set(
        c.itemId,
        (itemCheckInCountMap.get(c.itemId) || 0) + 1
      )
    }

    let itemMap = itemRecentMap.get(c.itemId)
    if (!itemMap) {
      itemMap = new Map()
      itemRecentMap.set(c.itemId, itemMap)
    }
    itemMap.set(c.date, c)
  }

  return {
    totalCheckInsCount: windowCheckIns.filter(
      (checkIn) => checkIn.status === "COMPLETED" || checkIn.status === "KEPT"
    ).length,
    dateCheckInsMap,
    itemCheckInCountMap,
    itemRecentMap,
  }
}

function groupCheckInsByItem(
  batchCheckIns: Array<{ itemId: string; date: string; status: string }>
) {
  const grouped = new Map<string, Array<{ date: string; status: string }>>()
  for (const c of batchCheckIns) {
    const list = grouped.get(c.itemId)
    if (list) {
      list.push(c)
    } else {
      grouped.set(c.itemId, [c])
    }
  }
  return grouped
}

function resolveDayPrimaryEnergy(
  hasHigh: boolean,
  hasNormal: boolean,
  hasLow: boolean,
  hasRest: boolean
): EnergyLevel | null {
  if (hasHigh) return "HIGH"
  if (hasNormal) return "NORMAL"
  if (hasLow) return "LOW"
  if (hasRest) return "REST"
  return null
}

function buildHeatmapDays(
  heatmapDates: string[],
  todayStr: string,
  dateCheckInsMap: Map<string, HistoryCheckInRow[]>
): GlobalHeatmapDay[] {
  return heatmapDates.map((dateStr, idx) => {
    const checkInsOnDate = dateCheckInsMap.get(dateStr) || []
    let totalCount = 0
    let hasRest = false
    let hasHigh = false
    let hasNormal = false
    let hasLow = false
    let hasLapsed = false
    let hasSkipped = false

    const actions = checkInsOnDate.map((c) => {
      if (c.status === "COMPLETED" || c.status === "KEPT") {
        totalCount++
        if (c.actualEnergy === "HIGH") hasHigh = true
        else if (c.actualEnergy === "LOW") hasLow = true
        else hasNormal = true
      } else if (c.status === "REST") {
        hasRest = true
      } else if (c.status === "LAPSED") {
        hasLapsed = true
      } else if (c.status === "SKIPPED") {
        hasSkipped = true
      }
      return {
        title: c.item.title,
        type: c.item.type,
        ...getActionDetail(c),
      }
    })

    const statusSummary: CheckInStatus | null =
      totalCount > 0
        ? "COMPLETED"
        : hasRest
          ? "REST"
          : hasLapsed
            ? "LAPSED"
            : hasSkipped
              ? "SKIPPED"
              : null

    return {
      dateStr,
      dayOfWeek: (idx % 7) + 1, // 1 is Mon, 7 is Sun
      isToday: dateStr === todayStr,
      isFuture: dateStr > todayStr,
      totalCount,
      hasRest,
      primaryEnergy: resolveDayPrimaryEnergy(
        hasHigh,
        hasNormal,
        hasLow,
        hasRest
      ),
      statusSummary,
      actions,
    }
  })
}

function formatRecentActions(
  latestActions: HistoryCheckInRow[]
): RecentActionRecord[] {
  return latestActions.map((a) => {
    const rawDow = calendarDayOfWeek(a.date)
    return {
      id: a.id,
      itemId: a.itemId,
      title: a.item.title,
      date: a.date,
      dayOfWeekZh: WEEKDAY_NAMES_ZH[rawDow] || "",
      dayOfWeekEn: WEEKDAY_NAMES_EN[rawDow] || "",
      ...getActionDetail(a),
      actionText: a.actionText,
    }
  })
}

async function buildActiveHabitSummaries(
  habitItems: Awaited<ReturnType<typeof getUserItems>>,
  todayStr: string,
  thisWeekDates: string[],
  itemRecentMap: Map<string, Map<string, HistoryCheckInRow>>,
  itemAllTimeCountMap: Map<string, number>,
  item120CheckInsMap: Map<string, Array<{ date: string; status: string }>>
): Promise<{ activeItems: HistoryItemSummary[]; maxCurrentStreak: number }> {
  let maxCurrentStreak = 0

  const activeItems: HistoryItemSummary[] = await Promise.all(
    habitItems.map(async (item) => {
      const streaks = await calculateItemStreaks(item.id, todayStr, {
        item,
        checkIns: item120CheckInsMap.get(item.id) || [],
      })
      const currentStreak =
        item.type === "QUIT_HABIT"
          ? streaks.maintainedDays
          : streaks.rhythmStreak

      if (currentStreak > maxCurrentStreak) {
        maxCurrentStreak = currentStreak
      }

      const itemMap = itemRecentMap.get(item.id)
      const recent7Days = thisWeekDates.map((d, idx) => {
        const c = itemMap?.get(d)
        return {
          date: d,
          dayOfWeek: idx + 1, // 1 is Mon, 7 is Sun
          status: (c?.status as CheckInStatus) || null,
          actualEnergy: (c?.actualEnergy as EnergyLevel) || null,
          isToday: d === todayStr,
          isFuture: d > todayStr,
        }
      })

      return {
        id: item.id,
        title: item.title,
        type: item.type,
        layer: item.layer,
        customCategory: item.category?.name || item.customCategory || null,
        colorCode: item.colorCode,
        actionStreak: streaks.actionStreak,
        rhythmStreak: streaks.rhythmStreak,
        longestActionStreak: streaks.longestActionStreak,
        maintainedDays: streaks.maintainedDays,
        totalCompletedCount: itemAllTimeCountMap.get(item.id) || 0,
        recent7Days,
      }
    })
  )

  activeItems.sort((a, b) => {
    const streakA = a.type === "QUIT_HABIT" ? a.maintainedDays : a.rhythmStreak
    const streakB = b.type === "QUIT_HABIT" ? b.maintainedDays : b.rhythmStreak
    return streakB - streakA || b.totalCompletedCount - a.totalCompletedCount
  })

  return { activeItems, maxCurrentStreak }
}

function mapCompletedTodos(
  recentCompletedTodos: CompletedTodoRow[],
  timeZone: string
): CompletedTodoSummary[] {
  return recentCompletedTodos.map((t) => ({
    id: t.id,
    title: t.title,
    customCategory: t.category?.name || t.customCategory || null,
    categoryIcon: t.category?.icon || null,
    colorCode: t.colorCode,
    completedDate:
      t.checkIns[0]?.date || createdAtCalendarDate(t.updatedAt, timeZone),
    dueDate: t.dueDate,
  }))
}

function determineHistoryStage(
  effectiveSpanDays: number,
  activeDaysCount: number
): { stage: HistoryStage; defaultWindowWeeks: 4 | 8 | 16 } {
  if (effectiveSpanDays >= 42 && activeDaysCount >= 15) {
    return { stage: "MATURE", defaultWindowWeeks: 16 }
  }
  if (effectiveSpanDays >= 14 && activeDaysCount >= 5) {
    return { stage: "FORMING", defaultWindowWeeks: 8 }
  }
  return { stage: "STARTER", defaultWindowWeeks: 4 }
}

export async function getActivityHistoryData(
  userId: string,
  todayStr: string,
  timeZone: string = "UTC"
): Promise<ActivityHistoryData> {
  const thisWeekDates = getCalendarWeekDates(todayStr)
  const currentWeekSunday = thisWeekDates[6]
  const earliestLookbackDate = addCalendarDays(todayStr, -120)

  const habitItemsPromise = getUserItems(userId, {
    type: ["HABIT", "QUIT_HABIT"],
    status: "ACTIVE",
    includeCheckInCount: false,
    includeActionPresets: false,
    includeToolLinks: false,
  })
  const activeDaysPromise = db.$queryRaw<Array<{ count: bigint | number }>>`
    SELECT COUNT(DISTINCT c.date) AS count
    FROM check_ins c
    INNER JOIN items i ON i.id = c.item_id
    WHERE c.user_id = ${userId}
      AND c.date <= ${todayStr}
      AND i.type IN ('HABIT', 'QUIT_HABIT')
  `
  const itemAllTimeCountPromise = db.$queryRaw<
    Array<{ itemId: string; count: bigint | number }>
  >`
    SELECT c.item_id AS "itemId", COUNT(*)::bigint AS count
    FROM check_ins c
    INNER JOIN items i ON i.id = c.item_id
    WHERE c.user_id = ${userId}
      AND c.date <= ${todayStr}
      AND i.type IN ('HABIT', 'QUIT_HABIT')
      AND c.status IN ('COMPLETED', 'KEPT')
    GROUP BY c.item_id
  `
  const totalActionCountPromise = db.$queryRaw<
    Array<{ count: bigint | number }>
  >`
    SELECT COUNT(*)::bigint AS count
    FROM check_ins c
    INNER JOIN items i ON i.id = c.item_id
    WHERE c.user_id = ${userId}
      AND c.date <= ${todayStr}
      AND i.type IN ('HABIT', 'QUIT_HABIT')
  `
  const recentCompletedTodosPromise = db.item.findMany({
    where: {
      userId,
      type: "TODO",
      OR: [
        { status: "COMPLETED" },
        {
          status: "ACTIVE",
          todoRecurrence: { in: ["WEEKLY", "MONTHLY"] },
          checkIns: { some: { status: "COMPLETED" } },
        },
      ],
    },
    include: {
      category: { select: { name: true, icon: true } },
      checkIns: {
        where: { status: "COMPLETED" },
        orderBy: { date: "desc" },
        take: 1,
      },
    },
    orderBy: { updatedAt: "desc" },
    take: 10,
  })
  const earliestCheckInPromise = db.checkIn.findFirst({
    where: {
      userId,
      item: { type: { in: ["HABIT", "QUIT_HABIT"] } },
    },
    orderBy: { date: "asc" },
    select: { date: true },
  })
  const latestActionsPromise = db.checkIn.findMany({
    where: {
      userId,
      item: { type: { in: ["HABIT", "QUIT_HABIT"] } },
    },
    include: {
      item: { select: historyItemSelection },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 6,
  })

  const [habitItems, activeDaysRows, earliestCheckIn] = await Promise.all([
    habitItemsPromise,
    activeDaysPromise,
    earliestCheckInPromise,
  ])
  const effectiveSpanDays = earliestCheckIn
    ? calendarDaysInclusive(earliestCheckIn.date, todayStr)
    : 0
  const activeDaysCount = Number(activeDaysRows[0]?.count ?? 0)
  const stageResult = determineHistoryStage(effectiveSpanDays, activeDaysCount)
  const windowDays = stageResult.defaultWindowWeeks * 7
  const startDateStr = addCalendarDays(currentWeekSunday, -(windowDays - 1))
  const heatmapDates = enumerateCalendarDates(startDateStr, currentWeekSunday)

  const windowCheckInsPromise = db.checkIn.findMany({
    where: {
      userId,
      date: { gte: startDateStr, lte: todayStr },
      item: { type: { in: ["HABIT", "QUIT_HABIT"] } },
    },
    include: {
      item: {
        select: historyItemSelection,
      },
    },
    orderBy: { date: "asc" },
  })
  const batchCheckInsPromise = db.checkIn.findMany({
    where: {
      userId,
      item: {
        type: { in: ["HABIT", "QUIT_HABIT"] },
        status: "ACTIVE",
      },
      date: { gte: earliestLookbackDate, lte: todayStr },
    },
    select: { itemId: true, date: true, status: true },
    orderBy: { date: "desc" },
  })

  const windowIndexPromise = windowCheckInsPromise.then((windowCheckIns) =>
    indexWindowCheckIns(windowCheckIns)
  )
  const itemAllTimeCountMapPromise = itemAllTimeCountPromise.then(
    (rows) => new Map(rows.map((row) => [row.itemId, Number(row.count)]))
  )
  const activeHabitSummariesPromise = Promise.all([
    habitItemsPromise,
    windowIndexPromise,
    itemAllTimeCountMapPromise,
    batchCheckInsPromise,
  ]).then(
    async ([
      habitItems,
      { itemRecentMap },
      itemAllTimeCountMap,
      batchCheckIns,
    ]) =>
      buildActiveHabitSummaries(
        habitItems,
        todayStr,
        thisWeekDates,
        itemRecentMap,
        itemAllTimeCountMap,
        groupCheckInsByItem(batchCheckIns)
      )
  )

  const [totalActionCountRows, recentCompletedTodos, latestActions] =
    await Promise.all([
      totalActionCountPromise,
      recentCompletedTodosPromise,
      latestActionsPromise,
    ])

  const { dateCheckInsMap } = await windowIndexPromise
  const totalCheckIns = Number(totalActionCountRows[0]?.count || 0)

  const heatmapDays = buildHeatmapDays(heatmapDates, todayStr, dateCheckInsMap)
  const thisWeekDays = heatmapDays.slice(-7)
  const recentActions = formatRecentActions(latestActions)
  const { activeItems, maxCurrentStreak } = await activeHabitSummariesPromise
  const completedTodos = mapCompletedTodos(
    recentCompletedTodos as CompletedTodoRow[],
    timeZone
  )

  const { stage, defaultWindowWeeks } = stageResult

  return {
    todayStr,
    stage,
    overview: {
      totalCheckIns,
      activeDaysCount,
      maxCurrentStreak,
      activeHabitsCount: habitItems.length,
      effectiveSpanDays,
      defaultWindowWeeks,
    },
    thisWeekDays,
    recentActions,
    heatmapDays,
    activeItems,
    completedTodos,
  }
}
