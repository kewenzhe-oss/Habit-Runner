"use client"

import * as React from "react"
import { Layer } from "@/types"

import { LAYER_LIST } from "@/config/layers"
import { categoryLabel } from "@/lib/category-label"
import type {
  QuickAddFrequency,
  QuickAddItemType,
  QuickAddUnitType,
} from "@/lib/domain/quick-add-item"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Icons } from "@/components/icons"

export interface FormCategoryOption {
  id: string
  name: string
  icon?: string | null
  colorCode?: string | null
}

export function ItemTypeSelector({
  value,
  onChange,
  variant = "compact",
}: {
  value: QuickAddItemType
  onChange: (type: QuickAddItemType) => void
  variant?: "compact" | "cards"
}) {
  const { dict } = useI18n()
  const options: Array<{
    id: QuickAddItemType
    title: string
    sub: string
    Icon: typeof Icons.habit
    compactActive: string
    cardActive: string
    iconClass: string
  }> = [
    {
      id: "HABIT",
      title: dict.form.types.habit.title,
      sub: dict.form.types.habit.sub,
      Icon: Icons.habit,
      compactActive:
        "shadow-sm border border-emerald-500/40 bg-background text-emerald-800 ring-1 ring-emerald-500/30 dark:text-emerald-300",
      cardActive:
        "border-emerald-500 bg-emerald-500/10 text-emerald-800 ring-1 ring-emerald-500 dark:text-emerald-300",
      iconClass: "text-emerald-600 dark:text-emerald-400",
    },
    {
      id: "QUIT_HABIT",
      title: dict.form.types.quitHabit.title,
      sub: dict.form.types.quitHabit.sub,
      Icon: Icons.quitHabit,
      compactActive:
        "shadow-sm border border-amber-500/40 bg-background text-amber-800 ring-1 ring-amber-500/30 dark:text-amber-300",
      cardActive:
        "border-amber-500 bg-amber-500/10 text-amber-800 ring-1 ring-amber-500 dark:text-amber-300",
      iconClass: "text-amber-600 dark:text-amber-400",
    },
    {
      id: "TODO",
      title: dict.form.types.todo.title,
      sub: dict.form.types.todo.sub,
      Icon: Icons.todo,
      compactActive:
        "shadow-sm border border-blue-500/40 bg-background text-blue-800 ring-1 ring-blue-500/30 dark:text-blue-300",
      cardActive:
        "border-blue-500 bg-blue-500/10 text-blue-800 ring-1 ring-blue-500 dark:text-blue-300",
      iconClass: "text-blue-600 dark:text-blue-400",
    },
  ]

  const isCards = variant === "cards"

  return (
    <div className={isCards ? "space-y-1" : "space-y-1.5"}>
      <Label
        className={
          isCards
            ? "text-xs font-semibold"
            : "text-sm font-semibold text-foreground"
        }
      >
        {dict.form.fields.itemType}
      </Label>
      <div
        role="group"
        aria-label={dict.form.fields.itemType}
        className={
          isCards
            ? "grid grid-cols-3 gap-2"
            : "grid grid-cols-3 gap-1.5 rounded-lg border bg-muted/30 p-1"
        }
      >
        {options.map((opt) => {
          const active = value === opt.id
          if (isCards) {
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange(opt.id)}
                aria-pressed={active}
                className={cn(
                  "rounded-lg border p-3 text-center text-xs font-semibold transition-all",
                  active
                    ? opt.cardActive
                    : "border-border text-muted-foreground hover:bg-muted"
                )}
              >
                <div className="flex items-center justify-center gap-1.5">
                  <opt.Icon className="h-4 w-4" />
                  <span>{opt.title}</span>
                </div>
                <span className="mt-0.5 block text-xs font-normal opacity-75">
                  {opt.sub}
                </span>
              </button>
            )
          }

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              aria-pressed={active}
              className={cn(
                "flex min-h-11 items-center justify-center gap-1.5 rounded-md py-2 text-sm font-semibold transition-all",
                active
                  ? opt.compactActive
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <opt.Icon className={cn("h-3.5 w-3.5", opt.iconClass)} />
              <span>{opt.title}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function HabitUnitTypeButtons({
  value,
  onSelect,
  showSubtitles = false,
}: {
  value: QuickAddUnitType
  onSelect: (unitType: QuickAddUnitType) => void
  showSubtitles?: boolean
}) {
  const { dict } = useI18n()
  const units: Array<{
    id: QuickAddUnitType
    label: string
    sub: string
  }> = [
    {
      id: "TIME",
      label: dict.form.fields.unitTypeTime,
      sub: dict.form.fields.unitTypeTimeSub,
    },
    {
      id: "COUNT",
      label: dict.form.fields.unitTypeCount,
      sub: dict.form.fields.unitTypeCountSub,
    },
    {
      id: "BINARY",
      label: dict.form.fields.unitTypeBinary,
      sub: dict.form.fields.unitTypeBinarySub,
    },
  ]

  return (
    <div
      className={cn("grid grid-cols-3", showSubtitles ? "gap-2" : "gap-1.5")}
    >
      {units.map((u) => (
        <button
          key={u.id}
          type="button"
          onClick={() => onSelect(u.id)}
          aria-pressed={value === u.id}
          className={cn(
            "min-h-11 border p-2 text-center text-sm font-medium transition-all",
            showSubtitles ? "rounded-lg" : "rounded-md py-2",
            value === u.id
              ? "border-emerald-600 bg-emerald-600 font-semibold text-white shadow-sm"
              : "border-border bg-background text-muted-foreground hover:bg-muted"
          )}
        >
          {showSubtitles ? (
            <>
              <div>{u.label}</div>
              <span className="mt-0.5 block text-xs opacity-80">{u.sub}</span>
            </>
          ) : (
            u.label
          )}
        </button>
      ))}
    </div>
  )
}

export function HabitFrequencySelector({
  value,
  onChange,
  variant = "compact",
}: {
  value: QuickAddFrequency
  onChange: (freq: QuickAddFrequency) => void
  variant?: "compact" | "emerald"
}) {
  const { dict } = useI18n()
  const frequencies: Array<{ id: QuickAddFrequency; label: string }> = [
    { id: "DAILY", label: dict.form.fields.freqDaily },
    { id: "WEEKDAYS", label: dict.form.fields.freqWeekdays },
    { id: "3_4_TIMES", label: dict.form.fields.freqTimes },
    { id: "WEEKENDS", label: dict.form.fields.freqWeekends },
  ]
  const isEmerald = variant === "emerald"

  return (
    <div className={isEmerald ? "space-y-1.5" : "space-y-1"}>
      <Label
        className={
          isEmerald
            ? "text-xs font-semibold text-emerald-900 dark:text-emerald-200"
            : "text-sm font-medium text-foreground"
        }
      >
        {dict.form.fields.freqTitle}
      </Label>
      <div
        className={cn(
          "grid grid-cols-2 sm:grid-cols-4",
          isEmerald ? "gap-2" : "gap-1.5"
        )}
      >
        {frequencies.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onChange(f.id)}
            aria-pressed={value === f.id}
            className={cn(
              "min-h-11 rounded-md border px-2 py-2 text-center text-sm font-medium transition-all",
              value === f.id
                ? isEmerald
                  ? "border-emerald-600 bg-emerald-600 font-semibold text-white shadow-sm"
                  : "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted"
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function TodoRecurrenceSelector({
  value,
  onChange,
  variant = "primary",
}: {
  value: "ONCE" | "WEEKLY" | "MONTHLY"
  onChange: (val: "ONCE" | "WEEKLY" | "MONTHLY") => void
  variant?: "primary" | "blue"
}) {
  const { dict } = useI18n()
  const options: Array<{ id: "ONCE" | "WEEKLY" | "MONTHLY"; label: string }> = [
    { id: "ONCE", label: dict.form.fields.recurOnce },
    { id: "WEEKLY", label: dict.form.fields.recurWeekly },
    { id: "MONTHLY", label: dict.form.fields.recurMonthly },
  ]
  const isBlue = variant === "blue"

  return (
    <div className={isBlue ? "space-y-1.5" : "space-y-1"}>
      <Label
        className={
          isBlue
            ? "text-xs font-semibold text-blue-900 dark:text-blue-200"
            : "text-xs font-medium text-foreground"
        }
      >
        {dict.form.fields.todoRecurring}
      </Label>
      <div className={cn("grid grid-cols-3", isBlue ? "gap-2" : "gap-1")}>
        {options.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => onChange(r.id)}
            aria-pressed={value === r.id}
            className={cn(
              "min-h-11 rounded-md border px-2 py-2 text-center text-sm font-medium transition-all",
              value === r.id
                ? isBlue
                  ? "border-blue-600 bg-blue-600 font-semibold text-white shadow-sm"
                  : "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:bg-muted"
            )}
          >
            {r.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function LayerSelector({
  value,
  onChange,
  variant = "pills",
}: {
  value: Layer
  onChange: (layer: Layer) => void
  variant?: "pills" | "grid"
}) {
  const { dict, locale } = useI18n()
  const isGrid = variant === "grid"

  return (
    <div className={isGrid ? "space-y-2" : "space-y-1.5 pt-0.5"}>
      {isGrid ? (
        <Label className="text-xs font-semibold">
          {dict.form.fields.layerTitle}
        </Label>
      ) : (
        <div className="flex items-center justify-between text-sm">
          <Label className="font-normal text-muted-foreground">
            {dict.form.fields.layerTitle}
          </Label>
          <span className="text-xs text-muted-foreground">
            {dict.form.fields.optionalTag}
          </span>
        </div>
      )}
      <div
        role="group"
        aria-label={dict.form.fields.layerTitle}
        className={
          isGrid
            ? "grid grid-cols-2 gap-2 sm:grid-cols-4"
            : "flex flex-wrap gap-1"
        }
      >
        {LAYER_LIST.map((l) => {
          const active = value === l.key
          return (
            <button
              key={l.key}
              type="button"
              onClick={() => onChange(l.key as Layer)}
              aria-pressed={active}
              className={cn(
                isGrid
                  ? "flex flex-col items-center gap-1 rounded-lg border p-2 text-center text-xs font-medium transition-all"
                  : "flex min-h-11 items-center gap-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? isGrid
                    ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                    : "border-primary bg-primary/10 font-semibold text-primary ring-1 ring-primary/40"
                  : isGrid
                    ? "border-border text-muted-foreground hover:bg-muted"
                    : "border-border/70 bg-background text-muted-foreground hover:bg-muted"
              )}
            >
              <span
                className={cn(
                  "shrink-0 rounded-full",
                  isGrid ? "h-2 w-2" : "h-1.5 w-1.5"
                )}
                style={{ backgroundColor: l.color }}
              />
              <span
                className={isGrid ? "w-full break-words font-semibold" : ""}
              >
                {locale === "zh" ? l.zhLabel : l.label}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function CategoryPickerField({
  inputId,
  categories,
  selectedCategoryName,
  customCatInput,
  onSelectCategory,
  onCustomCatChange,
  variant = "compact",
}: {
  inputId: string
  categories: FormCategoryOption[]
  selectedCategoryName: string
  customCatInput: string
  onSelectCategory: (name: string) => void
  onCustomCatChange: (value: string) => void
  variant?: "compact" | "full"
}) {
  const { dict, locale } = useI18n()
  const isFull = variant === "full"

  return (
    <div className={isFull ? "space-y-1.5 pt-2" : "space-y-1"}>
      <Label
        htmlFor={inputId}
        className={
          isFull
            ? "text-sm font-semibold"
            : "text-sm font-medium text-foreground"
        }
      >
        {dict.form.fields.customCategoryTitle}
      </Label>
      {categories.length > 0 && (
        <div
          className={cn("flex flex-wrap pb-1", isFull ? "gap-1.5" : "gap-1")}
        >
          {categories.map((cat) => {
            const active = selectedCategoryName === cat.name && !customCatInput
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.name)}
                aria-pressed={active}
                className={cn(
                  "min-h-11 rounded-md border py-2 text-sm transition-colors",
                  isFull ? "px-2.5" : "px-3",
                  active
                    ? "border-primary bg-primary font-semibold text-primary-foreground"
                    : cn(
                        "border-border text-muted-foreground hover:bg-muted",
                        !isFull && "bg-background"
                      )
                )}
              >
                {categoryLabel(cat, locale)}
              </button>
            )
          })}
        </div>
      )}
      <Input
        id={inputId}
        maxLength={32}
        value={customCatInput}
        onChange={(e) => onCustomCatChange(e.target.value)}
        placeholder={dict.form.fields.customCategoryPlaceholder}
        className={
          isFull ? "text-base sm:text-sm" : "h-11 text-base sm:text-sm"
        }
      />
    </div>
  )
}

export function QuitHabitFields({
  contextId,
  riskId,
  contextTags,
  highRiskWindow,
  onContextTagsChange,
  onHighRiskWindowChange,
  variant = "compact",
}: {
  contextId: string
  riskId: string
  contextTags: string
  highRiskWindow: string
  onContextTagsChange: (val: string) => void
  onHighRiskWindowChange: (val: string) => void
  variant?: "compact" | "card"
}) {
  const { dict } = useI18n()
  const isCard = variant === "card"

  return (
    <div
      className={
        isCard
          ? "space-y-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4"
          : "space-y-3"
      }
    >
      <div className={isCard ? "space-y-1.5" : "space-y-1"}>
        <div className={isCard ? "flex items-center justify-between" : ""}>
          <Label
            htmlFor={contextId}
            className={
              isCard
                ? "text-xs font-semibold text-amber-900 dark:text-amber-200"
                : "text-xs font-medium text-foreground"
            }
          >
            {dict.form.fields.quitContextTitle}
          </Label>
          {isCard && (
            <span className="text-xs text-muted-foreground">
              {dict.form.fields.quitContextTag}
            </span>
          )}
        </div>
        <Input
          id={contextId}
          value={contextTags}
          onChange={(e) => onContextTagsChange(e.target.value)}
          placeholder={dict.form.fields.quitContextPlaceholder}
          className={
            isCard
              ? "bg-background text-base sm:text-sm"
              : "h-11 text-base sm:text-sm"
          }
        />
      </div>

      <div className={isCard ? "space-y-1.5" : "space-y-1"}>
        <Label
          htmlFor={riskId}
          className={
            isCard
              ? "text-xs font-semibold text-amber-900 dark:text-amber-200"
              : "text-xs font-medium text-foreground"
          }
        >
          {dict.form.fields.quitRiskWindowTitle}
        </Label>
        {isCard && (
          <p className="text-xs leading-relaxed text-amber-900/80 dark:text-amber-200/80">
            {dict.form.fields.quitRiskWindowSub}
          </p>
        )}
        <Input
          id={riskId}
          value={highRiskWindow}
          onChange={(e) => onHighRiskWindowChange(e.target.value)}
          placeholder={dict.form.fields.quitRiskWindowPlaceholder}
          className={
            isCard
              ? "bg-background text-base sm:text-sm"
              : "h-11 text-base sm:text-sm"
          }
        />
      </div>
    </div>
  )
}
