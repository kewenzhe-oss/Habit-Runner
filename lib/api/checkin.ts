import {
  CheckInStatus,
  EnergyLevel,
  TodayDashboardData,
  TodayItemDTO,
} from "@/types"
import { Prisma } from "@prisma/client"
import type { CheckIn, CheckInMutation } from "@prisma/client"

import { CheckInMutationConflictError } from "@/lib/api/checkin-error"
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

const CHECK_IN_MUTATION_RETENTION_MS = 24 * 60 * 60 * 1000

type CheckInMutationOperation = "UPSERT" | "DELETE"

type DeleteCheckInResult = {
  deleted: true
  date: string
  updatedAt: string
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
type CheckInRecordData = {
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

type CheckInDbClient = Prisma.TransactionClient | typeof db

function createRequestFingerprint(
  date: string,
  data: CheckInRecordData,
  expectedCheckInId?: string | null,
  expectedVersion?: number | null,
  expectedUpdatedAt?: string | null
) {
  return JSON.stringify({
    date,
    expectedCheckInId: expectedCheckInId ?? null,
    expectedVersion: expectedVersion ?? null,
    expectedUpdatedAt: expectedUpdatedAt ?? null,
    status: data.status,
    plannedEnergy: data.plannedEnergy ?? null,
    actualEnergy: data.actualEnergy ?? null,
    actionText: data.actionText ?? null,
    actualAmount: data.actualAmount ?? null,
    completionRate: data.completionRate ?? null,
    restReasonTag: data.restReasonTag ?? null,
    notes: data.notes ?? null,
    nextIntent: data.nextIntent ?? null,
  })
}

function getCheckInUpdateData(data: CheckInRecordData) {
  return {
    status: data.status,
    plannedEnergy: data.plannedEnergy ?? null,
    actualEnergy: data.actualEnergy ?? null,
    actionText: data.actionText ?? null,
    actualAmount: data.actualAmount ?? null,
    completionRate: data.completionRate ?? null,
    restReasonTag: data.restReasonTag ?? null,
    notes: data.notes ?? null,
    nextIntent: data.nextIntent ?? null,
    version: { increment: 1 },
    updatedAt: new Date(),
  }
}

function getCheckInCreateData(
  userId: string,
  itemId: string,
  date: string,
  data: CheckInRecordData
) {
  return {
    userId,
    itemId,
    date,
    version: 1,
    status: data.status,
    plannedEnergy: data.plannedEnergy,
    actualEnergy: data.actualEnergy,
    actionText: data.actionText,
    actualAmount: data.actualAmount,
    completionRate: data.completionRate,
    restReasonTag: data.restReasonTag,
    notes: data.notes,
    nextIntent: data.nextIntent,
  }
}

async function replaceCheckInIfUnchanged(
  client: CheckInDbClient,
  userId: string,
  itemId: string,
  date: string,
  data: CheckInRecordData,
  expectedUpdatedAt: string | null,
  expectedVersion?: number | null,
  expectedCheckInId?: string | null
): Promise<CheckIn> {
  const current = await client.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
  })

  const expectsNewRecord =
    expectedCheckInId === null ||
    (expectedCheckInId === undefined &&
      (expectedVersion === null ||
        (expectedVersion === undefined && expectedUpdatedAt === null)))
  if (expectsNewRecord) {
    if (current) throw new CheckInMutationConflictError()

    try {
      return await client.checkIn.create({
        data: getCheckInCreateData(userId, itemId, date, data),
      })
    } catch (error: unknown) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new CheckInMutationConflictError()
      }
      throw error
    }
  }

  if (
    expectedCheckInId === undefined &&
    typeof expectedUpdatedAt !== "string"
  ) {
    throw new CheckInMutationConflictError()
  }

  if (expectedVersion !== undefined) {
    if (
      !current ||
      (expectedCheckInId !== undefined && current.id !== expectedCheckInId) ||
      current.version !== expectedVersion
    ) {
      throw new CheckInMutationConflictError()
    }
  } else if (
    !current ||
    (expectedCheckInId !== undefined && current.id !== expectedCheckInId) ||
    expectedUpdatedAt === null ||
    current.updatedAt.toISOString() !==
      new Date(expectedUpdatedAt).toISOString()
  ) {
    throw new CheckInMutationConflictError()
  }

  const result = await client.checkIn.updateMany({
    where: {
      itemId,
      date,
      ...(expectedCheckInId !== undefined ? { id: expectedCheckInId } : {}),
      ...(expectedVersion !== undefined
        ? { version: expectedVersion }
        : { updatedAt: current.updatedAt }),
    },
    data: getCheckInUpdateData(data),
  })
  if (result.count !== 1) {
    throw new CheckInMutationConflictError()
  }

  const updated = await client.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
  })
  if (!updated) throw new CheckInMutationConflictError()
  return updated
}

