import type { EnergyLevel } from "@/types"

export type HabitUnitType = "TIME" | "COUNT" | "BINARY"

export type HabitMetricConfig = {
  title: string
  unitType?: string | null
  targetAmount?: number | null
  unitLabel?: string | null
}

export type HabitCheckInInput = {
  actualAmount?: number | null
  restReasonTag?: string | null
  notes?: string
  nextIntent?: string
}

export type DerivedHabitCheckIn = {
  status: "COMPLETED" | "REST"
  actualEnergy: EnergyLevel
  actionText: string
  actualAmount: number
  completionRate: number
  restReasonTag: string | null
  notes?: string
  nextIntent?: string
}

export function normalizeUnitType(unitType?: string | null): HabitUnitType {
  return unitType === "TIME" || unitType === "COUNT" || unitType === "BINARY"
    ? unitType
    : "BINARY"
}

function validateActualAmount(rawAmount: number): number {
  if (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 1_000_000) {
    throw new Error(
      "Actual amount must be a finite number between 0 and 1,000,000"
    )
  }
  return rawAmount
}

export function resolveActualEnergy(
  unitType: HabitUnitType,
  actualAmount: number,
  completionRate: number
): EnergyLevel {
  if (actualAmount === 0) return "REST"
  if (unitType === "BINARY") return "NORMAL"
  if (completionRate >= 120) return "HIGH"
  if (completionRate >= 80) return "NORMAL"
  return "LOW"
}

function formatHabitActionText(
  title: string,
  unitType: HabitUnitType,
  actualEnergy: EnergyLevel,
  actualAmount: number,
  completionRate: number,
  unitLabel: string,
  restReasonTag: string | null
): string {
  if (actualEnergy === "REST") {
    return `今日休整：${restReasonTag}`
  }
  if (unitType === "BINARY") {
    return `已完成：${title}`
  }
  return `完成 ${actualAmount} ${unitLabel} (${completionRate}% ${actualEnergy})`
}

export function deriveHabitCheckIn(
  item: HabitMetricConfig,
  input: HabitCheckInInput
): DerivedHabitCheckIn {
  const unitType = normalizeUnitType(item.unitType)
  const targetAmount =
    typeof item.targetAmount === "number" && item.targetAmount > 0
      ? item.targetAmount
      : 1
  const rawAmount = validateActualAmount(
    input.actualAmount ?? (unitType === "BINARY" ? 1 : targetAmount)
  )

  const actualAmount =
    unitType === "BINARY" ? (rawAmount > 0 ? 1 : 0) : rawAmount
  const completionRate =
    actualAmount === 0 ? 0 : Math.round((actualAmount / targetAmount) * 100)
  const actualEnergy = resolveActualEnergy(
    unitType,
    actualAmount,
    completionRate
  )

  const isRest = actualEnergy === "REST"
  const restReasonTag = isRest
    ? input.restReasonTag?.trim() || "有意识休整恢复"
    : null
  const unitLabel =
    item.unitLabel?.trim() || (unitType === "TIME" ? "分钟" : "次")

  return {
    status: isRest ? "REST" : "COMPLETED",
    actualEnergy,
    actionText: formatHabitActionText(
      item.title,
      unitType,
      actualEnergy,
      actualAmount,
      completionRate,
      unitLabel,
      restReasonTag
    ),
    actualAmount,
    completionRate,
    restReasonTag,
    notes: input.notes?.trim() || undefined,
    nextIntent: input.nextIntent?.trim() || undefined,
  }
}
