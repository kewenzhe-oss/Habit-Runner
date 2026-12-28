"use client"

import * as React from "react"
import Link from "next/link"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { categoryLabel } from "@/lib/category-label"
import {
  isHabitInTodayFocus,
  isTodoCompleted,
  type MutateDashboardItem,
} from "@/lib/domain/dashboard"
import { sortWithinStatusGroup } from "@/lib/domain/item-order"
import { useI18n } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Icons } from "@/components/icons"

import { HabitItem } from "./habit-item"

export interface DashboardCategoryOption {
  id: string
  name: string
  icon?: string | null
  colorCode?: string | null
}

export const MAX_COMPLETED_TODOS = 5

export function partitionDashboardItems(
  items: TodayItemDTO[],
  selectedCategory: string,
  isLowEnergyMode: boolean,
  showAllEnergy: boolean,
  recentlyCompletedTodoIds: ReadonlySet<string> = new Set()
) {
  const hasHabits = items.some(
    (item) => item.type === "HABIT" || item.type === "QUIT_HABIT"
  )

  const categoryFiltered =
    selectedCategory === "ALL"
      ? items
      : items.filter(
          (item) => (item.customCategory || item.layer) === selectedCategory
        )

  const todayHabits = categoryFiltered.filter(
    (item) => item.type !== "TODO" && isHabitInTodayFocus(item)
  )
  const openTodos = categoryFiltered.filter(
    (item) =>
      item.type === "TODO" &&
      (!isTodoCompleted(item) || recentlyCompletedTodoIds.has(item.id))
  )
  const hasHighPriorityHabit = todayHabits.some(
    (item) => item.type === "HABIT" && item.priority === "HIGH"
  )
  const coreHabits = todayHabits.filter(
    (item) =>
      !hasHighPriorityHabit ||
      item.type === "QUIT_HABIT" ||
      item.priority === "HIGH"
  )
  const coreTodos = openTodos.filter(
    (item) => item.priority === "HIGH" || recentlyCompletedTodoIds.has(item.id)
  )

  const showCore = isLowEnergyMode && !showAllEnergy
  const activeHabits = sortWithinStatusGroup(
    showCore ? coreHabits : todayHabits
  )
  const pendingTodos = sortWithinStatusGroup(showCore ? coreTodos : openTodos)

  const completedTodos = categoryFiltered
    .filter(
      (i) =>
        i.type === "TODO" &&
        isTodoCompleted(i) &&
        !recentlyCompletedTodoIds.has(i.id)
    )
    .sort((a, b) => {
      const timeA = new Date(a.updatedAt || a.createdAt).getTime()
      const timeB = new Date(b.updatedAt || b.createdAt).getTime()
      return timeB - timeA
    })

  const hiddenHabitsCount = isLowEnergyMode
    ? todayHabits.length -
      coreHabits.length +
      openTodos.length -
      coreTodos.length
    : 0

  return {
    hasHabits,
    activeHabits,
    pendingTodos,
    completedTodos,
    hiddenHabitsCount,
  }
}

export function LowEnergyBanner({
  energy,
  hiddenHabitsCount,
  showAllEnergy,
  onToggleShowAll,
}: {
  energy: EnergyLevel | null | undefined
  hiddenHabitsCount: number
  showAllEnergy: boolean
  onToggleShowAll: () => void
}) {
  const { dict, format } = useI18n()
  if ((energy !== "LOW" && energy !== "REST") || hiddenHabitsCount <= 0) {
    return null
  }

  const message = showAllEnergy
    ? dict.dashboard.actions.allEnergyNote
    : energy === "REST"
      ? format(dict.dashboard.actions.restEnergyNote, {
          count: hiddenHabitsCount,
          s: hiddenHabitsCount === 1 ? "" : "s",
        })
      : format(dict.dashboard.actions.lowEnergyNote, {
          count: hiddenHabitsCount,
          s: hiddenHabitsCount === 1 ? "" : "s",
        })

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
      {energy === "REST" ? (
        <Icons.rest className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Icons.spa className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="flex-1">{message}</span>
      <button
        type="button"
        onClick={onToggleShowAll}
        className="min-h-11 shrink-0 rounded-md px-2 text-sm font-medium underline underline-offset-4"
      >
        {showAllEnergy
          ? dict.dashboard.actions.showCore
          : dict.dashboard.actions.showAll}
      </button>
    </div>
  )
}

export function CategoryFilterToolbar({
  categories,
  selectedCategory,
  onSelectCategory,
  onOpenManager,
}: {
  categories: DashboardCategoryOption[]
  selectedCategory: string
  onSelectCategory: (name: string) => void
  onOpenManager: () => void
}) {
  const { dict, locale } = useI18n()
  const groupLabelId = React.useId()
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([])
  const options = [
    {
      value: "ALL",
      label: dict.dashboard.categories.allCategories,
    },
    ...categories.map((category) => ({
      value: category.name,
      label: categoryLabel(category, locale),
    })),
  ]
  const selectedOptionIndex = Math.max(
    0,
    options.findIndex((option) => option.value === selectedCategory)
  )

  const focusOption = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | undefined

    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (index + 1) % options.length
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (index - 1 + options.length) % options.length
    } else if (event.key === "Home") {
      nextIndex = 0
    } else if (event.key === "End") {
      nextIndex = options.length - 1
    }

    if (nextIndex === undefined) return

    event.preventDefault()
    optionRefs.current[nextIndex]?.focus()
  }

  return (
    <div className="space-y-2">
      <p
        id={groupLabelId}
        className="mb-1 px-2 text-ui-meta font-medium text-muted-foreground"
      >
        {dict.dashboard.actions.categoryFilterTitle}
      </p>
      <div
        role="menu"
        aria-labelledby={groupLabelId}
        className="-mx-2 max-h-72 overflow-y-auto overscroll-contain"
      >
        {options.map((option, index) => {
          const checked = selectedCategory === option.value

          return (
            <button
              key={option.value}
              ref={(node) => {
                optionRefs.current[index] = node
              }}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              tabIndex={index === selectedOptionIndex ? 0 : -1}
              title={option.label}
              onClick={() => onSelectCategory(option.value)}
              onKeyDown={(event) => focusOption(event, index)}
              className={cn(
                "flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                checked
                  ? "bg-muted/70 font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              )}
            >
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              <Icons.check
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0",
                  checked ? "opacity-100" : "opacity-0"
                )}
              />
            </button>
          )
        })}
      </div>
      <button
        type="button"
        onClick={onOpenManager}
        aria-haspopup="dialog"
        className="flex min-h-11 w-full items-center gap-2 border-t border-border/70 px-2 pt-2 text-left text-ui-meta font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icons.settings aria-hidden="true" className="size-4 shrink-0" />
        <span>{dict.dashboard.actions.manageCategories}</span>
        <Icons.next aria-hidden="true" className="ml-auto size-4 shrink-0" />
      </button>
    </div>
  )
}