function createDeleteRequestFingerprint(
  date: string,
  expectedCheckInId?: string | null,
  expectedVersion?: number | null,
  expectedUpdatedAt?: string | null
) {
  return JSON.stringify({
    operation: "DELETE",
    date,
    expectedCheckInId: expectedCheckInId ?? null,
    expectedVersion: expectedVersion ?? null,
    expectedUpdatedAt: expectedUpdatedAt ?? null,
  })
}

function serializeCheckIn(checkIn: CheckIn): string {
  return JSON.stringify(checkIn)
}

function hydrateCheckIn(value: string): CheckIn {
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== "object") {
    throw new CheckInMutationConflictError(
      "Stored check-in result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  const record = parsed as Record<string, unknown>
  if (
    typeof record.id !== "string" ||
    typeof record.updatedAt !== "string" ||
    typeof record.createdAt !== "string"
  ) {
    throw new CheckInMutationConflictError(
      "Stored check-in result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  const updatedAt = new Date(record.updatedAt)
  const createdAt = new Date(record.createdAt)
  if (Number.isNaN(updatedAt.getTime()) || Number.isNaN(createdAt.getTime())) {
    throw new CheckInMutationConflictError(
      "Stored check-in result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  return { ...record, createdAt, updatedAt } as unknown as CheckIn
}

function hydrateDeleteResult(value: string): DeleteCheckInResult {
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== "object") {
    throw new CheckInMutationConflictError(
      "Stored deletion result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  const record = parsed as Record<string, unknown>
  if (
    record.deleted !== true ||
    typeof record.date !== "string" ||
    typeof record.updatedAt !== "string" ||
    Number.isNaN(new Date(record.updatedAt).getTime())
  ) {
    throw new CheckInMutationConflictError(
      "Stored deletion result is invalid",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  return {
    deleted: true,
    date: record.date,
    updatedAt: record.updatedAt,
  }
}

async function readCheckInMutationReceipt(
  client: CheckInDbClient,
  userId: string,
  itemId: string,
  date: string,
  mutationId: string,
  operation: CheckInMutationOperation,
  requestFingerprint: string
): Promise<CheckInMutation | null> {
  const receipt = await client.checkInMutation.findUnique({
    where: { id: mutationId },
  })
  if (!receipt) return null

  if (
    receipt.userId !== userId ||
    receipt.itemId !== itemId ||
    receipt.date !== date ||
    receipt.operation !== operation ||
    receipt.requestFingerprint !== requestFingerprint
  ) {
    throw new CheckInMutationConflictError(
      "Idempotency key was already used for a different check-in write",
      "IDEMPOTENCY_CONFLICT"
    )
  }

  if (
    Date.now() - receipt.createdAt.getTime() >
    CHECK_IN_MUTATION_RETENTION_MS
  ) {
    throw new CheckInMutationConflictError(
      "Idempotency key has expired",
      "IDEMPOTENCY_CONFLICT"
    )
  }
  if (!receipt.resultJson || !receipt.resultUpdatedAt) {
    throw new CheckInMutationConflictError(
      "A previous check-in write did not finish",
      "IDEMPOTENCY_IN_PROGRESS"
    )
  }

  return receipt
}

async function replayCheckInMutation(
  client: CheckInDbClient,
  itemId: string,
  date: string,
  receipt: CheckInMutation
): Promise<CheckIn> {
  const checkIn = await client.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
  })
  const stored = receipt.resultJson ? hydrateCheckIn(receipt.resultJson) : null
  if (!checkIn || !stored || checkIn.id !== stored.id) {
    throw new CheckInMutationConflictError()
  }
  if (checkIn.version !== stored.version) {
    throw new CheckInMutationConflictError()
  }
  return stored
}

async function replayDeleteMutation(
  client: CheckInDbClient,
  itemId: string,
  receipt: CheckInMutation
): Promise<DeleteCheckInResult> {
  const checkIn = await client.checkIn.findUnique({
    where: { itemId_date: { itemId, date: receipt.date } },
    select: { id: true },
  })
  if (checkIn) {
    throw new CheckInMutationConflictError()
  }
  return hydrateDeleteResult(receipt.resultJson!)
}

async function removeExpiredMutationReceipts(client: CheckInDbClient) {
  await client.checkInMutation.deleteMany({
    where: {
      createdAt: {
        lt: new Date(Date.now() - CHECK_IN_MUTATION_RETENTION_MS),
      },
    },
  })
}

async function saveMutationReceiptResult(
  client: CheckInDbClient,
  mutationId: string,
  resultJson: string,
  resultUpdatedAt: Date
) {
  await client.checkInMutation.update({
    where: { id: mutationId },
    data: {
      resultJson,
      resultUpdatedAt,
    },
  })
}

async function recordCheckIn(
  userId: string,
  itemId: string,
  date: string,
  data: CheckInRecordData,
  options: {
    mutationId?: string
    expectedCheckInId?: string | null
    expectedVersion?: number | null
    expectedUpdatedAt?: string | null
  } = {}
) {
  const { mutationId, expectedCheckInId, expectedVersion, expectedUpdatedAt } =
    options
  if (!mutationId) {
    return await replaceCheckInIfUnchanged(
      db,
      userId,
      itemId,
      date,
      data,
      expectedUpdatedAt ?? null,
      expectedVersion,
      expectedCheckInId
    )
  }

  const requestFingerprint = createRequestFingerprint(
    date,
    data,
    expectedCheckInId,
    expectedVersion,
    expectedUpdatedAt
  )
  const write = async (client: CheckInDbClient) => {
    const receipt = await readCheckInMutationReceipt(
      client,
      userId,
      itemId,
      date,
      mutationId,
      "UPSERT",
      requestFingerprint
    )
    if (receipt) {
      return replayCheckInMutation(client, itemId, date, receipt)
    }

    await removeExpiredMutationReceipts(client)
    await client.checkInMutation.create({
      data: {
        id: mutationId,
        userId,
        itemId,
        date,
        operation: "UPSERT",
        requestFingerprint,
      },
    })
    const checkIn = await replaceCheckInIfUnchanged(
      client,
      userId,
      itemId,
      date,
      data,
      expectedUpdatedAt ?? null,
      expectedVersion,
      expectedCheckInId
    )
    await saveMutationReceiptResult(
      client,
      mutationId,
      serializeCheckIn(checkIn),
      checkIn.updatedAt
    )
    return checkIn
  }

  try {
    return await db.$transaction(write)
  } catch (error: unknown) {
    if (error instanceof CheckInMutationConflictError) throw error

    // A concurrent replay can lose the unique-key insert race after the other
    // transaction commits. Resolve that request from the committed result.
    const receipt = await readCheckInMutationReceipt(
      db,
      userId,
      itemId,
      date,
      mutationId,
      "UPSERT",
      requestFingerprint
    ).catch(() => null)
    if (receipt) {
      return replayCheckInMutation(db, itemId, date, receipt)
    }
    throw error
  }
}

const ARCHIVED_ITEM_ERROR = "Archived items cannot record check-ins"
const PRECREATION_CHECKIN_ERROR = "Check-in date cannot be before item creation"

function assertHabitCheckInDate(
  item: { createdAt: Date; status: string },
  date: string,
  timeZone: string
) {
  if (item.status === "ARCHIVED") {
    throw new Error(ARCHIVED_ITEM_ERROR)
  }
  if (date < createdAtCalendarDate(item.createdAt, timeZone)) {
    throw new Error(PRECREATION_CHECKIN_ERROR)
  }
}

export async function recordHabitCheckIn(
  userId: string,
  itemId: string,
  date: string,
  input: HabitCheckInInput,
  options: {
    timeZone?: string
    streakAsOfDate?: string
    mutationId?: string
    expectedCheckInId?: string | null
    expectedVersion?: number | null
    expectedUpdatedAt?: string | null
    locale?: "zh" | "en"
  } = {}
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "HABIT")
    throw new Error("Item type does not support habit check-ins")
  assertHabitCheckInDate(item, date, options.timeZone || "UTC")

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
          options.locale || "zh"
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
    deriveHabitCheckIn(metric, input, options.locale || "zh"),
    {
      mutationId: options.mutationId,
      expectedCheckInId: options.expectedCheckInId,
      expectedVersion: options.expectedVersion,
      expectedUpdatedAt: options.expectedUpdatedAt,
    }
  )
  // The write has succeeded. Optional display metrics must not turn a saved
  // record into a failed response if the follow-up read is unavailable.
  const streaks = await calculateItemStreaks(
    itemId,
    options.streakAsOfDate || date,
    { item }
  ).catch(() => undefined)
  const current = await db.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
    select: { version: true },
  })
  if (current?.version !== checkIn.version) return { ...checkIn }
  return { ...checkIn, streaks }
}

export async function recordQuitStatus(
  userId: string,
  itemId: string,
  date: string,
  status: "KEPT" | "LAPSED",
  notes?: string,
  options: {
    timeZone?: string
    streakAsOfDate?: string
    mutationId?: string
    expectedCheckInId?: string | null
    expectedVersion?: number | null
    expectedUpdatedAt?: string | null
  } = {}
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "QUIT_HABIT") {
    throw new Error("Item type does not support quit-habit check-ins")
  }
  assertHabitCheckInDate(item, date, options.timeZone || "UTC")
  const checkIn = await recordCheckIn(
    userId,
    itemId,
    date,
    { status, notes },
    {
      mutationId: options.mutationId,
      expectedCheckInId: options.expectedCheckInId,
      expectedVersion: options.expectedVersion,
      expectedUpdatedAt: options.expectedUpdatedAt,
    }
  )
  const streaks = await calculateItemStreaks(
    itemId,
    options.streakAsOfDate || date,
    { item }
  ).catch(() => undefined)
  const current = await db.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
    select: { version: true },
  })
  if (current?.version !== checkIn.version) return { ...checkIn }
  return { ...checkIn, streaks }
}

