import type { EnergyLevel, TodayItemDTO } from "@/types"

import { isRhythmCheckInStatus } from "@/lib/domain/checkin"

export type DashboardItemPatch = Partial<TodayItemDTO> | null
export type MutateDashboardItem = (
  item: TodayItemDTO,
  optimistic: DashboardItemPatch,
  save: () => Promise<DashboardItemPatch>
) => Promise<void>

export class DashboardMutationConflictError extends Error {
  constructor() {
    super("Another update is already in progress for this item")
    this.name = "DashboardMutationConflictError"
  }
}

export function isTodoCompleted(item: TodayItemDTO) {
  return (
    item.status === "COMPLETED" ||
    ((item.todoRecurrence === "WEEKLY" || item.todoRecurrence === "MONTHLY") &&
      item.todayCheckIn?.status === "COMPLETED")
  )
}

export function isHabitCompleteForToday(item: TodayItemDTO) {
  return (
    isRhythmCheckInStatus(item.todayCheckIn?.status) ||
    Boolean(item.isWeeklyTargetMet && item.weeklyTarget != null)
  )
}

export function isHabitRecordedForToday(item: TodayItemDTO) {
  return (
    Boolean(item.todayCheckIn) ||
    Boolean(item.isWeeklyTargetMet && item.weeklyTarget != null)
  )
}

export function isProvisionalCheckIn(item: TodayItemDTO) {
  const id = item.todayCheckIn?.id
  return id === `pending-${item.id}` || id === `pending-restore-${item.id}`
}

export function isHabitInTodayFocus(item: TodayItemDTO) {
  return (
    item.type === "QUIT_HABIT" ||
    Boolean(item.todayCheckIn) ||
    Boolean(item.isWeeklyTargetMet) ||
    item.isScheduledToday !== false
  )
}

export function recommendForEnergy(
  item: TodayItemDTO,
  energy: EnergyLevel
): TodayItemDTO {
  const preset =
    item.actionPresets.find((p) => p.energyLevel === energy) ||
    item.actionPresets.find((p) => p.energyLevel === "NORMAL")
  return {
    ...item,
    recommendedAction: preset?.actionText || item.title,
    recommendedTool:
      item.toolLinks.find((t) => t.energyLevel === energy) ||
      item.toolLinks.find((t) => !t.energyLevel) ||
      item.toolLinks[0] ||
      null,
  }
}

export function checkInPatch(
  item: TodayItemDTO,
  date: string | undefined,
  checkIn: NonNullable<TodayItemDTO["todayCheckIn"]>,
  streaks?: Partial<
    Pick<TodayItemDTO, "actionStreak" | "rhythmStreak" | "maintainedDays">
  >
): DashboardItemPatch {
  return {
    todayCheckIn: checkIn,
    recent7Days: item.recent7Days?.map((day) =>
      day.date === date
        ? { ...day, status: checkIn.status, actualEnergy: checkIn.actualEnergy }
        : day
    ),
    ...streaks,
  }
}

export function clearCheckInPatch(
  item: TodayItemDTO,
  date: string | undefined,
  streaks?: Partial<
    Pick<TodayItemDTO, "actionStreak" | "rhythmStreak" | "maintainedDays">
  >,
  updatedAt?: string
): DashboardItemPatch {
  return {
    todayCheckIn: null,
    ...(updatedAt ? { updatedAt } : {}),
    recent7Days: item.recent7Days?.map((day) =>
      day.date === date ? { ...day, status: null, actualEnergy: null } : day
    ),
    ...streaks,
  }
}