export function CompletedTodosSection({
  completedTodos,
  isLowEnergyMode,
  onOpenRecord,
  onRefresh,
  onMutate,
  getRemoveFocusFallback,
  pendingIds,
  dateStr,
}: {
  completedTodos: TodayItemDTO[]
  isLowEnergyMode: boolean
  onOpenRecord: (item: TodayItemDTO, source?: HTMLElement | null) => void
  onRefresh: () => void
  onMutate: MutateDashboardItem
  getRemoveFocusFallback: () => HTMLElement | null
  pendingIds: Set<string>
  dateStr?: string
}) {
  const { dict, format } = useI18n()
  const secDict = dict.dashboard.sections
  const [completedTodosOpen, setCompletedTodosOpen] = React.useState(false)
  const [showAllCompleted, setShowAllCompleted] = React.useState(false)

  if (completedTodos.length === 0) return null

  const visibleCompletedTodos = showAllCompleted
    ? completedTodos
    : completedTodos.slice(0, MAX_COMPLETED_TODOS)
  const archivedCompletedCount = Math.max(
    0,
    completedTodos.length - MAX_COMPLETED_TODOS
  )

  return (
    <section>
      <button
        type="button"
        onClick={() => setCompletedTodosOpen((v) => !v)}
        aria-expanded={completedTodosOpen}
        className="flex min-h-11 w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <Icons.check className="h-3 w-3" />
        <span>
          {secDict.completedTodosTitle} ({completedTodos.length})
        </span>
        {archivedCompletedCount > 0 && !showAllCompleted && (
          <span className="text-xs font-normal text-muted-foreground">
            {format(secDict.completedArchiveNotice, {
              max: MAX_COMPLETED_TODOS,
              archived: archivedCompletedCount,
            })}
          </span>
        )}
        <Icons.down
          className={cn(
            "ml-auto h-3 w-3 transition-transform",
            completedTodosOpen && "rotate-180"
          )}
        />
      </button>

      {completedTodosOpen && (
        <div className="space-y-2">
          <div className="habit-row-list divide-y divide-border/70 rounded-xl border border-border/80 bg-card">
            {visibleCompletedTodos.map((item) => (
              <HabitItem
                key={item.id}
                item={item}
                isLowEnergyMode={isLowEnergyMode}
                onOpenRecord={onOpenRecord}
                onRefresh={onRefresh}
                onMutate={onMutate}
                getRemoveFocusFallback={getRemoveFocusFallback}
                isPending={pendingIds.has(item.id)}
                dateStr={dateStr}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-0.5 text-xs text-muted-foreground">
            {archivedCompletedCount > 0 ? (
              <button
                type="button"
                onClick={() => setShowAllCompleted((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 py-2 font-medium transition-colors hover:bg-muted/40 hover:text-foreground"
              >
                {showAllCompleted ? (
                  <>
                    <span>{secDict.collapseArchived}</span>
                    <Icons.up className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    <span>
                      {format(secDict.expandArchived, {
                        count: archivedCompletedCount,
                      })}
                    </span>
                    <Icons.down className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            ) : (
              <div />
            )}

            <Link
              href="/insights"
              className="inline-flex min-h-11 items-center gap-1 rounded-md px-2.5 py-2 text-muted-foreground transition-colors hover:text-foreground hover:underline"
            >
              <span>{secDict.viewHistoryArchive}</span>
              <Icons.next className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}
    </section>
  )
}
