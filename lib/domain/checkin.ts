import type { EnergyLevel } from "@/types"

export type HabitUnitType = "TIME" | "COUNT" | "BINARY"

export function isRhythmCheckInStatus(status?: string | null): boolean {
  return status === "COMPLETED" || status === "KEPT" || status === "REST"
}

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
  notes?: string | null
  nextIntent?: string | null
}

export function normalizeUnitType(unitType?: string | null): HabitUnitType {
  return unitType === "TIME" || unitType === "COUNT" || unitType === "BINARY"
    ? unitType
    : "BINARY"
}

export function getHabitRecordingUnit(
  item:
    | (HabitMetricConfig & {
        actionPresets: Array<{
          energyLevel: string
          actionText: string
          description: string | null
        }>
      })
    | null,
  locale: "zh" | "en"
): { unitType: HabitUnitType; targetAmount: number; unitLabel: string } {
  const defaultUnitLabel = locale === "zh" ? "分钟" : "minutes"
  const normalPreset = item?.actionPresets.find(
    (preset) => preset.energyLevel === "NORMAL"
  )
  let presetConfig:
    | { unitType: HabitUnitType; targetAmount: number; unitLabel: string }
    | undefined

  if (normalPreset?.description) {
    try {
      const preset = JSON.parse(normalPreset.description)
      if (preset?.unitType && preset.targetAmount > 0 && preset.unitLabel) {
        presetConfig = {
          unitType: normalizeUnitType(preset.unitType),
          targetAmount: preset.targetAmount,
          unitLabel: preset.unitLabel,
        }
      }
    } catch {
      // Older presets can store a plain-text description.
    }
  }

  if (item?.unitType || presetConfig) {
    const unitType = normalizeUnitType(item?.unitType || presetConfig?.unitType)
    const compatiblePreset =
      presetConfig?.unitType === unitType ? presetConfig : undefined
    return {
      unitType,
      targetAmount:
        item?.targetAmount ||
        compatiblePreset?.targetAmount ||
        (unitType === "BINARY" ? 1 : 20),
      unitLabel:
        item?.unitLabel ||
        compatiblePreset?.unitLabel ||
        (unitType === "TIME"
          ? defaultUnitLabel
          : locale === "zh"
            ? "次"
            : "times"),
    }
  }

  const text = normalPreset?.actionText || item?.title || ""
  const timeMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(分钟|小时|min(?:ute)?s?\b|hours?\b)/i
  )
  if (timeMatch || /分钟|小时|\bmin(?:ute)?s?\b|\bhours?\b/i.test(text)) {
    return {
      unitType: "TIME",
      targetAmount: Number(timeMatch?.[1]) || 20,
      unitLabel: timeMatch?.[2] || defaultUnitLabel,
    }
  }

  const countMatch = text.match(
    /(\d+(?:\.\d+)?)\s*(个|组|页|次|pages?\b|reps?\b|sets?\b|times?\b)/i
  )
  if (countMatch) {
    return {
      unitType: "COUNT",
      targetAmount: Number(countMatch[1]) || 10,
      unitLabel: countMatch[2],
    }
  }

  return {
    unitType: "BINARY",
    targetAmount: 1,
    unitLabel: locale === "zh" ? "次" : "times",
  }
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
  const rawCompletionRate =
    actualAmount === 0 ? 0 : (actualAmount / targetAmount) * 100
  const completionRate = Number.isFinite(rawCompletionRate)
    ? Math.min(2_000_000_000, Math.max(0, Math.round(rawCompletionRate)))
    : 2_000_000_000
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
    notes: input.notes?.trim() || null,
    nextIntent: input.nextIntent?.trim() || null,
  }
}