export async function deleteHabitCheckIn(
  userId: string,
  itemId: string,
  date: string,
  options: {
    streakAsOfDate?: string
    mutationId?: string
    expectedCheckInId?: string | null
    expectedVersion?: number | null
    expectedUpdatedAt?: string | null
  } = {}
) {
  const item = await db.item.findFirst({ where: { id: itemId, userId } })
  if (!item) throw new Error("Item not found or unauthorized")
  if (item.type !== "HABIT" && item.type !== "QUIT_HABIT") {
    throw new Error("Item type does not support habit check-ins")
  }

  const requestFingerprint = options.mutationId
    ? createDeleteRequestFingerprint(
        date,
        options.expectedCheckInId,
        options.expectedVersion,
        options.expectedUpdatedAt
      )
    : null
  const write = async (tx: CheckInDbClient) => {
    if (options.mutationId && requestFingerprint) {
      const receipt = await readCheckInMutationReceipt(
        tx,
        userId,
        itemId,
        date,
        options.mutationId,
        "DELETE",
        requestFingerprint
      )
      if (receipt) {
        return replayDeleteMutation(tx, itemId, receipt)
      }

      await removeExpiredMutationReceipts(tx)
      await tx.checkInMutation.create({
        data: {
          id: options.mutationId,
          userId,
          itemId,
          date,
          operation: "DELETE",
          requestFingerprint,
        },
      })
    }

    const hasExpectedRecord =
      typeof options.expectedCheckInId === "string" ||
      typeof options.expectedVersion === "number" ||
      typeof options.expectedUpdatedAt === "string"
    const hasRevision =
      typeof options.expectedVersion === "number" ||
      typeof options.expectedUpdatedAt === "string"
    const hasRecordIdentity =
      typeof options.expectedCheckInId === "string" ||
      typeof options.expectedUpdatedAt === "string"
    const current = await tx.checkIn.findUnique({
      where: { itemId_date: { itemId, date } },
      select: { id: true },
    })
    if (current && (!hasExpectedRecord || !hasRevision || !hasRecordIdentity)) {
      throw new CheckInMutationConflictError()
    }

    const deleted = await tx.checkIn.deleteMany({
      where: {
        itemId,
        userId,
        date,
        ...(typeof options.expectedCheckInId === "string"
          ? { id: options.expectedCheckInId }
          : {}),
        ...(typeof options.expectedVersion === "number"
          ? { version: options.expectedVersion }
          : typeof options.expectedUpdatedAt === "string"
            ? { updatedAt: new Date(options.expectedUpdatedAt) }
            : {}),
      },
    })
    if (hasExpectedRecord && deleted.count !== 1) {
      throw new CheckInMutationConflictError()
    }

    const updatedItem = await tx.item.update({
      where: { id: itemId },
      data: { updatedAt: new Date() },
    })
    const result: DeleteCheckInResult = {
      deleted: true,
      date,
      updatedAt: updatedItem.updatedAt.toISOString(),
    }

    if (options.mutationId) {
      await saveMutationReceiptResult(
        tx,
        options.mutationId,
        JSON.stringify(result),
        updatedItem.updatedAt
      )
    }
    return result
  }

  let result: DeleteCheckInResult
  try {
    result = await db.$transaction(write)
  } catch (error: unknown) {
    if (error instanceof CheckInMutationConflictError) throw error
    if (!options.mutationId || !requestFingerprint) throw error

    const receipt = await readCheckInMutationReceipt(
      db,
      userId,
      itemId,
      date,
      options.mutationId,
      "DELETE",
      requestFingerprint
    ).catch(() => null)
    if (receipt) {
      result = await replayDeleteMutation(db, itemId, receipt)
    } else {
      throw error
    }
  }

  const streaks = await calculateItemStreaks(
    itemId,
    options.streakAsOfDate || date,
    { item }
  ).catch(() => undefined)
  const concurrentlyRecreated = await db.checkIn.findUnique({
    where: { itemId_date: { itemId, date } },
    select: { id: true },
  })
  if (concurrentlyRecreated) return result
  return {
    ...result,
    streaks,
  }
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
  version: number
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
            date: monthlySlice.date,
            itemId: item.id,
            version: 0,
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
          date: checkIn.date,
          version: checkIn.version,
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
