"use client"

import * as React from "react"
import Link from "next/link"
import { EnergyLevel, TodayItemDTO } from "@/types"

import { categoryLabel } from "@/lib/category-label"
import {
  isHabitInTodayFocus,
  isHabitRecordedForToday,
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

  const shouldFilterLowEnergy = isLowEnergyMode && !showAllEnergy
  const todayFocusItems = categoryFiltered.filter(isHabitInTodayFocus)
  const hasHighPriorityHabit = todayFocusItems.some(
    (i) => i.type === "HABIT" && i.priority === "HIGH"
  )
  const shouldFilterLowEnergyHabits =
    shouldFilterLowEnergy && hasHighPriorityHabit
  const energyFiltered = shouldFilterLowEnergyHabits
    ? todayFocusItems.filter(
        (i) =>
          i.type === "QUIT_HABIT" ||
          (i.type === "HABIT" && i.priority === "HIGH")
      )
    : todayFocusItems

  const allHabits = sortWithinStatusGroup(
    energyFiltered.filter((i) => i.type === "HABIT" || i.type === "QUIT_HABIT")
  )
  const pendingHabits = allHabits.filter(
    (item) => !isHabitRecordedForToday(item)
  )
  const checkedHabits = allHabits.filter(isHabitRecordedForToday)
  // Keep routines in one stable order. Moving a row to a completed section
  // during a save causes the restored dialog focus to scroll the page and
  // breaks the user's spatial context.
  const activeHabits = allHabits

  const pendingTodos = sortWithinStatusGroup(
    categoryFiltered.filter(
      (i) =>
        i.type === "TODO" &&
        (!isTodoCompleted(i) || recentlyCompletedTodoIds.has(i.id)) &&
        (!shouldFilterLowEnergy ||
          i.priority === "HIGH" ||
          recentlyCompletedTodoIds.has(i.id))
    )
  )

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
    ? categoryFiltered.filter(
        (i) =>
          (hasHighPriorityHabit &&
            i.type === "HABIT" &&
            i.priority !== "HIGH") ||
          (i.type === "TODO" && i.priority !== "HIGH" && !isTodoCompleted(i))
      ).length
    : 0

  return {
    hasHabits,
    pendingHabits,
    checkedHabits,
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
  onOpenManager: (trigger: HTMLButtonElement) => void
}) {
  const { dict, locale } = useI18n()
  if (categories.length === 0) return null

  return (
    <div className="flex min-w-0 items-center gap-2">
      <div
        role="group"
        aria-label={dict.dashboard.categories.allCategories}
        className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1 [scrollbar-width:thin]"
      >
        <button
          type="button"
          onClick={() => onSelectCategory("ALL")}
          aria-pressed={selectedCategory === "ALL"}
          className={cn(
            "min-h-11 shrink-0 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selectedCategory === "ALL"
              ? "border-foreground bg-foreground text-background"
              : "border-border text-muted-foreground hover:bg-muted"
          )}
        >
          {dict.dashboard.categories.allCategories}
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.name)}
            aria-pressed={selectedCategory === cat.name}
            className={cn(
              "flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              selectedCategory === cat.name
                ? "border-foreground bg-foreground text-background"
                : "border-border text-muted-foreground hover:bg-muted"
            )}
          >
            {cat.colorCode && (
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: cat.colorCode }}
              />
            )}
            <span>{categoryLabel(cat, locale)}</span>
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={(event) => onOpenManager(event.currentTarget)}
        aria-haspopup="dialog"
        aria-label={dict.dashboard.actions.manageCategories}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icons.settings className="h-4 w-4" />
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
          <div className="habit-row-list rounded-xl border border-border/30 bg-card px-4">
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
