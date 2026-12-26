import type { ItemPriority, Layer } from "@/types"

import type { PendingNewItemPayload } from "@/lib/pending-new-item"

export type QuickAddItemType = "HABIT" | "QUIT_HABIT" | "TODO"
export type QuickAddUnitType = "TIME" | "COUNT" | "BINARY"
export type QuickAddFrequency = "DAILY" | "WEEKDAYS" | "3_4_TIMES" | "WEEKENDS"

export type QuickAddFormState = {
  priority: ItemPriority
  locale?: "zh" | "en"
  title: string
  whyPrompt: string
  type: QuickAddItemType
  layer: Layer
  finalCategory: string
  categoryId?: string
  unitType: QuickAddUnitType
  targetAmount: number
  unitLabel: string
  targetFrequency: QuickAddFrequency
  triggerCue: string
  contextTags: string
  highRiskWindow: string
  dueDate: string
  todoRecurring: "ONCE" | "WEEKLY" | "MONTHLY"
  toolUrl: string
}

const FREQUENCY_MAP: Record<
  QuickAddFrequency,
  { days: string; target: number }
> = {
  DAILY: { days: "0,1,2,3,4,5,6", target: 7 },
  WEEKDAYS: { days: "1,2,3,4,5", target: 5 },
  "3_4_TIMES": { days: "3_4_DAYS", target: 4 },
  WEEKENDS: { days: "0,6", target: 2 },
}

const ITEM_COLOR_MAP: Record<QuickAddItemType, string> = {
  HABIT: "#10B981",
  QUIT_HABIT: "#EA580C",
  TODO: "#2563EB",
}

function resolveDefaultUnitLabel(
  unitType: QuickAddUnitType,
  zh: boolean
): string {
  if (unitType === "TIME") return zh ? "分钟" : "minutes"
  return zh ? "个" : "items"
}

function formatHabitStepTargets(
  unitType: QuickAddUnitType,
  targetAmount: number,
  unitLabel: string,
  zh: boolean
) {
  if (unitType === "BINARY") {
    return {
      high: zh ? "深度完成" : "A deeper session",
      normal: zh ? "标准完成" : "Completed",
      low: zh ? "3分钟微行动" : "A small step",
    }
  }

  const base = targetAmount || 20
  return {
    high: `${Math.round(base * 1.2)} ${unitLabel}`,
    normal: `${base} ${unitLabel}`,
    low: `${Math.max(1, Math.round(base * 0.3))} ${unitLabel}`,
  }
}

function buildHabitFields(
  state: QuickAddFormState,
  zh: boolean
): Partial<PendingNewItemPayload> {
  const frequency = FREQUENCY_MAP[state.targetFrequency]
  const effectiveUnitLabel =
    state.unitLabel.trim() || resolveDefaultUnitLabel(state.unitType, zh)
  const effectiveTarget =
    state.unitType === "BINARY" ? null : Number(state.targetAmount) || 1
  const unitMeta = JSON.stringify({
    unitType: state.unitType,
    targetAmount: effectiveTarget,
    unitLabel: effectiveUnitLabel,
  })
  const trimmedCue = state.triggerCue.trim()
  const triggerPrefix = trimmedCue
    ? zh
      ? `[触发：${trimmedCue}] `
      : `[Cue: ${trimmedCue}] `
    : ""
  const title = state.title.trim()
  const stepTargets = formatHabitStepTargets(
    state.unitType,
    state.targetAmount,
    effectiveUnitLabel,
    zh
  )

  return {
    frequencyDays: frequency.days,
    targetPerWeek: frequency.target,
    triggerCue: trimmedCue || null,
    unitType: state.unitType,
    targetAmount: effectiveTarget,
    unitLabel: state.unitType === "BINARY" ? null : effectiveUnitLabel,
    actionPresets: [
      {
        energyLevel: "HIGH",
        actionText: `${triggerPrefix}${zh ? "充沛推进" : "More energy"}：${title} (${stepTargets.high})`,
        description: unitMeta,
      },
      {
        energyLevel: "NORMAL",
        actionText: `${triggerPrefix}${zh ? "标准执行" : "Regular pace"}：${title} (${stepTargets.normal})`,
        description: unitMeta,
      },
      {
        energyLevel: "LOW",
        actionText: `${zh ? "微小连接" : "Small step"}：${title} (${stepTargets.low})`,
        description: unitMeta,
      },
      {
        energyLevel: "REST",
        actionText: zh ? "有意识休整恢复与蓄能" : "Rest and recharge",
        description: unitMeta,
      },
    ],
  }
}

function buildQuitHabitFields(
  state: QuickAddFormState,
  zh: boolean
): Partial<PendingNewItemPayload> {
  const trimmedContext = state.contextTags.trim()
  const trimmedWindow = state.highRiskWindow.trim()
  const contextDescription = trimmedContext
    ? `${zh ? "情境诱因" : "Trigger"}：${trimmedContext}`
    : ""
  const windowDescription = trimmedWindow
    ? `${zh ? "高风险时段" : "High-risk time"}：${trimmedWindow}`
    : ""

  return {
    quitContext: trimmedContext || null,
    highRiskWindow: trimmedWindow || null,
    actionPresets: [
      {
        energyLevel: "HIGH",
        actionText: zh
          ? "全天平稳自律，无冲动发生"
          : "Notice and manage urges throughout the day",
      },
      {
        energyLevel: "NORMAL",
        actionText: windowDescription
          ? `${zh ? "重点注意" : "Pay attention to"} ${windowDescription}`
          : zh
            ? "识别诱因并主动远离"
            : "Notice triggers and step away",
      },
      {
        energyLevel: "LOW",
        actionText: contextDescription
          ? zh
            ? `在 ${contextDescription} 中保持觉察与停顿`
            : `Pause and notice: ${contextDescription}`
          : zh
            ? "觉察当下冲动，深呼吸暂停"
            : "Notice the urge, breathe and pause",
      },
      {
        energyLevel: "REST",
        actionText: zh ? "身心放松与主动减压" : "Take time to relax and unwind",
      },
    ],
  }
}

function buildTodoFields(
  state: QuickAddFormState
): Partial<PendingNewItemPayload> {
  return {
    dueDate: state.dueDate || undefined,
    todoRecurrence: state.todoRecurring,
  }
}

export function buildQuickAddItemPayload(
  state: QuickAddFormState
): PendingNewItemPayload {
  const zh = state.locale !== "en"
  const typeFields =
    state.type === "HABIT"
      ? buildHabitFields(state, zh)
      : state.type === "QUIT_HABIT"
        ? buildQuitHabitFields(state, zh)
        : buildTodoFields(state)

  const trimmedToolUrl = state.toolUrl.trim()

  return {
    priority: state.priority,
    title: state.title.trim(),
    whyPrompt: state.whyPrompt.trim() || undefined,
    type: state.type,
    layer: state.layer,
    customCategory: state.finalCategory,
    categoryId: state.categoryId,
    colorCode: ITEM_COLOR_MAP[state.type],
    ...typeFields,
    ...(trimmedToolUrl
      ? {
          toolLinks: [
            {
              title: zh ? "打开关联工具" : "Open linked tool",
              url: trimmedToolUrl,
            },
          ],
        }
      : {}),
  }
}
