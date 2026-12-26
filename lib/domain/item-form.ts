import type { ItemDetailDTO } from "@/types"

import { fetchWithNetworkRetry } from "@/lib/api/fetch"
import { MAX_HABIT_ACTUAL_AMOUNT } from "@/lib/config/habit"
import type {
  QuickAddFrequency,
  QuickAddItemType,
  QuickAddUnitType,
} from "@/lib/domain/quick-add-item"
import type { PendingNewItemPayload } from "@/lib/pending-new-item"

export function frequencyFromDays(
  frequencyDays?: string | null
): QuickAddFrequency {
  if (frequencyDays === "1,2,3,4,5") return "WEEKDAYS"
  if (frequencyDays === "3_4_DAYS") return "3_4_TIMES"
  if (frequencyDays === "0,6") return "WEEKENDS"
  return "DAILY"
}

export function inferInitialUnitConfig(
  source: ItemDetailDTO | PendingNewItemPayload | undefined,
  locale: "zh" | "en"
): { unitType: QuickAddUnitType; targetAmount: number; unitLabel: string } {
  if (source?.unitType) {
    return {
      unitType: source.unitType as QuickAddUnitType,
      targetAmount:
        source.targetAmount || (source.unitType === "BINARY" ? 1 : 20),
      unitLabel:
        source.unitLabel ||
        (source.unitType === "TIME"
          ? locale === "zh"
            ? "分钟"
            : "minutes"
          : locale === "zh"
            ? "个"
            : "items"),
    }
  }

  const normalPreset = source?.actionPresets?.find(
    (p) => p.energyLevel === "NORMAL"
  )
  if (normalPreset?.description) {
    try {
      const parsed = JSON.parse(normalPreset.description)
      if (parsed.unitType) return parsed
    } catch {
      // ignore invalid preset metadata
    }
  }

  return {
    unitType: "TIME",
    targetAmount: 20,
    unitLabel: locale === "zh" ? "分钟" : "minutes",
  }
}

export function validateItemFormFields(params: {
  title: string
  type: QuickAddItemType
  unitType: QuickAddUnitType
  targetAmount: string
  toolUrl: string
  locale: "zh" | "en"
  titleRequiredMessage: string
}): {
  field: "title" | "targetAmount" | "toolUrl"
  message: string
} | null {
  const {
    title,
    type,
    unitType,
    targetAmount,
    toolUrl,
    locale,
    titleRequiredMessage,
  } = params

  if (!title.trim()) {
    return { field: "title", message: titleRequiredMessage }
  }

  if (
    type === "HABIT" &&
    unitType !== "BINARY" &&
    (!targetAmount ||
      !Number.isFinite(Number(targetAmount)) ||
      Number(targetAmount) <= 0 ||
      Number(targetAmount) > MAX_HABIT_ACTUAL_AMOUNT)
  ) {
    return {
      field: "targetAmount",
      message:
        locale === "zh"
          ? "请填写有效的目标量数值"
          : "Please enter a valid target amount",
    }
  }

  if (toolUrl.trim() && !toolUrl.trim().startsWith("https://")) {
    return {
      field: "toolUrl",
      message:
        locale === "zh"
          ? "关联工具网址必须以 https:// 开头"
          : "Tool URL must start with https://",
    }
  }

  return null
}

export function resolveCategoryName(
  customCatInput: string,
  selectedCategoryName: string,
  locale: "zh" | "en"
): string {
  return (
    customCatInput.trim() ||
    selectedCategoryName.trim() ||
    (locale === "zh" ? "生活日常" : "Daily Life")
  )
}

export async function ensureCustomCategoryId(
  customCatInput: string,
  initialCategoryId?: string
): Promise<string | undefined> {
  const trimmed = customCatInput.trim()
  if (!trimmed) return initialCategoryId

  try {
    const res = await fetchWithNetworkRetry(
      "/api/categories",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      },
      { retryCount: 0 }
    )
    if (res.ok) {
      const category = await res.json()
      return category.id
    }
  } catch {
    // A category link is optional; the item still keeps its category text.
  }

  return initialCategoryId
}

export function formatOffsetCalendarDate(daysFromToday: number): string {
  const d = new Date()
  d.setDate(d.getDate() + daysFromToday)
  const year = d.getFullYear()
  const month = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}
